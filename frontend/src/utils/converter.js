

const BOTTOM = '$';

// ─────────────────────────────────────────────
// CFG → PDA
// ─────────────────────────────────────────────

export function cfgToPDA(cfg) {
  const { variables, terminals, startSymbol, productions } = cfg;

  const states = ['q_start', 'q_loop', 'q_accept'];
  const stackAlphabet = [...variables, ...terminals, BOTTOM];
  const transitions = [];
  const steps = [];

  // ── Intro ──
  steps.push({
    phase: 'intro',
    title: 'What are we building?',
    plain: `We are converting your grammar into a Pushdown Automaton (PDA) — a machine that uses a stack to remember things while reading input.\n\nA PDA reads one input symbol at a time and can push or pop exactly one symbol on the stack per step.`,
    detail: `A PDA is defined as (Q, Sigma, Gamma, delta, q0, Z0, F).\nQ = states, Sigma = input alphabet, Gamma = stack alphabet,\ndelta = transition function, q0 = start state, Z0 = bottom marker, F = accept states.`,
    transitionIndex: null,
    activeStates: [],
  });

  // ── 3 states ──
  steps.push({
    phase: 'states',
    title: 'The PDA uses exactly 3 states',
    plain: `Every CFG converts to a PDA with just 3 states:\n\n  q0 (start)  — where we begin\n  q1 (loop)   — where all the work happens\n  q2 (accept) — where we finish if the input matched\n\nNo matter how complex your grammar is, we always use these same 3 states.`,
    detail: `This is the standard 3-state construction (Sipser, Theorem 2.20). The complexity of the grammar is encoded in the transitions, not in the number of states.`,
    transitionIndex: null,
    activeStates: ['q_start', 'q_loop', 'q_accept'],
  });

  // ── Push start symbol ──
  transitions.push({
    from: 'q_start',
    input: 'ε',
    stackRead: 'ε',
    to: 'q_loop',
    stackWrite: startSymbol + BOTTOM,
    label: `Initialize: push ${startSymbol} then $ onto the stack`,
  });

  steps.push({
    phase: 'init',
    title: `Step 1 — Load the start symbol onto the stack`,
    plain: `Before reading any input, push "${startSymbol}" (your start symbol) and "$" (a bottom marker) onto the stack.\n\nStack now looks like:  [ ${startSymbol}  $  ]\n                         top           bottom`,
    detail: `Transition: (q0, ε, ε) → (q1, ${startSymbol}$)\n\nFrom q0, without reading input (ε) and without popping anything (ε), move to q1 and push "${startSymbol}$". The $ acts as a sentinel so we know when the stack is empty.`,
    transitionIndex: 0,
    activeStates: ['q_start', 'q_loop'],
  });

  // ── Production rules intro ──
  steps.push({
    phase: 'rules-intro',
    title: 'Step 2 — Turn each grammar rule into a stack swap',
    plain: `For every rule in your grammar, we add a PDA transition.\n\nFor example, the rule "S → aSb" becomes:\n  "If S is on top of the stack, pop S and push aSb"\n\nThe PDA non-deterministically guesses which rule to apply — just like a grammar derivation.`,
    detail: `These are variable-expansion transitions of the form:\n  (q1, ε, A) → (q1, alpha)\nwhere A is a variable and alpha is the right-hand side of a production.\nNo input is consumed — this is a free stack substitution.`,
    transitionIndex: null,
    activeStates: ['q_loop'],
  });

  for (const [variable, alts] of Object.entries(productions)) {
    for (const alt of alts) {
      const stackWrite = alt[0] === 'ε' ? 'ε' : alt.join('');
      const rhs = alt.join('') || 'ε';
      const idx = transitions.length;
      transitions.push({
        from: 'q_loop',
        input: 'ε',
        stackRead: variable,
        to: 'q_loop',
        stackWrite,
        label: `Rule: ${variable} → ${rhs}`,
      });
      steps.push({
        phase: 'rule',
        title: `Rule: ${variable} → ${rhs}`,
        plain: `Grammar rule "${variable} → ${rhs}" becomes:\n\n  Pop:  ${variable}  (from top of stack)\n  Push: ${stackWrite === 'ε' ? '(nothing)' : stackWrite.split('').join('  ')}\n\nNo input is read. This is a free stack swap that simulates one derivation step.`,
        detail: `Transition: (q1, ε, ${variable}) → (q1, ${stackWrite})\n\nε on input means no character is consumed. We simply replace ${variable} on the stack with "${stackWrite}". The symbols are pushed right-to-left so the leftmost symbol ends up on top.`,
        transitionIndex: idx,
        activeStates: ['q_loop'],
      });
    }
  }

  // ── Terminal matches intro ──
  steps.push({
    phase: 'terminals-intro',
    title: 'Step 3 — Match each terminal against the input',
    plain: `A PDA can only inspect ONE symbol at the top of the stack at a time.\n\nFor each terminal (like 'a' or 'b'), we add exactly one transition:\n  "If 'a' is on top of the stack AND 'a' is the next input character, consume both."\n\nThis is how the PDA verifies that the input matches what the grammar expected.`,
    detail: `These are match transitions of the form:\n  (q1, a, a) → (q1, ε)\n\nCritically, both the input symbol and the stack symbol must be the SAME single character. Multi-symbol stack reads like (q1, Sa, Sa) are NOT valid PDA transitions.`,
    transitionIndex: null,
    activeStates: ['q_loop'],
  });

  for (const terminal of terminals) {
    // Terminals are guaranteed to be single characters by the parser.
    // We generate exactly one transition per terminal: (q1, a, a) → (q1, ε)
    const idx = transitions.length;
    transitions.push({
      from: 'q_loop',
      input: terminal,
      stackRead: terminal,
      to: 'q_loop',
      stackWrite: 'ε',
      label: `Match terminal '${terminal}': read from input, pop from stack`,
    });
    steps.push({
      phase: 'terminal',
      title: `Match terminal '${terminal}'`,
      plain: `When '${terminal}' is on top of the stack AND '${terminal}' is the next input character:\n\n  Read '${terminal}' from input   (consume it)\n  Pop  '${terminal}' from stack   (remove it)\n  Stay in q1\n\nThis "checks off" one expected terminal symbol.`,
      detail: `Transition: (q1, ${terminal}, ${terminal}) → (q1, ε)\n\nBoth the input read and the stack pop are the single character '${terminal}'. This is a valid PDA transition — exactly one stack symbol is inspected.`,
      transitionIndex: idx,
      activeStates: ['q_loop'],
    });
  }

  // ── Accept ──
  const acceptIdx = transitions.length;
  transitions.push({
    from: 'q_loop',
    input: 'ε',
    stackRead: BOTTOM,
    to: 'q_accept',
    stackWrite: 'ε',
    label: 'Stack empty ($ reached) — accept the input',
  });

  steps.push({
    phase: 'accept',
    title: 'Step 4 — Accept when the stack is empty',
    plain: `When the "$" bottom marker surfaces on top of the stack, the entire stack has been consumed — we matched everything!\n\n  Pop $ from stack\n  Move to q2 (accept state)\n  The input string is accepted.`,
    detail: `Transition: (q1, ε, $) → (q2, ε)\n\nThe $ marker acts as a sentinel. When it reaches the top, the derivation is complete and the input has been fully matched.`,
    transitionIndex: acceptIdx,
    activeStates: ['q_loop', 'q_accept'],
  });

  // ── Done ──
  steps.push({
    phase: 'done',
    title: 'Conversion complete',
    plain: `Your PDA is ready.\n\n  States:      ${states.length}  (q0, q1, q2)\n  Transitions: ${transitions.length}\n\nThe PDA accepts a string if and only if your grammar can generate it. Every transition operates on exactly one stack symbol — the PDA is theoretically correct.`,
    detail: `This is the standard 3-state PDA construction for CFGs (Sipser Theorem 2.20). It works for any context-free grammar. The PDA simulates all possible leftmost derivations non-deterministically.`,
    transitionIndex: null,
    activeStates: [],
  });

  return {
    states,
    inputAlphabet: terminals,
    stackAlphabet,
    startState: 'q_start',
    startStackSymbol: BOTTOM,
    acceptStates: ['q_accept'],
    transitions,
    steps,
  };
}

