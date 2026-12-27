# x402-ci-gate

[![Open in GitHub Codespaces](https://github.com/codespaces/badge.svg)](https://codespaces.new/unykorn-org/x402-ci-gate)
[![CI](https://github.com/unykorn-org/x402-ci-gate/actions/workflows/ci.yml/badge.svg)](https://github.com/unykorn-org/x402-ci-gate/actions/workflows/ci.yml)
[![Security Scan](https://github.com/unykorn-org/x402-ci-gate/actions/workflows/security-scan.yml/badge.svg)](https://github.com/unykorn-org/x402-ci-gate/actions/workflows/security-scan.yml)
[![License: all rights reserved](https://img.shields.io/badge/License-all%20rights%20reserved-blue.svg)](LICENSE)

Zero-dependency CI/CD gate, composite GitHub Action, and Node.js 22 ESM CLI enforcing UnyKorn institutional invariants across settlement repositories.

> **Rails, Not Vaults.** Deterministic static and receipt checks with zero external network calls or dependencies.

## Validations

1. **Integer-Only Settlement Math:** Scans specified settlement paths (`src,contracts,lib` by default) to reject `parseFloat`, `Number(...)` casts, and decimal or scientific floating-point literals in executable code.
2. **Secret Hygiene:** Scans repository files for leaked Stripe keys, GitHub PATs, and PEM private key headers.
3. **Governance Files:** Verifies non-empty `LICENSE` and `SECURITY.md` at the repository root.
4. **Optional Receipt Validation (`--receipt`):** Validates JSON settlement receipts for strict `BigInt` atomic unit strings and exact `feeAtomic + netAtomic === amountAtomic` conservation.

## GitHub Action Quickstart

```yaml
steps:
  - uses: actions/checkout@11bd71901bbe5b1630ceea73d27597364c9af683
  - uses: unykorn-org/x402-ci-gate@v1.0.0
    with:
      path: "."
      settlement-paths: "src,contracts,lib"
      # receipt: "artifacts/receipt.json"
```

## CLI Quickstart

```bash
npx github:unykorn-org/x402-ci-gate --path . --settlement-paths src,contracts,lib
npx github:unykorn-org/x402-ci-gate --path . --receipt ./receipt.json --json
```

## Development & Verification

```bash
node --test
node bin/cli.mjs --path . --settlement-paths src,bin --json
```

## Security & Governance

- Zero runtime dependencies
- Non-custodial static validation
- See [SECURITY.md](SECURITY.md) for coordinated vulnerability reporting
