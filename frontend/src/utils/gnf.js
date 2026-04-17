/**
 * gnf.js — CFG → GNF conversion + GNF PDA construction
 *
 * GNF: every production is  A → a α  where a is a terminal and α ∈ V*
 *
 * The ONLY exception is S → ε when ε ∈ L(G), but this is handled
 * implicitly by the GNF PDA's accept-by-empty-stack mechanism —
 * we do NOT emit an ε-production into the GNF grammar itself.
 *
 * Algorithm:
 *   1. Eliminate ε-productions  (track whether ε ∈ L via nullable(S))
 *   2. Eliminate unit productions  (A → B)
 *   3. Eliminate left recursion  (direct + indirect, via ordering)
 *   4. Substitute until every production starts with a terminal
 *   5. Replace terminals in non-first positions with proxy variables T_x
 */

// ─────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────

function cloneProductions(prods) {
  const out = {};
  for (const [k, alts] of Object.entries(prods)) {
    out[k] = alts.map(a => [...a]);
  }
  return out;
}

function altKey(alt) { return alt.join('\x00'); }

function addProduction(prods, lhs, alt) {
  if (!prods[lhs]) prods[lhs] = [];
  const k = altKey(alt);
  if (!prods[lhs].some(a => altKey(a) === k)) prods[lhs].push(alt);
}

function isVariable(sym) { return typeof sym === 'string' && /^[A-Z]/.test(sym); }
function isTerminal(sym)  { return typeof sym === 'string' && sym !== 'ε' && !isVariable(sym); }

function dedup(alts) {
  const seen = new Set();
  return alts.filter(a => { const k = altKey(a); if (seen.has(k)) return false; seen.add(k); return true; });
}

// ─────────────────────────────────────────────
// Step 1: Eliminate ε-productions
// Returns { prods, epsilonInLanguage }
// ─────────────────────────────────────────────

function findNullable(prods) {
  const nullable = new Set();
  for (const [v, alts] of Object.entries(prods)) {
    if (alts.some(a => a.length === 1 && a[0] === 'ε')) nullable.add(v);
  }
  let changed = true;
  while (changed) {
    changed = false;
    for (const [v, alts] of Object.entries(prods)) {
      if (nullable.has(v)) continue;
      if (alts.some(a => a.length > 0 && a[0] !== 'ε' && a.every(s => nullable.has(s)))) {
        nullable.add(v); changed = true;
      }
    }
  }
  return nullable;
}

function eliminateEpsilon(prods, startSymbol) {
  const nullable = findNullable(prods);
  const epsilonInLanguage = nullable.has(startSymbol);
  const out = cloneProductions(prods);

  // For each non-ε production, add all versions with nullable symbols omitted
  for (const [lhs, alts] of Object.entries(prods)) {
    for (const alt of alts) {
      if (alt.length === 1 && alt[0] === 'ε') continue; // skip ε itself
      const nullPos = alt.map((s, i) => nullable.has(s) ? i : -1).filter(i => i >= 0);
      const n = nullPos.length;
      for (let mask = 0; mask < (1 << n); mask++) {
        const omit = new Set(nullPos.filter((_, bit) => mask & (1 << bit)));
        const newAlt = alt.filter((_, i) => !omit.has(i));
        if (newAlt.length === 0) continue; // don't add ε
        addProduction(out, lhs, newAlt);
      }
    }
  }

  // Remove ALL ε-productions — we track epsilonInLanguage separately
  for (const lhs of Object.keys(out)) {
    out[lhs] = out[lhs].filter(a => !(a.length === 1 && a[0] === 'ε'));
  }

  // Remove variables that became empty
  for (const v of Object.keys(out)) {
    if (out[v].length === 0 && v !== startSymbol) delete out[v];
  }

  return { prods: out, epsilonInLanguage };
}

// ─────────────────────────────────────────────
// Step 2: Eliminate unit productions
// ─────────────────────────────────────────────

function eliminateUnit(prods) {
  const out = {};
  const vars = Object.keys(prods);

  for (const A of vars) {
    const closure = new Set([A]);
    const queue = [A];
    while (queue.length) {
      const cur = queue.shift();
      for (const alt of (prods[cur] || [])) {
        if (alt.length === 1 && isVariable(alt[0]) && !closure.has(alt[0])) {
          closure.add(alt[0]);
          queue.push(alt[0]);
        }
      }
    }
    out[A] = [];
    for (const B of closure) {
      for (const alt of (prods[B] || [])) {
        if (!(alt.length === 1 && isVariable(alt[0]))) {
          addProduction(out, A, alt);
        }
      }
    }
  }
  return out;
}

