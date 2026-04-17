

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
        // Tokenize: every uppercase letter is its own variable token,
        // every lowercase letter / other char is its own terminal token.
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
 *   - Every uppercase letter is its own single-character variable token.
 *     "AB" → ["A", "B"]  (two variables, NOT one token "AB")
 *     "aSb" → ["a", "S", "b"]
 *   - Every lowercase letter or other character is its own single-character
 *     terminal token.
 *   - Spaces are ignored.
 *
 * This is the standard CFG convention: variables are single uppercase letters.
 * Multi-character sequences like "AB" are always two separate symbols.
 */
function tokenizeRHS(str) {
  const symbols = [];
  let i = 0;
  while (i < str.length) {
    if (str[i] === ' ') { i++; continue; }

    // Every character — uppercase or not — is its own individual token.
    // Uppercase → variable, anything else → terminal.
    symbols.push(str[i]);
    i++;
  }
  return symbols;
}

export function formatProduction(lhs, alt) {
  return `${lhs} -> ${alt.join('')}`;
}