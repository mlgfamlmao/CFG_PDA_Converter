/**
 * simulator.js
 * PDA simulation engine — BFS over non-deterministic configurations.
 * Returns the accepting path (if any) with full step-by-step trace.
 */

const MAX_CONFIGS = 8000;
const MAX_DEPTH   = 300;

// ─────────────────────────────────────────────
// Input validation
// ─────────────────────────────────────────────

export function validateInput(inputStr, pda) {
  const str = (inputStr === 'ε' || inputStr == null) ? '' : inputStr;
  if (str === '') return { valid: true, chars: [] };
  const chars = [...str];
  const alphabet = new Set(pda.inputAlphabet || []);
  // If alphabet is empty, any non-empty input is invalid
  if (alphabet.size === 0) {
    return { valid: false, error: `This PDA has no input alphabet — only ε (empty string) is accepted.` };
  }
  const unknown = chars.filter(c => !alphabet.has(c));
  if (unknown.length > 0) {
    return {
      valid: false,
      error: `Unknown symbol(s): ${[...new Set(unknown)].map(c => `'${c}'`).join(', ')}.\nValid terminals: ${[...alphabet].join(', ')}.`,
    };
  }
  return { valid: true, chars };
}

// ─────────────────────────────────────────────
// Transition matching
// ─────────────────────────────────────────────

function getApplicable(transitions, state, inputChar, stackTop) {
  return transitions.filter(t => {
    if (t.from !== state) return false;
    if (t.input !== 'ε' && t.input !== inputChar) return false;
    if (t.stackRead !== 'ε' && t.stackRead !== stackTop) return false;
    return true;
  });
}

// ─────────────────────────────────────────────
// Apply one transition
// ─────────────────────────────────────────────

function applyTransition(t, remaining, stack) {
  const newRemaining = t.input !== 'ε' ? remaining.slice(1) : remaining;

  let newStack = [...stack];
  if (t.stackRead !== 'ε') newStack.shift(); // pop top

  if (t.stackWrite !== 'ε' && t.stackWrite !== '') {
    // stackWrite = "aSb" means push a, S, b in that order so 'a' ends up on top.
    // We prepend them in reverse order so index 0 = leftmost = top of stack.
    // e.g. "aSb" → split → ['a','S','b'] → reverse → ['b','S','a']
    //   → prepend to stack → ['a','S','b', ...rest]  ✓  'a' is on top
    const syms = t.stackWrite.split('');
    for (let i = syms.length - 1; i >= 0; i--) {
      newStack.unshift(syms[i]);
    }
  }

  return { remaining: newRemaining, stack: newStack };
}

// ─────────────────────────────────────────────
// Acceptance check
// Accept by final state + empty input (standard).
// Also accept by empty stack + empty input as fallback.
// ─────────────────────────────────────────────

function isAccepted(state, remaining, stack, pda) {
  if (remaining.length !== 0) return false;
  if (pda.acceptStates.includes(state)) return true;
  // empty-stack acceptance (GNF PDA uses this via q_accept transition)
  if (stack.length === 0) return true;
  return false;
}

function configKey(state, remaining, stack) {
  return `${state}|${remaining.join('')}|${stack.join(',')}`;
}

// ─────────────────────────────────────────────
// BFS simulation
// ─────────────────────────────────────────────

export function simulate(pda, inputStr) {
  const input = (inputStr === 'ε' || inputStr == null) ? '' : inputStr;
  const validation = validateInput(input, pda);
  if (!validation.valid) return { accepted: false, error: validation.error, steps: [] };

  const inputChars = validation.chars; // [] for empty string

  const initConfig = {
    state: pda.startState,
    remaining: inputChars,
    stack: [],   // empty — init transition pushes S$ itself
    path: [],
    depth: 0,
  };

  const queue = [initConfig];
  const visited = new Set();
  let configsExplored = 0;

  while (queue.length > 0 && configsExplored < MAX_CONFIGS) {
    const cfg = queue.shift();
    configsExplored++;

    const { state, remaining, stack, path, depth } = cfg;
    if (depth > MAX_DEPTH) continue;

    const key = configKey(state, remaining, stack);
    if (visited.has(key)) continue;
    visited.add(key);

    if (isAccepted(state, remaining, stack, pda)) {
      return {
        accepted: true,
        steps: buildSteps(path, inputChars, pda),
        configsExplored,
      };
    }

    const stackTop  = stack.length > 0 ? stack[0] : null;
    const inputChar = remaining.length > 0 ? remaining[0] : null;
    const applicable = getApplicable(pda.transitions, state, inputChar, stackTop);

    for (const t of applicable) {
      const { remaining: newRem, stack: newStack } = applyTransition(t, remaining, stack);
      queue.push({
        state: t.to,
        remaining: newRem,
        stack: newStack,
        depth: depth + 1,
        path: [...path, {
          transition: t,
          beforeState: state,
          afterState: t.to,
          beforeStack: [...stack],
          afterStack: newStack,
          remainingBefore: [...remaining],
          remainingAfter: newRem,
          inputConsumed: t.input !== 'ε' ? t.input : null,
        }],
      });
    }
  }

  return {
    accepted: false,
    steps: [],
    configsExplored,
    error: configsExplored >= MAX_CONFIGS
      ? 'Search limit reached — the input may not be in the language, or the grammar is highly ambiguous.'
      : null,
  };
}