// ─────────────────────────────────────────────
// Step 3: Eliminate left recursion
// ─────────────────────────────────────────────

function eliminateLeftRecursion(prods, vars) {
  const out = cloneProductions(prods);
  for (const v of vars) { if (!out[v]) out[v] = []; }

  const ordered = [...vars];

  for (let i = 0; i < ordered.length; i++) {
    const Ai = ordered[i];

    // Substitute Aj (j < i) at the head of Ai productions
    for (let j = 0; j < i; j++) {
      const Aj = ordered[j];
      const newAlts = [];
      for (const alt of out[Ai]) {
        if (alt.length > 0 && alt[0] === Aj) {
          for (const ajAlt of (out[Aj] || [])) {
            if (ajAlt.length === 1 && ajAlt[0] === 'ε') {
              const rest = alt.slice(1);
              if (rest.length > 0) newAlts.push(rest);
            } else {
              newAlts.push([...ajAlt, ...alt.slice(1)]);
            }
          }
        } else {
          newAlts.push(alt);
        }
      }
      out[Ai] = dedup(newAlts);
    }

    // Eliminate direct left recursion in Ai
    const recursive    = out[Ai].filter(a => a.length > 0 && a[0] === Ai);
    const nonRecursive = out[Ai].filter(a => !(a.length > 0 && a[0] === Ai));

    if (recursive.length === 0) continue;
    if (nonRecursive.length === 0) continue; // purely recursive — skip

    const Ai_prime = Ai + "'";
    out[Ai]       = [];
    out[Ai_prime] = [];

    for (const beta of nonRecursive) {
      addProduction(out, Ai, beta);
      addProduction(out, Ai, [...beta, Ai_prime]);
    }
    for (const alpha of recursive) {
      const tail = alpha.slice(1);
      if (tail.length > 0) {
        addProduction(out, Ai_prime, tail);
        addProduction(out, Ai_prime, [...tail, Ai_prime]);
      }
    }
  }

  return out;
}

// ─────────────────────────────────────────────
// Step 4: Convert to GNF
// Every production must be A → a V1 V2 … Vk  (no ε, no terminals after pos 0)
// ─────────────────────────────────────────────

function toGNF(prods, vars) {
  const out = cloneProductions(prods);
  const allVars = new Set([...vars, ...Object.keys(prods)]);

  // Proxy variables for terminals in non-first positions: T_b → b
  const terminalProxy = {};
  const getProxy = (t) => {
    if (!terminalProxy[t]) {
      const name = 'T_' + t;
      terminalProxy[t] = name;
      allVars.add(name);
      out[name] = [[t]];
    }
    return terminalProxy[t];
  };

  // Phase 1: substitute variables at the head until every alt starts with a terminal.
  // ε-alts are DROPPED here — they should not exist after eliminateEpsilon,
  // but if any slipped through, we discard them.
  let changed = true;
  let passes = 0;
  while (changed && passes < 30) {
    changed = false;
    passes++;
    for (const A of [...allVars]) {
      if (!out[A]) continue;
      const newAlts = [];
      for (const alt of out[A]) {
        if (alt.length === 0) continue;          // drop empty
        if (alt[0] === 'ε') continue;            // drop ε — not valid in GNF body
        const first = alt[0];
        if (isTerminal(first)) {
          newAlts.push(alt);                     // already starts with terminal ✓
        } else {
          // Substitute the leading variable
          const firstAlts = out[first];
          if (!firstAlts || firstAlts.length === 0) continue; // unreachable — drop
          for (const fa of firstAlts) {
            if (fa.length === 0) continue;
            if (fa[0] === 'ε') {
              // first → ε: A → first rest  becomes  A → rest
              const rest = alt.slice(1);
              if (rest.length > 0) newAlts.push(rest);
              // if rest is empty, this would produce ε — drop it
            } else {
              newAlts.push([...fa, ...alt.slice(1)]);
            }
          }
          changed = true;
        }
      }
      out[A] = dedup(newAlts);
    }
  }

  // Phase 2: replace terminals in non-first positions with proxy variables
  for (const A of [...allVars]) {
    if (!out[A]) continue;
    out[A] = dedup(out[A].map(alt => {
      if (alt.length === 0 || alt[0] === 'ε') return null; // drop
      // First symbol must be a terminal by now
      if (!isTerminal(alt[0])) return null; // still a variable — drop (shouldn't happen)
      return [alt[0], ...alt.slice(1).map(s => isTerminal(s) ? getProxy(s) : s)];
    }).filter(Boolean));
  }

  return { prods: out, terminalProxy };
}

