/**
 * parser.js
 * Parses a raw CFG string into a structured object.
 *
 * Supported input format:
 *   S -> aSb | ε
 *   A -> aA | a
 *
 * Returns:
 * {
 *   variables: ['S', 'A'],
 *   terminals: ['a', 'b'],
 *   startSymbol: 'S',
 *   productions: {
 *     S: [['a', 'S', 'b'], ['ε']],
 *     A: [['a', 'A'], ['a']]
 *   }
 * }
 */

export function parseCFG(input) {
  const errors = [];
  const productions = {};
  const variableSet = new Set();
  const terminalSet = new Set();

  if (!input || input.trim() === '') {
    return { error: 'Input is empty. Please enter a grammar.' };
  }

  const lines = input
    .split('\n')
    .map(l => l.trim())
    .filter(l => l.length > 0);

  if (lines.length === 0) {
    return { error: 'No valid production rules found.' };
  }

  let startSymbol = null;

  for (const line of lines) {
    // Accept both -> and →
    const arrowMatch = line.match(/^([A-Z][A-Za-z0-9']*)\s*(?:->|→)\s*(.+)$/);
    if (!arrowMatch) {
      errors.push(`Could not parse line: "${line}"`);
      continue;
    }

    const lhs = arrowMatch[1].trim();
    const rhs = arrowMatch[2].trim();

    if (!startSymbol) startSymbol = lhs;
    variableSet.add(lhs);

    if (!productions[lhs]) productions[lhs] = [];

    // Split alternatives by |
    const alternatives = rhs.split('|').map(a => a.trim());

    for (const alt of alternatives) {
      if (alt === 'ε' || alt === 'epsilon' || alt === '') {
        productions[lhs].push(['ε']);
      } else {
        // Tokenize: uppercase sequences = variables, lowercase = terminals
        const symbols = tokenizeRHS(alt);
        productions[lhs].push(symbols);
      }
    }
  }

  if (errors.length > 0 && Object.keys(productions).length === 0) {
    return { error: errors.join('\n') };
  }

  // Determine terminals: anything in productions that is not a variable
  for (const lhs of Object.keys(productions)) {
    for (const alt of productions[lhs]) {
      for (const sym of alt) {
        if (sym !== 'ε' && !variableSet.has(sym)) {
          terminalSet.add(sym);
        }
      }
    }
  }

  return {
    variables: [...variableSet],
    terminals: [...terminalSet],
    startSymbol,
    productions,
    warnings: errors.length > 0 ? errors : null,
  };
}

/**
 * Tokenize a right-hand side string into an array of symbols.
 *
 * Rules:
 *   - A variable starts with an uppercase letter, optionally followed by
 *     more uppercase letters, digits, or primes (e.g. S, A1, S').
 *     Lowercase letters always terminate a variable token — they are
 *     individual terminal symbols, never part of a variable name.
 *   - Every lowercase letter, digit (when not part of a variable), or
 *     special character is its own single-character terminal token.
 *
 * Examples:
 *   "aSb"  → ['a', 'S', 'b']      (correct — S is a variable, a and b are terminals)
 *   "aSa"  → ['a', 'S', 'a']      (correct — NOT ['aSa'])
 *   "AB"   → ['A', 'B']           (two variables)
 *   "aA1b" → ['a', 'A1', 'b']     (A1 is a variable)
 */
function tokenizeRHS(str) {
  const symbols = [];
  let i = 0;
  while (i < str.length) {
    if (str[i] === ' ') { i++; continue; }

    if (/[A-Z]/.test(str[i])) {
      // Variable: uppercase start, followed only by uppercase letters, digits, or primes.
      // Stop as soon as we hit a lowercase letter or any other non-variable character.
      let j = i + 1;
      while (j < str.length && /[A-Z0-9']/.test(str[j])) j++;
      symbols.push(str.slice(i, j));
      i = j;
    } else {
      // Everything else is a single-character terminal.
      symbols.push(str[i]);
      i++;
    }
  }
  return symbols;
}

export function formatProduction(lhs, alt) {
  return `${lhs} -> ${alt.join('')}`;
}