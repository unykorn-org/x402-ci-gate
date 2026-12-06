import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { extname, join, relative, resolve } from "node:path";
import {
  DECIMAL_LITERAL_RE,
  FLOAT_CALL_RULES,
  SCIENTIFIC_LITERAL_RE,
  SECRET_RULES,
  stripCommentsAndStrings
} from "./patterns.mjs";

const SKIP_DIRS = new Set([".git", "node_modules", "coverage", "dist", "build"]);
const CODE_EXTENSIONS = new Set([".js", ".mjs", ".cjs", ".ts", ".mts", ".cts", ".sol", ".rs"]);
const BINARY_EXTENSIONS = new Set([
  ".png",
  ".jpg",
  ".jpeg",
  ".gif",
  ".webp",
  ".ico",
  ".pdf",
  ".zip",
  ".gz",
  ".woff",
  ".woff2"
]);
const STRICT_INT_STRING_RE = /^\d+$/;

function collectFiles(targetPath, filterExt = null) {
  const results = [];
  if (!existsSync(targetPath)) {
    return results;
  }
  const st = statSync(targetPath);
  if (st.isFile()) {
    if (!filterExt || filterExt.has(extname(targetPath).toLowerCase())) {
      results.push(targetPath);
    }
    return results;
  }
  if (!st.isDirectory()) {
    return results;
  }

  const stack = [targetPath];
  while (stack.length > 0) {
    const dir = stack.pop();
    const entries = readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.isDirectory()) {
        if (!SKIP_DIRS.has(entry.name)) {
          stack.push(join(dir, entry.name));
        }
      } else if (entry.isFile()) {
        const full = join(dir, entry.name);
        const ext = extname(entry.name).toLowerCase();
        if (BINARY_EXTENSIONS.has(ext)) {
          continue;
        }
        if (!filterExt || filterExt.has(ext)) {
          results.push(full);
        }
      }
    }
  }
  return results.sort();
}

/**
 * Scan specified settlement paths for floating-point calls and decimal financial literals.
 * @param {string} rootDir
 * @param {string[]} settlementPaths
 */
export function scanSettlementFloatPatterns(rootDir, settlementPaths = ["src", "contracts", "lib"]) {
  const absRoot = resolve(rootDir);
  const violations = [];
  const scannedFiles = new Set();

  for (const relPath of settlementPaths) {
    const cleanRel = relPath.trim();
    if (!cleanRel) continue;
    const absTarget = resolve(absRoot, cleanRel);
    const files = collectFiles(absTarget, CODE_EXTENSIONS);

    for (const file of files) {
      if (scannedFiles.has(file)) continue;
      scannedFiles.add(file);

      const raw = readFileSync(file, "utf8");
      const codeOnly = stripCommentsAndStrings(raw);
      const rawLines = raw.split(/\r?\n/);
      const cleanLines = codeOnly.split(/\r?\n/);

      for (let idx = 0; idx < cleanLines.length; idx += 1) {
        const lineText = cleanLines[idx];
        const rawLine = rawLines[idx] ?? "";
        const lineNum = idx + 1;
        const relFile = relative(absRoot, file).replace(/\\/g, "/");

        for (const rule of FLOAT_CALL_RULES) {
          if (rule.regex.test(lineText)) {
            violations.push({
              file: relFile,
              line: lineNum,
              rule: rule.id,
              snippet: rawLine.trim()
            });
          }
        }

        if (DECIMAL_LITERAL_RE.test(lineText) || SCIENTIFIC_LITERAL_RE.test(lineText)) {
          violations.push({
            file: relFile,
            line: lineNum,
            rule: "decimal-or-scientific-literal",
            snippet: rawLine.trim()
          });
        }
      }
    }
  }

  return {
    ok: violations.length === 0,
    scannedFilesCount: scannedFiles.size,
    violations
  };
}

/**
 * Scan repository files for credential and private key leaks.
 * @param {string} rootDir
 */
export function scanSecrets(rootDir) {
  const absRoot = resolve(rootDir);
  const files = collectFiles(absRoot, null);
  const findings = [];

  for (const file of files) {
    const relFile = relative(absRoot, file).replace(/\\/g, "/");
    if (relFile === ".github/workflows/security-scan.yml") {
      continue;
    }

    const content = readFileSync(file, "utf8");
    const lines = content.split(/\r?\n/);
    for (let idx = 0; idx < lines.length; idx += 1) {
      const line = lines[idx];
      for (const rule of SECRET_RULES) {
        if (rule.regex.test(line)) {
          findings.push({
            file: relFile,
            line: idx + 1,
            rule: rule.id
          });
        }
      }
    }
  }

  return {
    ok: findings.length === 0,
    scannedFilesCount: files.length,
    findings
  };
}

