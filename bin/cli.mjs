#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { runGate } from "../src/gate.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const pkg = JSON.parse(readFileSync(join(__dirname, "..", "package.json"), "utf8"));

function printHelp() {
  process.stdout.write(
    [
      `x402-ci-gate v${pkg.version}`,
      "Non-custodial CI/CD gate for integer-only math, secret hygiene, governance files, and BigInt receipts.",
      "",
      "Usage:",
      "  x402-ci-gate [--path <dir>] [--settlement-paths <p1,p2>] [--receipt <file.json>] [--require-governance true|false] [--json]",
      "  x402-ci-gate --help | --version",
      ""
    ].join("\n")
  );
}

export function runCli(argv, io = { stdout: process.stdout, stderr: process.stderr }) {
  const args = [...argv];
  if (args.includes("--help") || args.includes("-h")) {
    printHelp();
    return 0;
  }
  if (args.includes("--version") || args.includes("-v")) {
    io.stdout.write(`${pkg.version}\n`);
    return 0;
  }

  let rootDir = ".";
  let settlementPaths = ["src", "contracts", "lib"];
  let receiptPath = null;
  let requireGovernance = true;
  let json = false;

  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === "--path") {
      rootDir = args[i + 1];
      if (!rootDir) {
        io.stderr.write("Missing value for --path\n");
        return 1;
      }
      i += 1;
    } else if (arg === "--settlement-paths") {
      const raw = args[i + 1];
      if (raw === undefined) {
        io.stderr.write("Missing value for --settlement-paths\n");
        return 1;
      }
      settlementPaths = raw.split(",").map((s) => s.trim()).filter(Boolean);
      i += 1;
    } else if (arg === "--receipt") {
      receiptPath = args[i + 1];
      if (!receiptPath) {
        io.stderr.write("Missing value for --receipt\n");
        return 1;
      }
      i += 1;
    } else if (arg === "--require-governance") {
      const raw = args[i + 1];
      if (raw !== "true" && raw !== "false") {
        io.stderr.write("--require-governance must be true or false\n");
        return 1;
      }
      requireGovernance = raw === "true";
      i += 1;
    } else if (arg === "--json") {
      json = true;
    } else {
      io.stderr.write(`Unknown option: ${arg}\n`);
      return 1;
    }
  }

  const result = runGate({
    rootDir,
    settlementPaths,
    receiptPath,
    requireGovernance
  });

  if (json) {
    io.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  } else {
    const { floatCheck, secretCheck, governanceCheck, receiptCheck } = result.checks;
    io.stdout.write(`x402-ci-gate (${result.rootDir})\n`);
    io.stdout.write(
      `- [${floatCheck.ok ? "PASS" : "FAIL"}] Integer-only settlement math (${floatCheck.scannedFilesCount} files, ${floatCheck.violations.length} violations)\n`
    );
    io.stdout.write(
      `- [${secretCheck.ok ? "PASS" : "FAIL"}] Secret hygiene (${secretCheck.scannedFilesCount} files, ${secretCheck.findings.length} findings)\n`
    );
    io.stdout.write(
      `- [${governanceCheck.ok ? "PASS" : "FAIL"}] Governance files (missing: ${governanceCheck.missing.length === 0 ? "none" : governanceCheck.missing.join(", ")})\n`
    );
    if (receiptCheck) {
      io.stdout.write(
        `- [${receiptCheck.ok ? "PASS" : "FAIL"}] Receipt validation (${receiptCheck.ok ? `amountAtomic=${receiptCheck.amountAtomic}` : receiptCheck.error})\n`
      );
    }
  }

  return result.ok ? 0 : 1;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try {
    process.exitCode = runCli(process.argv.slice(2));
  } catch (err) {
    process.stderr.write(`${err instanceof Error ? err.message : String(err)}\n`);
    process.exitCode = 1;
  }
}
