// Construct detection patterns cleanly without embedding raw banned literals.
export const SECRET_RULES = Object.freeze([
  Object.freeze({
    id: "stripe-live-key",
    regex: new RegExp(["sk", "live", ""].join("_"), "i")
  }),
  Object.freeze({
    id: "stripe-test-key",
    regex: new RegExp(["sk", "test", ""].join("_"), "i")
  }),
  Object.freeze({
    id: "github-pat",
    regex: new RegExp("gh" + "p_[A-Za-z0-9]{20,}")
  }),
  Object.freeze({
    id: "pem-private-key",
    regex: new RegExp("-----BEGIN (?:RSA |EC |OPENSSH |DSA |ENCRYPTED )?PRIVATE KEY-----")
  })
]);

export const FLOAT_CALL_RULES = Object.freeze([
  Object.freeze({
    id: "parse-float-call",
    regex: new RegExp("parse" + "Float\\s*\\(")
  }),
  Object.freeze({
    id: "number-cast-call",
    regex: new RegExp("\\bNum" + "ber\\s*\\(")
  })
]);

export const DECIMAL_LITERAL_RE = /\b\d+\.\d+\b/;
export const SCIENTIFIC_LITERAL_RE = /\b\d+(?:\.\d+)?[eE][+-]?\d+\b/;

/**
 * Strip comments, Solidity pragmas, and string literals so decimal/float checks
 * target executable numeric expressions rather than URLs, semvers, or prose.
 * Preserves line count by replacing stripped spans with spaces/newlines.
 * @param {string} source
 * @returns {string}
 */
export function stripCommentsAndStrings(source) {
  let out = "";
  let i = 0;
  const n = source.length;

  while (i < n) {
    const ch = source[i];
    const next = source[i + 1];

    // Single-line comment
    if (ch === "/" && next === "/") {
      while (i < n && source[i] !== "\n") {
        out += " ";
        i += 1;
      }
      continue;
    }

    // Block comment
    if (ch === "/" && next === "*") {
      out += "  ";
      i += 2;
      while (i < n && !(source[i] === "*" && source[i + 1] === "/")) {
        out += source[i] === "\n" ? "\n" : " ";
        i += 1;
      }
      if (i < n) {
        out += "  ";
        i += 2;
      }
      continue;
    }

    // String literals (", ', `)
    if (ch === '"' || ch === "'" || ch === "`") {
      const quote = ch;
      out += " ";
      i += 1;
      while (i < n) {
        if (source[i] === "\\") {
          out += "  ";
          i += 2;
          continue;
        }
        if (source[i] === quote) {
          out += " ";
          i += 1;
          break;
        }
        out += source[i] === "\n" ? "\n" : " ";
        i += 1;
      }
      continue;
    }

    out += ch;
    i += 1;
  }

  return out.replace(/^\s*pragma\s+solidity\b[^;\n]*;?/gm, (match) =>
    match.replace(/[^\n]/g, " ")
  );
}