/**
 * Check presence and non-empty contents of LICENSE and SECURITY.md.
 * @param {string} rootDir
 */
export function checkGovernanceFiles(rootDir) {
  const absRoot = resolve(rootDir);
  const required = ["LICENSE", "SECURITY.md"];
  const missing = [];

  for (const filename of required) {
    const full = join(absRoot, filename);
    if (!existsSync(full) || statSync(full).size === 0) {
      missing.push(filename);
    }
  }

  return {
    ok: missing.length === 0,
    required,
    missing
  };
}

function parseStrictBigIntField(value, fieldName) {
  if (typeof value === "string") {
    if (!STRICT_INT_STRING_RE.test(value)) {
      throw new RangeError(`${fieldName} must be a non-negative integer string (received "${value}")`);
    }
    return BigInt(value);
  }
  if (typeof value === "number") {
    if (!Number.isSafeInteger(value) || value < 0) {
      throw new RangeError(`${fieldName} numeric value must be a non-negative safe integer (floats rejected)`);
    }
    return BigInt(value);
  }
  throw new TypeError(`${fieldName} must be an integer string or safe integer`);
}

/**
 * Validate a JSON receipt file for strict BigInt atomic amounts and conservation.
 * @param {string} receiptPath
 */
export function validateReceiptFile(receiptPath) {
  const absPath = resolve(receiptPath);
  if (!existsSync(absPath)) {
    return {
      ok: false,
      file: receiptPath,
      error: `Receipt file not found: ${receiptPath}`
    };
  }

  let parsed;
  try {
    parsed = JSON.parse(readFileSync(absPath, "utf8"));
  } catch (err) {
    return {
      ok: false,
      file: receiptPath,
      error: `Invalid JSON receipt: ${err instanceof Error ? err.message : String(err)}`
    };
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return {
      ok: false,
      file: receiptPath,
      error: "Receipt must be a JSON object"
    };
  }

  const rawAmount = parsed.amountAtomic ?? parsed.grossAtomic ?? parsed.amount;
  if (rawAmount === undefined) {
    return {
      ok: false,
      file: receiptPath,
      error: "Receipt must include amountAtomic, grossAtomic, or amount"
    };
  }

  try {
    const amountAtomic = parseStrictBigIntField(rawAmount, "amountAtomic");
    const hasFee = parsed.feeAtomic !== undefined;
    const hasNet = parsed.netAtomic !== undefined;

    let feeAtomic = null;
    let netAtomic = null;
    if (hasFee) {
      feeAtomic = parseStrictBigIntField(parsed.feeAtomic, "feeAtomic");
    }
    if (hasNet) {
      netAtomic = parseStrictBigIntField(parsed.netAtomic, "netAtomic");
    }

    if (hasFee && hasNet && feeAtomic + netAtomic !== amountAtomic) {
      return {
        ok: false,
        file: receiptPath,
        error: "Conservation invariant failed: feeAtomic + netAtomic !== amountAtomic"
      };
    }

    return {
      ok: true,
      file: receiptPath,
      amountAtomic: amountAtomic.toString(),
      feeAtomic: feeAtomic !== null ? feeAtomic.toString() : null,
      netAtomic: netAtomic !== null ? netAtomic.toString() : null
    };
  } catch (err) {
    return {
      ok: false,
      file: receiptPath,
      error: err instanceof Error ? err.message : String(err)
    };
  }
}

/**
 * Run all x402-ci-gate validations.
 * @param {object} [options]
 * @param {string} [options.rootDir]
 * @param {string[]} [options.settlementPaths]
 * @param {string | null} [options.receiptPath]
 * @param {boolean} [options.requireGovernance]
 */
export function runGate(options = {}) {
  const {
    rootDir = ".",
    settlementPaths = ["src", "contracts", "lib"],
    receiptPath = null,
    requireGovernance = true
  } = options;

  const floatCheck = scanSettlementFloatPatterns(rootDir, settlementPaths);
  const secretCheck = scanSecrets(rootDir);
  const governanceCheck = requireGovernance
    ? checkGovernanceFiles(rootDir)
    : { ok: true, required: [], missing: [], skipped: true };
  const receiptCheck = receiptPath ? validateReceiptFile(receiptPath) : null;

  const ok =
    floatCheck.ok &&
    secretCheck.ok &&
    governanceCheck.ok &&
    (receiptCheck === null || receiptCheck.ok);

  return {
    ok,
    rootDir: resolve(rootDir),
    checks: {
      floatCheck,
      secretCheck,
      governanceCheck,
      receiptCheck
    }
  };
}