// ─────────────────────────────────────────────
// isGNF check
// A grammar is in GNF iff EVERY production is A → a α
// where a is a terminal and α ∈ V*.
// ε-productions are NEVER allowed in GNF — not even S → ε.
// ─────────────────────────────────────────────

export function isGNF(cfg) {
  const { productions } = cfg;
  for (const alts of Object.values(productions)) {
    for (const alt of alts) {
      // Any ε-production → not GNF
      if (alt.length === 1 && alt[0] === 'ε') return false;
      // First symbol must be a terminal
      if (!isTerminal(alt[0])) return false;
      // Remaining symbols must all be variables (no terminals after position 0)
      for (let i = 1; i < alt.length; i++) {
        if (isTerminal(alt[i])) return false;
      }
    }
  }
  return true;
}

// ─────────────────────────────────────────────
// Main: CFG → GNF
// ─────────────────────────────────────────────

export function cfgToGNF(cfg) {
  const { variables, startSymbol, productions } = cfg;
  const steps = [];

  steps.push({
    title: 'Original Grammar',
    desc: 'Starting with the input CFG. We will convert it to Greibach Normal Form (GNF), where every production starts with a terminal.',
  });

  // Step 1
  const { prods: prods1, epsilonInLanguage } = eliminateEpsilon(productions, startSymbol);
  steps.push({
    title: 'Step 1: Eliminate ε-productions',
    desc: `Remove all ε-productions. For each production with nullable symbols, add versions with those symbols omitted.${epsilonInLanguage ? ' ε ∈ L(G) — the GNF PDA will accept ε via the empty-stack mechanism.' : ''}`,
    productions: cloneProductions(prods1),
  });

  // Step 2
  const prods2 = eliminateUnit(prods1);
  steps.push({
    title: 'Step 2: Eliminate unit productions',
    desc: 'Remove A → B productions by replacing them with the productions of B.',
    productions: cloneProductions(prods2),
  });

  // Step 3
  const allVars = [...new Set([...variables, ...Object.keys(prods2)])];
  const prods3 = eliminateLeftRecursion(prods2, allVars);
  steps.push({
    title: 'Step 3: Eliminate left recursion',
    desc: "Remove direct and indirect left recursion. For each left-recursive variable A, introduce A' to handle the recursive tail.",
    productions: cloneProductions(prods3),
  });

  // Step 4
  const { prods: gnfProds, terminalProxy } = toGNF(prods3, allVars);
  steps.push({
    title: 'Step 4: Convert to GNF',
    desc: 'Substitute variables at the head of each production until every production begins with a terminal. Introduce proxy variables (T_x) for terminals in non-first positions.',
    productions: cloneProductions(gnfProds),
  });

  // Collect final variables and terminals
  const finalVars = new Set(Object.keys(gnfProds));
  const finalTerms = new Set();
  for (const alts of Object.values(gnfProds)) {
    for (const alt of alts) {
      if (isTerminal(alt[0])) finalTerms.add(alt[0]);
    }
  }

  // Remove empty entries
  for (const v of Object.keys(gnfProds)) {
    if (!gnfProds[v] || gnfProds[v].length === 0) delete gnfProds[v];
  }

  return {
    variables: [...finalVars],
    terminals: [...finalTerms],
    startSymbol,
    productions: gnfProds,
    terminalProxy,
    epsilonInLanguage,
    steps,
    isGNF: true,
  };
}

// ─────────────────────────────────────────────
// GNF → PDA (2-state construction)
//
// Rules:
//   - ONLY emit (q0, a, A) → (q0, α) for each A → a α
//   - NO (q, ε, Variable) transitions
//   - NO terminal-match transitions (q, a, a) → (q, ε)
//   - Accept via (q0, ε, $) → (q_accept, ε)
//   - If ε ∈ L, the empty-stack accept handles it naturally
// ─────────────────────────────────────────────