// ─────────────────────────────────────────────
// PDA → CFG
// ─────────────────────────────────────────────

export function pdaToCFG(pda) {
  const { transitions, states, startState, acceptStates } = pda;
  const productions = {};
  const steps = [];
  const variableSet = new Set();
  const terminalSet = new Set();

  steps.push({
    phase: 'intro',
    title: 'What are we doing?',
    plain: `We are going the other direction — reading a PDA's transitions and reconstructing the grammar rules it was built from.\n\nEvery stack-swap transition in the PDA encodes exactly one grammar production rule.`,
    detail: `For a well-formed 3-state PDA (q_start → q_loop → q_accept), the reconstruction is direct:\n  (q1, ε, A) → (q1, alpha)  encodes  A → alpha\n  (q1, a, a) → (q1, ε)      identifies 'a' as a terminal`,
    activeStates: [],
  });

  // Find start symbol
  let startSymbol = null;
  for (const t of transitions) {
    if (t.from === startState && t.to !== startState) {
      const pushed = t.stackWrite.replace(BOTTOM, '').trim();
      if (pushed && pushed !== 'ε') { startSymbol = pushed; break; }
    }
  }
  if (!startSymbol) startSymbol = 'S';

  steps.push({
    phase: 'start',
    title: `Start symbol is "${startSymbol}"`,
    plain: `Look at the very first transition (from q0 to q1). It pushes "${startSymbol}$" onto the stack.\n\nThe symbol before "$" is the start symbol: "${startSymbol}"`,
    detail: `The initialization transition (q_start, ε, ε) → (q_loop, ${startSymbol}$) tells us the grammar's start symbol is ${startSymbol}.`,
    activeStates: [startState],
  });

  steps.push({
    phase: 'rules-intro',
    title: 'Reading back the grammar rules',
    plain: `Now we scan every transition of the form:\n  "pop A from stack, push alpha (no input read)"\n\nEach one translates directly to the grammar rule:\n  A → alpha`,
    detail: `Transitions (q_loop, ε, A) → (q_loop, alpha) encode productions A → alpha. We collect all of them to rebuild the grammar.`,
    activeStates: ['q_loop'],
  });

  // Recover productions
  for (const t of transitions) {
    if (t.input === 'ε' && t.stackRead !== 'ε' && t.stackRead !== BOTTOM) {
      const lhs = t.stackRead;
      variableSet.add(lhs);
      const rhsStr = t.stackWrite;
      let rhs;
      if (rhsStr === 'ε' || rhsStr === '') {
        rhs = ['ε'];
      } else {
        rhs = rhsStr.split('').filter(c => c !== ' ');
        for (const sym of rhs) {
          if (/[A-Z]/.test(sym)) variableSet.add(sym);
          else if (sym !== 'ε' && sym !== BOTTOM) terminalSet.add(sym);
        }
      }
      if (!productions[lhs]) productions[lhs] = [];
      const key = rhs.join('');
      if (!productions[lhs].some(r => r.join('') === key)) {
        productions[lhs].push(rhs);
        steps.push({
          phase: 'rule',
          title: `Found rule: ${lhs} → ${rhs.join('')}`,
          plain: `Transition: "pop ${lhs}, push ${rhsStr}"\n\nDecodes to grammar rule:\n  ${lhs} → ${rhs.join('')}\n\nThe PDA was swapping ${lhs} for ${rhsStr} on the stack — that is exactly what the production rule says.`,
          detail: `(${t.from}, ε, ${lhs}) → (${t.to}, ${rhsStr})  decodes to  ${lhs} → ${rhs.join('')}`,
          activeStates: ['q_loop'],
        });
      }
    }
    if (t.input !== 'ε' && t.stackRead !== 'ε' && t.input === t.stackRead) {
      terminalSet.add(t.input);
    }
  }

  steps.push({
    phase: 'terminals',
    title: 'Identifying terminal symbols',
    plain: `Transitions that read a symbol from input AND pop the same symbol from the stack are "match" transitions.\n\nThese identify the terminal symbols:\n  ${[...terminalSet].join(', ') || '(none found)'}`,
    detail: `(q_loop, a, a) → (q_loop, ε) means 'a' is a terminal — it appears in the input and must be matched directly, one character at a time.`,
    activeStates: ['q_loop'],
  });

  if (!productions[startSymbol]) productions[startSymbol] = [['ε']];

  const totalProds = Object.values(productions).reduce((s, a) => s + a.length, 0);

  steps.push({
    phase: 'done',
    title: 'Grammar reconstructed',
    plain: `Done. Recovered grammar:\n\n  Start symbol: ${startSymbol}\n  Variables:    ${[...variableSet].join(', ') || 'none'}\n  Terminals:    ${[...terminalSet].join(', ') || 'none'}\n  Productions:  ${totalProds}`,
    detail: `The reconstructed grammar generates exactly the same language as the PDA accepts. The two formalisms are equivalent for context-free languages.`,
    activeStates: [],
  });

  return {
    variables: [...variableSet],
    terminals: [...terminalSet],
    startSymbol,
    productions,
    steps,
    pdaStates: states,
    pdaStartState: startState,
    pdaAcceptStates: acceptStates,
  };
}

// ─────────────────────────────────────────────
// DPDA / NPDA detection
// ─────────────────────────────────────────────

/**
 * A PDA is deterministic (DPDA) if no two transitions share the same
 * (from, input, stackRead) triple.  The standard 3-state CFG→PDA
 * construction is always non-deterministic because multiple rules can
 * share the same (q_loop, ε, A) key.
 *
 * Returns { isDPDA: bool, conflicts: [ [t1, t2], … ] }
 */
export function classifyPDA(pda) {
  // Group all transitions by (from, input, stackRead)
  const groups = new Map();
  for (const t of pda.transitions) {
    const key = `${t.from}|${t.input}|${t.stackRead}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(t);
  }

  const conflicts = [];
  for (const [, group] of groups) {
    if (group.length > 1) conflicts.push(group);
  }

  return { isDPDA: conflicts.length === 0, conflicts };
}