// ─────────────────────────────────────────────
// Build human-readable steps
// ─────────────────────────────────────────────

function buildSteps(path, inputChars, pda) {
  const stateNames = { q_start: 'q₀', q_loop: 'q₁', q_accept: 'q₂', q0: 'q₀', q_accept: 'q_accept' };
  const name = s => stateNames[s] || s;
  const BOTTOM = pda.startStackSymbol || '$';

  const steps = [];
  steps.push({
    stepNum: 0,
    type: 'init',
    state: pda.startState,
    stack: [],
    remaining: inputChars,
    description: `Start in ${name(pda.startState)}. Stack: empty. Input: "${inputChars.join('') || 'ε'}"`,
    transition: null,
    transitionLabel: null,
  });

  for (let i = 0; i < path.length; i++) {
    const p = path[i];
    const t = p.transition;
    const readPart  = t.input    !== 'ε' ? `read '${t.input}'` : 'no input read';
    const popPart   = t.stackRead  !== 'ε' ? `pop '${t.stackRead}'` : 'no pop';
    const pushPart  = t.stackWrite !== 'ε' ? `push '${t.stackWrite}'` : 'no push';
    const isLast    = i === path.length - 1;

    steps.push({
      stepNum: i + 1,
      type: isLast ? 'accept' : 'step',
      state: t.to,
      stack: p.afterStack,
      remaining: p.remainingAfter,
      description: `${readPart}, ${popPart}, ${pushPart} → move to ${name(t.to)}`,
      transition: t,
      transitionLabel: `(${name(t.from)}, ${t.input}, ${t.stackRead}) → (${name(t.to)}, ${t.stackWrite})`,
    });
  }

  return steps;
}

// ─────────────────────────────────────────────
// Parse raw PDA transition lines
// Format: from,input,stackRead,to,stackWrite
// ─────────────────────────────────────────────

export function parsePDATransitions(text) {
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
  const transitions = [];
  for (const line of lines) {
    const parts = line.split(',');
    if (parts.length < 5) return { error: `Bad line: "${line}"\nFormat: from,input,stackRead,to,stackWrite` };
    transitions.push({
      from:       parts[0].trim(),
      input:      parts[1].trim(),
      stackRead:  parts[2].trim(),
      to:         parts[3].trim(),
      stackWrite: parts[4].trim(),
      label:      parts.slice(5).join(',').trim() || '',
    });
  }
  if (transitions.length === 0) return { error: 'No transitions found.' };

  const stateSet = new Set();
  const acceptStates = new Set();
  const inputAlphabet = new Set();
  for (const t of transitions) {
    stateSet.add(t.from); stateSet.add(t.to);
    if (t.to.includes('accept')) acceptStates.add(t.to);
    if (t.input !== 'ε') inputAlphabet.add(t.input);
  }

  // Infer start stack symbol from first init transition (ε,ε → pushes X$)
  let startStackSymbol = '$';
  const initT = transitions.find(t => t.input === 'ε' && t.stackRead === 'ε' && t.stackWrite.endsWith('$'));
  if (initT) startStackSymbol = '$';

  return {
    pda: {
      states: [...stateSet],
      transitions,
      startState: transitions[0].from,
      acceptStates: [...acceptStates],
      inputAlphabet: [...inputAlphabet],
      startStackSymbol,
    },
  };
}