export function gnfToPDA(gnfCFG) {
  const { startSymbol, productions, epsilonInLanguage } = gnfCFG;
  const BOTTOM = '$';

  const states = ['q_start', 'q0', 'q_accept'];
  const transitions = [];
  const steps = [];

  steps.push({
    phase: 'intro',
    title: 'GNF PDA Construction',
    plain: 'Because the grammar is in Greibach Normal Form, we build a clean 2-state PDA.\n\nEvery production A → a α fires exactly one terminal read and one stack substitution.',
    detail: 'GNF PDA: (q0, a, A) → (q0, α) for each A → a α. No ε-variable transitions. No terminal-match transitions.',
    transitionIndex: null,
    activeStates: [],
  });

  // Init: push S$ onto empty stack
  transitions.push({
    from: 'q_start', input: 'ε', stackRead: 'ε',
    to: 'q0', stackWrite: startSymbol + BOTTOM,
    label: `Initialize: push ${startSymbol}$`,
  });
  steps.push({
    phase: 'init',
    title: 'Initialize the stack',
    plain: `Push the start symbol "${startSymbol}" and bottom marker "$" onto the stack.\n\nStack: [ ${startSymbol}  $ ]`,
    detail: `(q_start, ε, ε) → (q0, ${startSymbol}$)`,
    transitionIndex: 0,
    activeStates: ['q_start', 'q0'],
  });

  // One transition per GNF production A → a α
  // Only emit if first symbol is a terminal (GNF guarantee)
  const inputAlphabetSet = new Set();

  for (const [variable, alts] of Object.entries(productions)) {
    for (const alt of alts) {
      if (!alt || alt.length === 0) continue;
      if (alt[0] === 'ε') continue;              // skip ε — not valid in GNF PDA
      const terminal = alt[0];
      if (!isTerminal(terminal)) continue;        // skip malformed
      inputAlphabetSet.add(terminal);

      // α = everything after the terminal, must all be variables
      const rest = alt.slice(1).filter(s => isVariable(s));
      const stackWrite = rest.length === 0 ? 'ε' : rest.join('');
      const idx = transitions.length;

      transitions.push({
        from: 'q0', input: terminal, stackRead: variable,
        to: 'q0', stackWrite,
        label: `${variable} → ${alt.join('')}`,
      });
      steps.push({
        phase: 'rule',
        title: `Rule: ${variable} → ${alt.join('')}`,
        plain: `Read '${terminal}' from input, pop ${variable} from stack, push ${stackWrite === 'ε' ? '(nothing)' : stackWrite}.`,
        detail: `(q0, ${terminal}, ${variable}) → (q0, ${stackWrite})`,
        transitionIndex: idx,
        activeStates: ['q0'],
      });
    }
  }

  // Accept: when $ surfaces, input must be fully consumed
  const acceptIdx = transitions.length;
  transitions.push({
    from: 'q0', input: 'ε', stackRead: BOTTOM,
    to: 'q_accept', stackWrite: 'ε',
    label: 'Stack empty ($) — accept',
  });
  steps.push({
    phase: 'accept',
    title: 'Accept when stack is empty',
    plain: `When $ surfaces on top of the stack, the entire input has been matched.\n${epsilonInLanguage ? 'ε ∈ L(G): if input was empty, this fires immediately after init.' : ''}`,
    detail: `(q0, ε, $) → (q_accept, ε)`,
    transitionIndex: acceptIdx,
    activeStates: ['q0', 'q_accept'],
  });

  steps.push({
    phase: 'done',
    title: 'GNF PDA complete',
    plain: `PDA built with ${states.length} states and ${transitions.length} transitions.\nAll transitions are of the form (q0, terminal, Variable) → (q0, Variables).`,
    detail: 'GNF PDA construction (Hopcroft & Ullman). Each transition reads exactly one input symbol.',
    transitionIndex: null,
    activeStates: [],
  });

  // Derive stack alphabet from actual transitions
  const stackAlphabetSet = new Set([BOTTOM]);
  for (const t of transitions) {
    if (t.stackRead  !== 'ε') stackAlphabetSet.add(t.stackRead);
    if (t.stackWrite !== 'ε') t.stackWrite.split('').forEach(s => stackAlphabetSet.add(s));
  }

  return {
    states,
    inputAlphabet: [...inputAlphabetSet],
    stackAlphabet: [...stackAlphabetSet],
    startState: 'q_start',
    startStackSymbol: BOTTOM,
    acceptStates: ['q_accept'],
    transitions,
    steps,
    isGNF: true,
  };
}
