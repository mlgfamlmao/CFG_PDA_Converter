import { useState, useEffect, useRef, useCallback } from 'react';
import { parseCFG } from '../utils/parser.js';
import { cfgToPDA, pdaToCFG } from '../utils/converter.js';

const BOTTOM = '$';

// ─────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────

function Sym({ val }) {
  if (val === 'ε') return <span className="sym-eps">ε</span>;
  return <span className="sym-pill">{val}</span>;
}

// Insert ε at cursor position in a textarea
function insertEpsilon(ref, value, setValue) {
  const el = ref.current;
  if (!el) { setValue(value + 'ε'); return; }
  const start = el.selectionStart;
  const end   = el.selectionEnd;
  const next  = value.slice(0, start) + 'ε' + value.slice(end);
  setValue(next);
  // Restore cursor after React re-render
  requestAnimationFrame(() => {
    el.focus();
    el.setSelectionRange(start + 1, start + 1);
  });
}

function EpsilonBtn({ textareaRef, value, setValue }) {
  return (
    <button
      type="button"
      className="btn-epsilon"
      onClick={() => insertEpsilon(textareaRef, value, setValue)}
      title="Insert ε (epsilon) at cursor"
    >
      insert ε
    </button>
  );
}

function CFGDisplay({ cfg }) {
  if (!cfg) return null;
  return (
    <div className="cfg-display-wrap">
      <div className="cfg-display">
        {Object.entries(cfg.productions).map(([lhs, alts]) => (
          <div key={lhs} className="production-row">
            <span className="production-lhs">{lhs}</span>
            <span className="production-arrow">→</span>
            <span className="production-rhs">{alts.map(a => a.join('')).join(' | ')}</span>
          </div>
        ))}
      </div>
      <div className="cfg-meta">
        <span className="meta-tag">Start: {cfg.startSymbol}</span>
        <span className="meta-tag">Variables: {cfg.variables.join(', ')}</span>
        <span className="meta-tag">Terminals: {cfg.terminals.length > 0 ? cfg.terminals.join(', ') : 'none'}</span>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────
// Stack Visualizer — clean, correct, readable
// ─────────────────────────────────────────────

// A single stack column: renders cells top-to-bottom
// cells: array of { sym, role } where role = 'top'|'pop'|'push'|'normal'|'bot'
function StackColumn({ cells, label, empty = false }) {
  return (
    <div className="sv-col">
      <div className="sv-col-label">{label}</div>
      <div className="sv-cells">
        {empty || cells.length === 0 ? (
          <div className="sv-empty">empty</div>
        ) : (
          cells.map((c, i) => (
            <div key={i} className={`sv-cell sv-cell-${c.role}`}>
              <span className="sv-sym">{c.sym}</span>
              {c.role === 'pop'  && <span className="sv-badge sv-badge-pop">pop</span>}
              {c.role === 'push' && <span className="sv-badge sv-badge-push">push</span>}
              {c.role === 'top'  && <span className="sv-badge sv-badge-top">top</span>}
            </div>
          ))
        )}
      </div>
      <div className="sv-base" />
    </div>
  );
}

// Build before/after cells from a transition
function buildStackCells(transition) {
  if (!transition) return { before: [], after: [] };
  const { stackRead, stackWrite } = transition;

  // "Before" stack: show the symbol being popped on top, then a few placeholder symbols, then $
  // We show: [popped-sym (top), ..., $]
  const beforeCells = [];
  if (stackRead !== 'ε') {
    beforeCells.push({ sym: stackRead, role: 'pop' });
  }
  // Add a visual ellipsis row to indicate there may be more below
  beforeCells.push({ sym: '···', role: 'normal' });
  beforeCells.push({ sym: '$', role: 'bot' });

  // "After" stack: show pushed symbols on top, then ellipsis, then $
  const afterCells = [];
  if (stackWrite !== 'ε') {
    const pushed = stackWrite.split('');
    pushed.forEach((s, i) => {
      afterCells.push({ sym: s, role: i === 0 ? 'push' : 'push' });
    });
  }
  afterCells.push({ sym: '···', role: 'normal' });
  afterCells.push({ sym: '$', role: 'bot' });

  return { before: beforeCells, after: afterCells };
}

function StackViz({ transition }) {
  if (!transition) {
    return (
      <div className="sv-empty-hint">Hover a transition row to see its stack effect</div>
    );
  }

  const { before, after } = buildStackCells(transition);
  const { stackRead, stackWrite, input } = transition;

  const popLabel  = stackRead  !== 'ε' ? `Pop "${stackRead}"` : 'Pop nothing (ε)';
  const pushLabel = stackWrite !== 'ε' ? `Push "${stackWrite}"` : 'Push nothing (ε)';
  const readLabel = input !== 'ε' ? `Read input "${input}"` : 'No input read (ε)';

  return (
    <div className="sv-wrap">
      <div className="sv-summary">
        <span className="sv-summary-item sv-read">{readLabel}</span>
        <span className="sv-summary-item sv-pop">{popLabel}</span>
        <span className="sv-summary-item sv-push">{pushLabel}</span>
      </div>
      <div className="sv-diagram">
        <StackColumn cells={before} label="Before" />
        <div className="sv-arrow">→</div>
        <StackColumn cells={after} label="After" empty={stackWrite === 'ε' && stackRead === 'ε'} />
      </div>
      <div className="sv-legend">
        <span className="sv-leg sv-leg-pop">pop</span>
        <span className="sv-leg sv-leg-push">push</span>
        <span className="sv-leg sv-leg-bot">$ = bottom</span>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────
// PDA State Diagram
// ─────────────────────────────────────────────

function PDADiagram({ pda, activeStates = [], activeEdge = null }) {
  const stateOrder = [
    pda.startState,
    ...pda.states.filter(s => s !== pda.startState && !pda.acceptStates.includes(s)),
    ...pda.acceptStates,
  ];
  const uniqueStates = [...new Set(stateOrder)];
  const stateNames = { q_start: 'q₀', q_loop: 'q₁', q_accept: 'q₂' };
  const stateDesc  = { q_start: 'Start', q_loop: 'Loop', q_accept: 'Accept' };
  const edgeCounts = {};
  for (const t of pda.transitions) {
    const key = `${t.from}→${t.to}`;
    edgeCounts[key] = (edgeCounts[key] || 0) + 1;
  }
  return (
    <div className="pda-diagram">
      {uniqueStates.map((state, idx) => {
        const isStart  = state === pda.startState;
        const isAccept = pda.acceptStates.includes(state);
        const isActive = activeStates.includes(state);
        const nextState = uniqueStates[idx + 1];
        const edgeKey = nextState ? `${state}→${nextState}` : null;
        const edgeCount = edgeKey ? (edgeCounts[edgeKey] || 0) : 0;
        const edgeIsActive = edgeKey && activeEdge === edgeKey;
        return (
          <div key={state} className="pda-diagram-unit">
            <div className="pda-node-wrap">
              {isStart && <div className="pda-start-arrow">▶</div>}
              <div className={['pda-node', isStart ? 'pda-node-start' : '', isAccept ? 'pda-node-accept' : '', isActive ? 'pda-node-active' : ''].filter(Boolean).join(' ')}>
                <div className="pda-node-name">{stateNames[state] || state}</div>
                <div className="pda-node-desc">{stateDesc[state] || state}</div>
              </div>
            </div>
            {nextState && (
              <div className={`pda-edge ${edgeIsActive ? 'pda-edge-active' : ''}`}>
                <div className="pda-edge-arrow-wrap"><span className="pda-edge-arrow">→</span></div>
                <div className="pda-edge-label">{edgeCount} rule{edgeCount !== 1 ? 's' : ''}</div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

// ─────────────────────────────────────────────
// Transition table with hover stack preview
// ─────────────────────────────────────────────

function TransitionsTable({ transitions, highlightIndex, onHover }) {
  const [showAll, setShowAll] = useState(false);
  const LIMIT = 10;
  const visible = showAll ? transitions : transitions.slice(0, LIMIT);
  const rowRefs = useRef({});

  useEffect(() => {
    if (highlightIndex != null && rowRefs.current[highlightIndex]) {
      rowRefs.current[highlightIndex].scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [highlightIndex]);

  return (
    <div className="table-wrap-outer">
      <div className="transitions-table-wrap">
        <table className="transitions-table">
          <thead>
            <tr>
              <th>#</th><th>From</th><th>Read</th><th>Pop</th>
              <th>To</th><th>Push</th><th>Description</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((t, i) => (
              <tr key={i}
                ref={el => { rowRefs.current[i] = el; }}
                className={highlightIndex === i ? 'tr-highlighted' : ''}
                onMouseEnter={() => onHover && onHover(i)}
                onMouseLeave={() => onHover && onHover(null)}
              >
                <td className="td-num">{i + 1}</td>
                <td><Sym val={t.from} /></td>
                <td><Sym val={t.input} /></td>
                <td><Sym val={t.stackRead} /></td>
                <td><Sym val={t.to} /></td>
                <td>{t.stackWrite === 'ε' ? <span className="sym-eps">ε</span> : t.stackWrite.split('').map((c, j) => <Sym key={j} val={c} />)}</td>
                <td className="td-label">{t.label}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {transitions.length > LIMIT && (
        <button className="btn-show-more" onClick={() => setShowAll(!showAll)}>
          {showAll ? 'Show fewer' : `Show all ${transitions.length} transitions`}
        </button>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────
// Phase graphic (inside flashcard)
// ─────────────────────────────────────────────

function PhaseGraphic({ phase, step }) {
  if (phase === 'intro' || phase === 'states') {
    return (
      <div className="pg pg-states">
        <div className="pg-state pg-start">q₀<span>Start</span></div>
        <div className="pg-arr">→</div>
        <div className="pg-state pg-loop">q₁<span>Loop</span></div>
        <div className="pg-arr">→</div>
        <div className="pg-state pg-accept">q₂<span>Accept</span></div>
      </div>
    );
  }
  if (phase === 'init') {
    const sym = step?.plain?.match(/push "([^"]+)"/)?.[1]?.split('')[0] || 'S';
    return (
      <div className="pg pg-stack-init">
        <div className="pg-stack">
          <div className="pg-stack-cell pg-var">{sym}</div>
          <div className="pg-stack-cell pg-bot">$</div>
        </div>
        <div className="pg-stack-note">top → {sym}, bottom → $</div>
      </div>
    );
  }
  if (phase === 'rule') {
    const lhs = step?.title?.match(/^Rule:\s*(\S+)/)?.[1] || 'A';
    const rhs = step?.title?.match(/→\s*(.+)$/)?.[1] || '...';
    return (
      <div className="pg pg-rule">
        <div className="pg-rule-box pg-rule-from">
          <div className="pg-rule-lbl">Pop</div>
          <div className="pg-rule-sym pg-var">{lhs}</div>
        </div>
        <div className="pg-rule-mid">→</div>
        <div className="pg-rule-box pg-rule-to">
          <div className="pg-rule-lbl">Push</div>
          <div className="pg-rule-syms">
            {rhs === 'ε' ? <span className="pg-eps">ε</span> :
              rhs.split('').map((c, i) => (
                <span key={i} className={/[A-Z]/.test(c) ? 'pg-var' : 'pg-term'}>{c}</span>
              ))
            }
          </div>
        </div>
      </div>
    );
  }
  if (phase === 'rules-intro') {
    return (
      <div className="pg pg-rule">
        <div className="pg-rule-box pg-rule-from"><div className="pg-rule-lbl">Pop</div><div className="pg-rule-sym pg-var">A</div></div>
        <div className="pg-rule-mid">→</div>
        <div className="pg-rule-box pg-rule-to">
          <div className="pg-rule-lbl">Push</div>
          <div className="pg-rule-syms"><span className="pg-term">a</span><span className="pg-var">A</span><span className="pg-term">b</span></div>
        </div>
      </div>
    );
  }
  if (phase === 'terminal' || phase === 'terminals-intro') {
    const t = phase === 'terminal' ? (step?.title?.match(/'(.+)'/)?.[1] || 'a') : 'a';
    return (
      <div className="pg pg-match">
        <div className="pg-match-col"><div className="pg-match-lbl">Input</div><div className="pg-match-sym pg-input-sym">{t}</div></div>
        <div className="pg-match-eq"><div className="pg-match-check">= match</div></div>
        <div className="pg-match-col"><div className="pg-match-lbl">Stack top</div><div className="pg-match-sym pg-stack-sym">{t}</div></div>
        <div className="pg-match-result">Both consumed</div>
      </div>
    );
  }
  if (phase === 'accept') {
    return (
      <div className="pg pg-accept">
        <div className="pg-stack"><div className="pg-stack-cell pg-bot">$</div></div>
        <div className="pg-accept-msg">$ reached — stack empty — Accept</div>
      </div>
    );
  }
  if (phase === 'done') {
    return (
      <div className="pg pg-done">
        <div className="pg-done-check">✓</div>
        <div className="pg-done-msg">Conversion complete</div>
      </div>
    );
  }
  if (phase === 'start') {
    const sym = step?.title?.match(/"([^"]+)"/)?.[1] || 'S';
    return (
      <div className="pg pg-stack-init">
        <div className="pg-stack"><div className="pg-stack-cell pg-var">{sym}</div><div className="pg-stack-cell pg-bot">$</div></div>
        <div className="pg-stack-note">Start symbol: {sym}</div>
      </div>
    );
  }
  return null;
}

// ─────────────────────────────────────────────
// Flashcard
// ─────────────────────────────────────────────

const PHASE_THEME = {
  intro:             { bg: 'linear-gradient(145deg,#fff0f6,#ffe4ef)', border: '#ffb3cc', accent: '#e8325c', text: '#7a0a2a' },
  states:            { bg: 'linear-gradient(145deg,#fde8ee,#ffd6e4)', border: '#f0a0bc', accent: '#c41e47', text: '#6a0020' },
  init:              { bg: 'linear-gradient(145deg,#fff5f8,#ffe8f0)', border: '#ffb3c8', accent: '#e8325c', text: '#7a0a2a' },
  'rules-intro':     { bg: 'linear-gradient(145deg,#fff0f4,#ffdde8)', border: '#ffc0d0', accent: '#d42a52', text: '#700020' },
  rule:              { bg: 'linear-gradient(145deg,#fff5f8,#ffe0ea)', border: '#ffb3c8', accent: '#e8325c', text: '#7a0a2a' },
  'terminals-intro': { bg: 'linear-gradient(145deg,#fde8ee,#ffd0e0)', border: '#f090b0', accent: '#c41e47', text: '#6a0020' },
  terminal:          { bg: 'linear-gradient(145deg,#fff0f4,#ffdde8)', border: '#ffc0d0', accent: '#d42a52', text: '#700020' },
  accept:            { bg: 'linear-gradient(145deg,#ffe8f0,#ffd0e2)', border: '#f0a0bc', accent: '#e8325c', text: '#7a0a2a' },
  done:              { bg: 'linear-gradient(145deg,#fde8ee,#ffc8d8)', border: '#f090b0', accent: '#c41e47', text: '#6a0020' },
  start:             { bg: 'linear-gradient(145deg,#fff5f8,#ffe8f0)', border: '#ffb3c8', accent: '#e8325c', text: '#7a0a2a' },
  'rules-intro-pda': { bg: 'linear-gradient(145deg,#fff0f4,#ffdde8)', border: '#ffc0d0', accent: '#d42a52', text: '#700020' },
  terminals:         { bg: 'linear-gradient(145deg,#fde8ee,#ffd6e4)', border: '#f0a0bc', accent: '#c41e47', text: '#6a0020' },
};
const PHASE_LABEL = {
  intro: 'Overview', states: 'States', init: 'Initialize',
  'rules-intro': 'Rules', rule: 'Rule', 'terminals-intro': 'Terminals',
  terminal: 'Terminal', accept: 'Accept', done: 'Complete',
  start: 'Start Symbol', 'rules-intro-pda': 'Rules', terminals: 'Terminals',
};

function FlashCard({ step, stepIndex, total, direction }) {
  const theme = PHASE_THEME[step.phase] || PHASE_THEME.rule;
  const label = PHASE_LABEL[step.phase] || step.phase;
  const pct   = total > 1 ? Math.round((stepIndex / (total - 1)) * 100) : 100;
  const cls   = direction === 'back' ? 'fc-enter-back' : 'fc-enter-fwd';
  return (
    <div className={`flashcard ${cls}`}
      style={{ '--fc-bg': theme.bg, '--fc-border': theme.border, '--fc-accent': theme.accent, '--fc-text': theme.text }}>
      <div className="fc-header">
        <span className="fc-badge" style={{ background: theme.accent }}>{label}</span>
        <span className="fc-counter">{stepIndex + 1} / {total}</span>
      </div>
      <div className="fc-graphic"><PhaseGraphic phase={step.phase} step={step} /></div>
      <div className="fc-title">{step.title}</div>
      <div className="fc-body">{step.plain}</div>
      {step.detail && (
        <details className="fc-detail">
          <summary>Formal notation</summary>
          <div className="fc-detail-body">{step.detail}</div>
        </details>
      )}
      <div className="fc-progress">
        <div className="fc-progress-fill" style={{ width: `${pct}%`, background: theme.accent }} />
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────
// Card Deck
// ─────────────────────────────────────────────

function CardDeck({ steps, onStepChange }) {
  const [current, setCurrent] = useState(0);
  const [dir, setDir] = useState('fwd');
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(2500);
  const timerRef = useRef(null);
  const total = steps.length;

  const goTo = useCallback((idx, d = 'fwd') => {
    const c = Math.max(0, Math.min(idx, total - 1));
    setDir(d); setCurrent(c); onStepChange(c);
  }, [total, onStepChange]);

  const stopPlay = useCallback(() => { setPlaying(false); clearInterval(timerRef.current); }, []);
  const startPlay = useCallback(() => { if (current >= total - 1) goTo(0); setPlaying(true); }, [current, total, goTo]);

  useEffect(() => {
    if (playing) {
      timerRef.current = setInterval(() => {
        setCurrent(prev => {
          const next = prev + 1; setDir('fwd'); onStepChange(next);
          if (next >= total - 1) { setPlaying(false); clearInterval(timerRef.current); return total - 1; }
          return next;
        });
      }, speed);
    }
    return () => clearInterval(timerRef.current);
  }, [playing, speed, total, onStepChange]);

  useEffect(() => {
    stopPlay(); setCurrent(0); setDir('fwd'); onStepChange(0);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [steps]);

  const step = steps[current];
  return (
    <div className="card-deck">
      <div className="card-deck-stack">
        {current + 2 < total && <div className="card-ghost cg-3" />}
        {current + 1 < total && <div className="card-ghost cg-2" />}
        {current + 1 < total && <div className="card-ghost cg-1" />}
        {step && <FlashCard step={step} stepIndex={current} total={total} direction={dir} key={`${current}-${dir}`} />}
      </div>
      <div className="deck-nav">
        <button className="deck-nav-btn" onClick={() => { stopPlay(); goTo(current - 1, 'back'); }} disabled={current === 0}>← Previous</button>
        <div className="deck-nav-center">
          <button className={`deck-play-btn ${playing ? 'deck-pause-btn' : ''}`} onClick={() => playing ? stopPlay() : startPlay()}>
            {playing ? 'Pause' : 'Auto-play'}
          </button>
          <div className="deck-speed-row">
            <span>Speed</span>
            <select value={speed} onChange={e => setSpeed(Number(e.target.value))}>
              <option value={4000}>Slow</option>
              <option value={2500}>Normal</option>
              <option value={1200}>Fast</option>
            </select>
          </div>
        </div>
        <button className="deck-nav-btn" onClick={() => { stopPlay(); goTo(current + 1, 'fwd'); }} disabled={current >= total - 1}>Next →</button>
      </div>
      <div className="deck-dots">
        {steps.map((s, i) => (
          <button key={i} title={s.title}
            className={`deck-dot ${i === current ? 'dd-active' : ''} ${i < current ? 'dd-done' : ''}`}
            onClick={() => { stopPlay(); goTo(i, i > current ? 'fwd' : 'back'); }}
          />
        ))}
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────
// PDA Input section (shown after conversion)
// ─────────────────────────────────────────────

function PDAInputSection({ pda }) {
  const lines = pda.transitions.map(t =>
    `${t.from},${t.input},${t.stackRead},${t.to},${t.stackWrite}`
  ).join('\n');

  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    navigator.clipboard.writeText(lines).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  return (
    <div className="pda-input-section">
      <div className="pda-input-header">
        <div>
          <div className="card-label" style={{ margin: 0 }}>PDA Transition Input Format</div>
          <p className="pda-input-desc">
            Copy this into the PDA → CFG tab to verify the reverse conversion.
            Format: <code>from, input, stackRead, to, stackWrite</code>
          </p>
        </div>
        <button className="btn-copy" onClick={handleCopy}>
          {copied ? 'Copied!' : 'Copy'}
        </button>
      </div>
      <textarea
        className="cfg-textarea pda-input-textarea"
        readOnly
        value={lines}
        rows={pda.transitions.length + 1}
      />
      <div className="pda-input-stats">
        <span className="meta-tag">{pda.states.length} states</span>
        <span className="meta-tag">{pda.transitions.length} transitions</span>
        <span className="meta-tag">Start: {pda.startState}</span>
        <span className="meta-tag">Accept: {pda.acceptStates.join(', ')}</span>
        <span className="meta-tag">Stack bottom: {pda.startStackSymbol}</span>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────
// CFG → PDA Panel
// ─────────────────────────────────────────────

function CFGtoPDAPanel({ initialGrammar }) {
  const [inputText, setInputText] = useState(initialGrammar || 'S -> aSb | ε');
  const cfgTextareaRef = useRef(null);
  const [parsedCFG, setParsedCFG] = useState(null);
  const [pda, setPDA] = useState(null);
  const [error, setError] = useState(null);
  const [activeStates, setActiveStates] = useState([]);
  const [activeEdge, setActiveEdge] = useState(null);
  const [highlightTrans, setHighlightTrans] = useState(null);
  const [hoveredTrans, setHoveredTrans] = useState(null);
  const [showReverse, setShowReverse] = useState(false);
  const [reverseCFG, setReverseCFG] = useState(null);

  const handleConvert = () => {
    setError(null);
    const result = parseCFG(inputText);
    if (result.error) { setError(result.error); setParsedCFG(null); setPDA(null); return; }
    setParsedCFG(result);
    const p = cfgToPDA(result);
    setPDA(p);
    setActiveStates([]); setActiveEdge(null); setHighlightTrans(null);
    if (showReverse) setReverseCFG(pdaToCFG(p));
  };

  const handleReset = () => {
    setInputText('S -> aSb | ε');
    setParsedCFG(null); setPDA(null); setError(null);
    setActiveStates([]); setActiveEdge(null); setHighlightTrans(null);
    setShowReverse(false); setReverseCFG(null);
  };

  const handleStepChange = useCallback((idx) => {
    if (!pda) return;
    const step = pda.steps[idx];
    if (!step) return;
    setActiveStates(step.activeStates || []);
    setHighlightTrans(step.transitionIndex ?? null);
    const as = step.activeStates || [];
    setActiveEdge(as.length >= 2 ? `${as[0]}→${as[1]}` : null);
  }, [pda]);

  return (
    <div className="vis-root">

      {/* ── Section 1: Input ── */}
      <section className="vis-section">
        <div className="vis-section-head">
          <h2 className="vis-section-title">Grammar Input</h2>
          <p className="vis-section-sub">Enter your context-free grammar</p>
        </div>
        <div className="vis-input-grid">
          <div className="glass-card pad-card">
            <div className="card-label">Your Grammar</div>
            <textarea className="cfg-textarea" ref={cfgTextareaRef} value={inputText}
              onChange={e => setInputText(e.target.value)}
              placeholder={'S -> aSb | ε\nA -> aA | a'} spellCheck={false} />
            <div className="input-hint-row">
              <span className="input-hint">
                One rule per line · Uppercase = variables · lowercase = terminals · | for alternatives · ε for empty
              </span>
              <EpsilonBtn textareaRef={cfgTextareaRef} value={inputText} setValue={setInputText} />
            </div>
            {error && <div className="error-msg">{error}</div>}
            <div className="controls-row">
              <button className="btn-primary" onClick={handleConvert}>Convert to PDA</button>
              <button className="btn-secondary" onClick={handleReset}>Reset</button>
            </div>
          </div>
          {parsedCFG && (
            <div className="glass-card pad-card">
              <div className="card-label">Parsed Grammar</div>
              <CFGDisplay cfg={parsedCFG} />
            </div>
          )}
        </div>
      </section>

      {pda && (
        <>
          {/* ── Section 2: Walkthrough + PDA in one sticky frame ── */}
          <section className="vis-section">
            <div className="vis-section-head">
              <h2 className="vis-section-title">Step-by-Step Construction</h2>
              <p className="vis-section-sub">Flashcard walkthrough and live PDA diagram in one view</p>
            </div>
            <div className="vis-main-frame">
              {/* Flashcard deck */}
              <div className="vmf-deck">
                <CardDeck steps={pda.steps} onStepChange={handleStepChange} />
              </div>

              {/* PDA diagram — full width, no padding constraint */}
              <div className="vmf-right">
                <div className="glass-card vmf-pda-card">
                  <div className="card-label" style={{ padding: '1.8rem 2.2rem 0' }}>PDA State Machine</div>
                  <PDADiagram pda={pda} activeStates={activeStates} activeEdge={activeEdge} />
                  <div className="pda-legend" style={{ padding: '0 2.2rem 1.8rem' }}>
                    <span className="meta-tag">q₀ = start</span>
                    <span className="meta-tag">q₁ = loop</span>
                    <span className="meta-tag">q₂ = accept</span>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* ── Section 3: Transition table with hover stack ── */}
          <section className="vis-section">
            <div className="vis-section-head">
              <h2 className="vis-section-title">Transition Function δ</h2>
              <p className="vis-section-sub">Hover any row to preview its stack effect. Highlighted row = current step.</p>
            </div>
            <div className="vis-table-stack-grid">
              <div className="glass-card pad-card">
                <TransitionsTable
                  transitions={pda.transitions}
                  highlightIndex={highlightTrans}
                  onHover={setHoveredTrans}
                />
              </div>
              <div className="glass-card pad-card vtsg-stack">
                <div className="card-label">
                  {hoveredTrans != null
                    ? `Transition #${hoveredTrans + 1} stack effect`
                    : 'Hover a row to preview'}
                </div>
                <StackViz transition={hoveredTrans != null ? pda.transitions[hoveredTrans] : null} />
              </div>
            </div>
          </section>

          {/* ── Section 4: PDA Input format ── */}
          <section className="vis-section">
            <div className="vis-section-head">
              <h2 className="vis-section-title">PDA as Input</h2>
              <p className="vis-section-sub">The generated PDA expressed in transition input format — use this in the PDA → CFG tab</p>
            </div>
            <div className="glass-card pad-card">
              <PDAInputSection pda={pda} />
            </div>
          </section>

          {/* ── Section 5: Reverse ── */}
          <section className="vis-section">
            <div className="vis-section-head">
              <h2 className="vis-section-title">Reverse Direction</h2>
              <p className="vis-section-sub">Reconstruct the original grammar from the PDA</p>
            </div>
            <button className={`btn-toggle-wide ${showReverse ? 'active' : ''}`}
              onClick={() => { if (!showReverse) setReverseCFG(pdaToCFG(pda)); setShowReverse(p => !p); }}>
              {showReverse ? 'Hide Reconstructed CFG' : 'Show Reconstructed CFG (PDA → CFG)'}
            </button>
            {showReverse && reverseCFG && (
              <div className="glass-card pad-card" style={{ marginTop: '1.5rem' }}>
                <div className="reverse-header">
                  <div className="card-label" style={{ margin: 0 }}>Reconstructed CFG</div>
                  <span className="badge">PDA → CFG</span>
                </div>
                <CFGDisplay cfg={reverseCFG} />
              </div>
            )}
          </section>
        </>
      )}

      {!pda && (
        <div className="vis-empty-state glass-card">
          <div className="ves-title">Enter a grammar to begin</div>
          <p>Type your CFG above and click <strong>Convert to PDA</strong> to start the walkthrough.</p>
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────
// PDA → CFG Panel
// ─────────────────────────────────────────────

function PDAtoCFGPanel() {
  const DEFAULT =
    'q_start,ε,ε,q_loop,S$\n' +
    'q_loop,ε,S,q_loop,aSb\n' +
    'q_loop,ε,S,q_loop,ε\n' +
    'q_loop,a,a,q_loop,ε\n' +
    'q_loop,b,b,q_loop,ε\n' +
    'q_loop,ε,$,q_accept,ε';

  const [transText, setTransText] = useState(DEFAULT);
  const pdaTextareaRef = useRef(null);
  const [cfg, setCFG] = useState(null);
  const [pda, setPDA] = useState(null);
  const [error, setError] = useState(null);
  const [activeStates, setActiveStates] = useState([]);

  const handleConvert = () => {
    setError(null);
    try {
      const lines = transText.split('\n').map(l => l.trim()).filter(Boolean);
      const parsedTransitions = [];
      for (const line of lines) {
        const parts = line.split(',');
        if (parts.length < 5) { setError(`Bad line: "${line}"\nFormat: from,input,stackRead,to,stackWrite`); return; }
        parsedTransitions.push({ from: parts[0].trim(), input: parts[1].trim(), stackRead: parts[2].trim(), to: parts[3].trim(), stackWrite: parts[4].trim(), label: '' });
      }
      const stateSet = new Set(); const acceptStates = new Set();
      for (const t of parsedTransitions) {
        stateSet.add(t.from); stateSet.add(t.to);
        if (t.to.includes('accept')) acceptStates.add(t.to);
      }
      const mockPDA = { states: [...stateSet], transitions: parsedTransitions, startState: parsedTransitions[0]?.from || 'q_start', acceptStates: [...acceptStates], startStackSymbol: '$' };
      setCFG(pdaToCFG(mockPDA)); setPDA(mockPDA);
    } catch { setError('Could not parse transitions. Check the format.'); }
  };

  const handleStepChange = useCallback((idx) => {
    if (!cfg) return;
    setActiveStates(cfg.steps[idx]?.activeStates || []);
  }, [cfg]);

  return (
    <div className="vis-root">
      <section className="vis-section">
        <div className="vis-section-head">
          <h2 className="vis-section-title">PDA Transitions Input</h2>
          <p className="vis-section-sub">Enter the PDA transitions to reconstruct the grammar</p>
        </div>
        <div className="vis-input-grid">
          <div className="glass-card pad-card">
            <div className="card-label">Transitions</div>
            <label className="pda-field-label">One per line: from, input, stackRead, to, stackWrite</label>
            <textarea className="cfg-textarea" ref={pdaTextareaRef} value={transText} onChange={e => setTransText(e.target.value)}
              placeholder="q_start,ε,ε,q_loop,S$" rows={8} spellCheck={false} />
            <div className="input-hint-row">
              <span className="input-hint">Use ε for empty · $ = bottom marker · uppercase = variables</span>
              <EpsilonBtn textareaRef={pdaTextareaRef} value={transText} setValue={setTransText} />
            </div>
            {error && <div className="error-msg" style={{ whiteSpace: 'pre-line' }}>{error}</div>}
            <div className="controls-row">
              <button className="btn-primary" onClick={handleConvert}>Convert to CFG</button>
              <button className="btn-secondary" onClick={() => { setCFG(null); setPDA(null); setError(null); }}>Reset</button>
            </div>
          </div>
          {pda && (
            <div className="glass-card pad-card">
              <div className="card-label">PDA State Machine</div>
              <PDADiagram pda={pda} activeStates={activeStates} />
            </div>
          )}
        </div>
      </section>

      {cfg && (
        <>
          <section className="vis-section">
            <div className="vis-section-head">
              <h2 className="vis-section-title">Step-by-Step Walkthrough</h2>
              <p className="vis-section-sub">Each step decodes one grammar rule from the PDA</p>
            </div>
            <CardDeck steps={cfg.steps} onStepChange={handleStepChange} />
          </section>
          <section className="vis-section">
            <div className="vis-section-head">
              <h2 className="vis-section-title">Recovered Grammar</h2>
              <p className="vis-section-sub">The grammar reconstructed from the PDA transitions</p>
            </div>
            <div className="glass-card pad-card"><CFGDisplay cfg={cfg} /></div>
          </section>
        </>
      )}

      {!cfg && (
        <div className="vis-empty-state glass-card">
          <div className="ves-title">Enter PDA transitions to begin</div>
          <p>Type the transitions above and click <strong>Convert to CFG</strong> to reconstruct the grammar.</p>
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────
// Main Visualizer page
// ─────────────────────────────────────────────

export default function Visualizer({ initialGrammar }) {
  const [mode, setMode] = useState('cfg-pda');
  return (
    <div className="vis-page-root">
      <div className="vis-page-header">
        <div className="vis-page-header-inner">
          <div>
            <h1 className="vis-page-title">Visualizer</h1>
            <p className="vis-page-sub">Step through the conversion algorithm — one card at a time</p>
          </div>
          <div className="mode-tabs">
            <button className={`mode-tab ${mode === 'cfg-pda' ? 'active' : ''}`} onClick={() => setMode('cfg-pda')}>CFG → PDA</button>
            <button className={`mode-tab ${mode === 'pda-cfg' ? 'active' : ''}`} onClick={() => setMode('pda-cfg')}>PDA → CFG</button>
          </div>
        </div>
      </div>
      <div className="vis-page-body">
        {mode === 'cfg-pda' ? <CFGtoPDAPanel initialGrammar={initialGrammar} /> : <PDAtoCFGPanel />}
      </div>
    </div>
  );
}
