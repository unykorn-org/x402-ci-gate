import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  checkGovernanceFiles,
  runGate,
  scanSecrets,
  scanSettlementFloatPatterns,
  validateReceiptFile
} from "../src/index.mjs";
import { runCli } from "../bin/cli.mjs";

function makeTempRepo() {
  return mkdtempSync(join(tmpdir(), "x402-ci-gate-test-"));
}

function createIoBuffer() {
  let out = "";
  let err = "";
  return {
    io: {
      stdout: { write: (s) => { out += s; } },
      stderr: { write: (s) => { err += s; } }
    },
    getOut: () => out,
    getErr: () => err
  };
}

test("passes on clean integer-only settlement repo with LICENSE and SECURITY.md", () => {
  const dir = makeTempRepo();
  try {
    mkdirSync(join(dir, "src"), { recursive: true });
    writeFileSync(join(dir, "LICENSE"), "MIT License\n");
    writeFileSync(join(dir, "SECURITY.md"), "# Security Policy\n");
    writeFileSync(
      join(dir, "src", "settle.mjs"),
      [
        "// Safe comment mentioning 1.5 and https://unykorn.org",
        'const VERSION = "1.0.0";',
        "export function fee(amountAtomic) {",
        "  return (amountAtomic * 250n) / 10000n;",
        "}"
      ].join("\n")
    );

    const res = runGate({ rootDir: dir, settlementPaths: ["src"] });
    assert.equal(res.ok, true);
    assert.equal(res.checks.floatCheck.violations.length, 0);
    assert.equal(res.checks.secretCheck.findings.length, 0);
    assert.equal(res.checks.governanceCheck.ok, true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("flags parseFloat, Number casts, and decimal literals in settlement paths", () => {
  const dir = makeTempRepo();
  try {
    mkdirSync(join(dir, "src"), { recursive: true });
    writeFileSync(join(dir, "LICENSE"), "MIT\n");
    writeFileSync(join(dir, "SECURITY.md"), "# Security\n");

    const badParse = ["parse", "Float(raw)"].join("");
    const badNumber = ["Num", "ber(raw)"].join("");
    writeFileSync(
      join(dir, "src", "bad.mjs"),
      [
        `const a = ${badParse};`,
        `const b = ${badNumber};`,
        "const rate = 0.025;"
      ].join("\n")
    );

    const check = scanSettlementFloatPatterns(dir, ["src"]);
    assert.equal(check.ok, false);
    assert.equal(check.violations.length, 3);
    assert.deepEqual(
      check.violations.map((v) => v.rule),
      ["parse-float-call", "number-cast-call", "decimal-or-scientific-literal"]
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("detects leaked secrets and PEM private keys", () => {
  const dir = makeTempRepo();
  try {
    const fakeStripe = ["sk", "live", "abcdef123456"].join("_");
    const fakePem = ["-----BEGIN RSA", "PRIVATE KEY-----"].join(" ");
    const fakeGhp = "gh" + "p_" + "A".repeat(24);

    writeFileSync(join(dir, "config.txt"), `KEY=${fakeStripe}\nTOKEN=${fakeGhp}\n${fakePem}\n`);
    const check = scanSecrets(dir);
    assert.equal(check.ok, false);
    assert.equal(check.findings.length, 3);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("requires non-empty LICENSE and SECURITY.md", () => {
  const dir = makeTempRepo();
  try {
    writeFileSync(join(dir, "LICENSE"), "MIT\n");
    const missingSec = checkGovernanceFiles(dir);
    assert.equal(missingSec.ok, false);
    assert.deepEqual(missingSec.missing, ["SECURITY.md"]);

    writeFileSync(join(dir, "SECURITY.md"), "# Security\n");
    const okGov = checkGovernanceFiles(dir);
    assert.equal(okGov.ok, true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("validates BigInt receipt JSON and rejects floats or imbalanced splits", () => {
  const dir = makeTempRepo();
  try {
    const validPath = join(dir, "valid.json");
    writeFileSync(
      validPath,
      JSON.stringify({ amountAtomic: "10001", feeAtomic: "251", netAtomic: "9750" })
    );
    const valid = validateReceiptFile(validPath);
    assert.equal(valid.ok, true);
    assert.equal(valid.amountAtomic, "10001");

    const floatPath = join(dir, "float.json");
    writeFileSync(floatPath, JSON.stringify({ amountAtomic: 10.5 }));
    assert.equal(validateReceiptFile(floatPath).ok, false);

    const imbalancePath = join(dir, "imbalance.json");
    writeFileSync(
      imbalancePath,
      JSON.stringify({ amountAtomic: "10001", feeAtomic: "250", netAtomic: "9750" })
    );
    assert.equal(validateReceiptFile(imbalancePath).ok, false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("CLI runs on current x402-ci-gate repo and returns exit code 0", () => {
  const buf = createIoBuffer();
  const code = runCli(
    ["--path", ".", "--settlement-paths", "src,bin", "--json"],
    buf.io
  );
  assert.equal(code, 0);
  const parsed = JSON.parse(buf.getOut());
  assert.equal(parsed.ok, true);
});
