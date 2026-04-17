import { useState, useEffect, useRef, useCallback } from 'react';
import { parseCFG } from '../utils/parser.js';
import { cfgToPDA, pdaToCFG, classifyPDA } from '../utils/converter.js';
import { cfgToGNF, gnfToPDA, isGNF } from '../utils/gnf.js';
import { simulate, validateInput, parsePDATransitions } from '../utils/simulator.js';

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

// ─────────────────────────────────────────────
// Symbol / format legend
// ─────────────────────────────────────────────

function SymbolKey({ items }) {
  return (
    <div className="symbol-key">
      {items.map(({ sym, desc }) => (
        <div key={sym} className="sk-row">
          <code className="sk-sym">{sym}</code>
          <span className="sk-desc">{desc}</span>
        </div>
      ))}
    </div>
  );
}

const PDA_FORMAT_KEY = [
  { sym: 'from',       desc: 'state the transition leaves from (e.g. q_start, q_loop)' },
  { sym: 'input',      desc: 'input symbol to read — ε means read nothing' },
  { sym: 'stackRead',  desc: 'symbol to pop from the top of the stack — ε means don\'t pop' },
  { sym: 'to',         desc: 'state to move into' },
  { sym: 'stackWrite', desc: 'symbol(s) to push onto the stack — ε means push nothing' },
  { sym: 'ε',          desc: 'epsilon — represents "nothing" (no input read / no stack change)' },
  { sym: '$',          desc: 'bottom-of-stack marker — signals the stack is empty when it surfaces' },
  { sym: 'q_start',    desc: 'conventional name for the start state (q₀)' },
  { sym: 'q_loop',     desc: 'conventional name for the main working state (q₁)' },
  { sym: 'q_accept',   desc: 'conventional name for the accept state (q₂) — any name containing "accept" works' },
];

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

// ─────────────────────────────────────────────
// PDA State Diagram — clean SVG, hover for overlay panel
// ─────────────────────────────────────────────

function PDADiagram({ pda, activeStates = [], activeEdge = null }) {
  const [tooltip, setTooltip] = useState(null); // { title, transitions }

  const R = 44;
  const W = 780, H = 240;
  const stateY = H / 2;

  const stateOrder = [
    pda.startState,
    ...pda.states.filter(s => s !== pda.startState && !pda.acceptStates.includes(s)),
    ...pda.acceptStates,
  ];
  const uniqueStates = [...new Set(stateOrder)];
  const spacing = Math.min(280, (W - 160) / Math.max(uniqueStates.length - 1, 1));

  const POS_X = { q_start: 130, q_loop: 130 + spacing, q_accept: 130 + spacing * 2, q0: 130 + spacing };
  const positions = {};
  uniqueStates.forEach((s, i) => {
    positions[s] = { x: POS_X[s] ?? (130 + i * spacing), y: stateY };
  });

  const stateNames = { q_start: 'q₀', q_loop: 'q₁', q_accept: 'q₂', q0: 'q₀' };
  const stateDesc  = { q_start: 'Start', q_loop: 'Loop', q_accept: 'Accept', q0: 'Work' };

  const edgeMap = {};
  for (const t of pda.transitions) {
    const key = t.from === t.to ? `${t.from}__loop` : `${t.from}→${t.to}`;
    if (!edgeMap[key]) edgeMap[key] = { from: t.from, to: t.to, transitions: [], isLoop: t.from === t.to };
    edgeMap[key].transitions.push(t);
  }

  const MID = 'pda-m'; const ACT = 'pda-a';
  const show = (title, transitions) => setTooltip({ title, transitions });
  const hide = () => setTooltip(null);

  return (
    <div className="pda-svg-wrap">
      <svg viewBox={`0 0 ${W} ${H}`} className="pda-svg" aria-label="PDA state diagram"
        onMouseLeave={hide}>
        <defs>
          <marker id={MID} markerWidth="9" markerHeight="9" refX="8" refY="3" orient="auto">
            <path d="M0,0 L0,6 L9,3 z" fill="#e8a0c0" />
          </marker>
          <marker id={ACT} markerWidth="9" markerHeight="9" refX="8" refY="3" orient="auto">
            <path d="M0,0 L0,6 L9,3 z" fill="var(--pink-500)" />
          </marker>
        </defs>

        {/* ── Edges ── */}
        {Object.values(edgeMap).map((edge) => {
          const from = positions[edge.from];
          const to   = positions[edge.to];
          if (!from || !to) return null;

          const edgeKey  = edge.isLoop ? `${edge.from}__loop` : `${edge.from}→${edge.to}`;
          const isActive = activeEdge === `${edge.from}→${edge.to}`;
          const stroke   = isActive ? 'var(--pink-500)' : '#e0a0be';
          const sw       = isActive ? 2.8 : 2;
          const marker   = `url(#${isActive ? ACT : MID})`;
          const count    = edge.transitions.length;
          const title    = edge.isLoop
            ? `Self-loop on ${stateNames[edge.from] || edge.from}`
            : `${stateNames[edge.from] || edge.from} → ${stateNames[edge.to] || edge.to}`;

          if (edge.isLoop) {
            const cx = from.x, cy = from.y - R;
            const loopPath = `M ${cx - 40} ${cy} C ${cx - 75} ${cy - 90}, ${cx + 75} ${cy - 90}, ${cx + 40} ${cy}`;
            const badgeX = cx, badgeY = cy - 68;
            return (
              <g key={edgeKey} style={{ cursor: 'default' }}
                onMouseEnter={() => show(title, edge.transitions)}
                onMouseLeave={hide}>
                <path d={loopPath} fill="none" stroke={stroke} strokeWidth={sw} markerEnd={marker} />
                <path d={loopPath} fill="none" stroke="transparent" strokeWidth="16" />
                <rect x={badgeX - 24} y={badgeY - 12} width={48} height={22} rx="11"
                  fill={isActive ? 'var(--pink-400)' : 'rgba(255,220,235,0.95)'}
                  stroke={isActive ? 'var(--pink-500)' : '#e8a0c0'} strokeWidth="1.2" />
                <text x={badgeX} y={badgeY + 1} textAnchor="middle"
                  className="pda-svg-badge-text" fill={isActive ? '#fff' : 'var(--pink-600)'}>
                  {count} rule{count !== 1 ? 's' : ''}
                </text>
              </g>
            );
          }

          const dx = to.x - from.x, dy = to.y - from.y;
          const dist = Math.sqrt(dx * dx + dy * dy);
          const ux = dx / dist, uy = dy / dist;
          const x1 = from.x + ux * R, y1 = from.y + uy * R;
          const x2 = to.x - ux * (R + 5), y2 = to.y - uy * (R + 5);
          const mx = (x1 + x2) / 2, my = (y1 + y2) / 2 - 22;
          const pathD = `M ${x1} ${y1} Q ${mx} ${my} ${x2} ${y2}`;
          const badgeX = mx, badgeY = my - 2;

          return (
            <g key={edgeKey} style={{ cursor: 'default' }}
              onMouseEnter={() => show(title, edge.transitions)}
              onMouseLeave={hide}>
              <path d={pathD} fill="none" stroke={stroke} strokeWidth={sw} markerEnd={marker} />
              <path d={pathD} fill="none" stroke="transparent" strokeWidth="16" />
              <rect x={badgeX - 24} y={badgeY - 12} width={48} height={22} rx="11"
                fill={isActive ? 'var(--pink-400)' : 'rgba(255,220,235,0.95)'}
                stroke={isActive ? 'var(--pink-500)' : '#e8a0c0'} strokeWidth="1.2" />
              <text x={badgeX} y={badgeY + 1} textAnchor="middle"
                className="pda-svg-badge-text" fill={isActive ? '#fff' : 'var(--pink-600)'}>
                {count} rule{count !== 1 ? 's' : ''}
              </text>
            </g>
          );
        })}

        {/* ── Start arrow ── */}
        {(() => {
          const sp = positions[pda.startState];
          if (!sp) return null;
          return (
            <g>
              <line x1={sp.x - R - 34} y1={sp.y} x2={sp.x - R - 3} y2={sp.y}
                stroke="#e0a0be" strokeWidth="2" markerEnd={`url(#${MID})`} />
              <text x={sp.x - R - 38} y={sp.y - 9} textAnchor="middle"
                className="pda-svg-start-label">start</text>
            </g>
          );
        })()}

        {/* ── Nodes ── */}
        {uniqueStates.map(state => {
          const pos = positions[state];
          if (!pos) return null;
          const isStart  = state === pda.startState;
          const isAccept = pda.acceptStates.includes(state);
          const isActive = activeStates.includes(state);
          const label = stateNames[state] || state;
          const desc  = stateDesc[state]  || state;
          const nodeTrans = pda.transitions.filter(t => t.from === state || t.to === state);

          return (
            <g key={state}
              className={`pda-svg-node${isActive ? ' pda-svg-node-active' : ''}`}
              style={{ cursor: 'default' }}
              onMouseEnter={() => show(`${label} — ${desc}`, nodeTrans)}
              onMouseLeave={hide}>
              {isAccept && (
                <circle cx={pos.x} cy={pos.y} r={R + 9} fill="none"
                  stroke={isActive ? 'var(--pink-500)' : 'var(--pink-300)'}
                  strokeWidth={isActive ? 2.5 : 1.8} />
              )}
              <circle cx={pos.x} cy={pos.y} r={R}
                className={`pda-svg-circle${isActive ? ' active' : isStart ? ' start' : isAccept ? ' accept' : ''}`} />
              <text x={pos.x} y={pos.y - 5} textAnchor="middle" className="pda-svg-state-name">{label}</text>
              <text x={pos.x} y={pos.y + 15} textAnchor="middle" className="pda-svg-state-desc">{desc}</text>
            </g>
          );
        })}
      </svg>

      {/* Overlay panel — centred over the SVG, no coordinate math */}
      {tooltip && (
        <div className="pda-overlay" onMouseEnter={() => setTooltip(tooltip)} onMouseLeave={hide}>
          <div className="pda-overlay-title">{tooltip.title}</div>
          <div className="pda-overlay-head">
            <span>Input</span><span>Pop</span><span>Push</span>
          </div>
          {tooltip.transitions.map((t, i) => (
            <div key={i} className="pda-overlay-row">
              <span className="pda-overlay-sym">{t.input}</span>
              <span className="pda-overlay-sym">{t.stackRead}</span>
              <span className="pda-overlay-sym">{t.stackWrite}</span>
            </div>
          ))}
        </div>
      )}

      <p className="pda-svg-hint">Hover any state or edge to see its transitions</p>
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

  // FIX 1: Removed scrollIntoView — it was causing the page to jump to the
  // transition table whenever the walkthrough advanced a step.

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
                // FIX 2: Only apply highlight class when highlightIndex is a
                // number AND matches this row. Guards against 0 being treated
                // as falsy, and against stale -1 / undefined values.
                className={typeof highlightIndex === 'number' && highlightIndex !== -1 && highlightIndex === i ? 'tr-highlighted' : ''}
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
      <p className="table-hover-hint">↑ Hover any row to preview its stack effect</p>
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
      <details className="sk-details">
        <summary>Format &amp; symbol guide</summary>
        <SymbolKey items={PDA_FORMAT_KEY} />
      </details>
    </div>
  );
}


function CFGtoPDAPanel({ initialGrammar }) {
  const [inputText, setInputText] = useState(initialGrammar || 'S -> aSb | ε');
  const cfgTextareaRef = useRef(null);
  const [parsedCFG, setParsedCFG] = useState(null);
  const [pda, setPDA] = useState(null);
  const [error, setError] = useState(null);
  const [activeStates, setActiveStates] = useState([]);
  const [activeEdge, setActiveEdge] = useState(null);

  const [highlightTrans, setHighlightTrans] = useState(-1);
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
    setActiveStates([]); setActiveEdge(null); setHighlightTrans(-1);
    if (showReverse) setReverseCFG(pdaToCFG(p));
  };

  const handleReset = () => {
    setInputText('S -> aSb | ε');
    setParsedCFG(null); setPDA(null); setError(null);
    setActiveStates([]); setActiveEdge(null); setHighlightTrans(-1);
    setShowReverse(false); setReverseCFG(null);
  };

  const handleStepChange = useCallback((idx) => {
    if (!pda) return;
    const step = pda.steps[idx];
    if (!step) return;
    setActiveStates(step.activeStates || []);
    // Use -1 when there is no transitionIndex so no row lights up
    setHighlightTrans(typeof step.transitionIndex === 'number' ? step.transitionIndex : -1);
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
                    {(() => { const { isDPDA } = classifyPDA(pda); return (
                      <span className={`meta-tag pda-type-badge ${isDPDA ? 'pda-dpda' : 'pda-npda'}`}>
                        {isDPDA ? 'Deterministic (DPDA)' : 'Non-deterministic (NPDA)'}
                      </span>
                    ); })()}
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
            <details className="sk-details">
              <summary>Format &amp; symbol guide</summary>
              <SymbolKey items={PDA_FORMAT_KEY} />
            </details>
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
              <div className="pda-legend" style={{ marginTop: '1rem' }}>
                {(() => { const { isDPDA } = classifyPDA(pda); return (
                  <span className={`meta-tag pda-type-badge ${isDPDA ? 'pda-dpda' : 'pda-npda'}`}>
                    {isDPDA ? 'Deterministic (DPDA)' : 'Non-deterministic (NPDA)'}
                  </span>
                ); })()}
              </div>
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
            <button className={`mode-tab ${mode === 'gnf' ? 'active' : ''}`} onClick={() => setMode('gnf')}>GNF Mode</button>
            <button className={`mode-tab ${mode === 'simulate' ? 'active' : ''}`} onClick={() => setMode('simulate')}>Simulate</button>
          </div>
        </div>
      </div>
      <div className="vis-page-body">
        {mode === 'cfg-pda'  && <CFGtoPDAPanel initialGrammar={initialGrammar} />}
        {mode === 'pda-cfg'  && <PDAtoCFGPanel />}
        {mode === 'gnf'      && <GNFPanel initialGrammar={initialGrammar} />}
        {mode === 'simulate' && <SimulatePanel initialGrammar={initialGrammar} />}
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────
// GNF Panel
// ─────────────────────────────────────────────

function GNFPanel({ initialGrammar }) {
  const [inputText, setInputText] = useState(initialGrammar || 'S -> aSb | ε');
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const textareaRef = useRef(null);

  const handleConvert = () => {
    setError(null); setResult(null);
    const cfg = parseCFG(inputText);
    if (cfg.error) { setError(cfg.error); return; }

    try {
      // Always run the full conversion pipeline.
      // isGNF is only used to show an informational badge — never to skip conversion.
      const alreadyGNF = isGNF(cfg);
      const gnfCFG = cfgToGNF(cfg);
      const pda = gnfToPDA(gnfCFG);
      setResult({ cfg, gnfCFG, pda, alreadyGNF });
    } catch (e) {
      setError('GNF conversion failed: ' + e.message);
    }
  };

  return (
    <div className="vis-root">
      <section className="vis-section">
        <div className="vis-section-head">
          <h2 className="vis-section-title">GNF Mode</h2>
          <p className="vis-section-sub">Convert any CFG to Greibach Normal Form, then build the GNF-based PDA</p>
        </div>
        <div className="vis-input-grid">
          <div className="glass-card pad-card">
            <div className="card-label">Input Grammar</div>
            <textarea className="cfg-textarea" ref={textareaRef} value={inputText}
              onChange={e => setInputText(e.target.value)}
              placeholder={'S -> aSb | ε'} spellCheck={false} />
            <div className="input-hint-row">
              <span className="input-hint">Any CFG — GNF or non-GNF. The tool will convert automatically.</span>
              <EpsilonBtn textareaRef={textareaRef} value={inputText} setValue={setInputText} />
            </div>
            {error && <div className="error-msg" style={{ whiteSpace: 'pre-line' }}>{error}</div>}
            <div className="controls-row">
              <button className="btn-primary" onClick={handleConvert}>Convert to GNF + PDA</button>
              <button className="btn-secondary" onClick={() => { setResult(null); setError(null); }}>Reset</button>
            </div>
            <div className="gnf-info-note">
              Helper variables may be introduced during conversion, and some transformations are simplified for clarity. The generated PDA follows GNF rules (one input symbol per transition) and may be non-deterministic depending on the grammar.
            </div>
          </div>
          {result && (
            <div className="glass-card pad-card">
              <div className="card-label">Original Grammar</div>
              <CFGDisplay cfg={result.cfg} />
              {result.alreadyGNF && (
                <div className="gnf-badge-row">
                  <span className="badge">Already in GNF</span>
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      {result && (
        <>
          {/* GNF conversion steps */}
          {!result.alreadyGNF && (
            <section className="vis-section">
              <div className="vis-section-head">
                <h2 className="vis-section-title">GNF Conversion Steps</h2>
                <p className="vis-section-sub">Each step transforms the grammar closer to GNF</p>
              </div>
              <div className="gnf-steps-list">
                {result.gnfCFG.steps.map((s, i) => (
                  <div key={i} className="gnf-step-item glass-card pad-card">
                    <div className="gnf-step-num">{i + 1}</div>
                    <div className="gnf-step-body">
                      <div className="gnf-step-title">{s.title}</div>
                      <div className="gnf-step-desc">{s.desc}</div>
                      {s.productions && (
                        <div className="gnf-step-prods">
                          {Object.entries(s.productions).map(([lhs, alts]) => (
                            <div key={lhs} className="production-row">
                              <span className="production-lhs">{lhs}</span>
                              <span className="production-arrow">→</span>
                              <span className="production-rhs">{alts.map(a => a.join('')).join(' | ')}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* GNF grammar */}
          <section className="vis-section">
            <div className="vis-section-head">
              <h2 className="vis-section-title">GNF Grammar</h2>
              <p className="vis-section-sub">Every production now starts with a terminal</p>
            </div>
            <div className="glass-card pad-card">
              <CFGDisplay cfg={result.gnfCFG} />
              {result.gnfCFG.terminalProxy && Object.keys(result.gnfCFG.terminalProxy).length > 0 && (
                <div className="gnf-proxy-note">
                  <span className="gnf-proxy-label">Helper variables introduced:</span>
                  {Object.entries(result.gnfCFG.terminalProxy).map(([term, proxy]) => (
                    <span key={proxy} className="gnf-proxy-item">
                      <code>{proxy}</code> → <code>{term}</code>
                    </span>
                  ))}
                  <span className="gnf-proxy-desc">
                    Terminals in non-first positions are replaced by proxy variables so every production strictly follows A → a V*.
                  </span>
                </div>
              )}
            </div>
          </section>

          {/* GNF PDA */}
          <section className="vis-section">
            <div className="vis-section-head">
              <h2 className="vis-section-title">GNF PDA</h2>
              <p className="vis-section-sub">2-state PDA built from the GNF grammar — each transition reads exactly one terminal</p>
            </div>
            <div className="glass-card pad-card">
              <PDADiagram pda={result.pda} activeStates={[]} />
              <div className="pda-legend" style={{ marginTop: '1rem' }}>
                <span className="meta-tag">q₀ = start/work state</span>
                <span className="meta-tag">q₁ = accept</span>
                <span className="meta-tag">{result.pda.transitions.length} transitions</span>
                {(() => { const { isDPDA } = classifyPDA(result.pda); return (
                  <span className={`meta-tag pda-type-badge ${isDPDA ? 'pda-dpda' : 'pda-npda'}`}>
                    {isDPDA ? 'Deterministic (DPDA)' : 'Non-deterministic (NPDA)'}
                  </span>
                ); })()}
              </div>
            </div>
          </section>

          {/* GNF transition table */}
          <section className="vis-section">
            <div className="vis-section-head">
              <h2 className="vis-section-title">GNF Transition Table</h2>
              <p className="vis-section-sub">Each row reads one terminal and replaces one variable</p>
            </div>
            <div className="glass-card pad-card">
              <TransitionsTable transitions={result.pda.transitions} highlightIndex={null} onHover={() => {}} />
            </div>
          </section>

          {/* GNF PDA as input */}
          <section className="vis-section">
            <div className="vis-section-head">
              <h2 className="vis-section-title">PDA as Input</h2>
              <p className="vis-section-sub">The GNF PDA expressed in transition input format — use this in the PDA → CFG tab</p>
            </div>
            <div className="glass-card pad-card">
              <PDAInputSection pda={result.pda} />
            </div>
          </section>

          {/* Walkthrough */}
          <section className="vis-section">
            <div className="vis-section-head">
              <h2 className="vis-section-title">Construction Walkthrough</h2>
              <p className="vis-section-sub">Step through how the GNF PDA was built</p>
            </div>
            <CardDeck steps={result.pda.steps} onStepChange={() => {}} />
          </section>
        </>
      )}

      {!result && (
        <div className="vis-empty-state glass-card">
          <div className="ves-title">Enter a grammar to begin</div>
          <p>Any CFG works — GNF or non-GNF. The tool will convert it automatically.</p>
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────
// Simulation Panel
// ─────────────────────────────────────────────

function LiveStack({ stack }) {
  if (!stack || stack.length === 0) {
    return <div className="sim-stack-empty">Stack is empty</div>;
  }
  return (
    <div className="sim-stack">
      {stack.map((sym, i) => (
        <div key={i} className={`sim-stack-cell ${i === 0 ? 'sim-stack-top' : ''} ${sym === '$' ? 'sim-stack-bot' : /[A-Z]/.test(sym) ? 'sim-stack-var' : 'sim-stack-term'}`}>
          <span className="sim-stack-sym">{sym}</span>
          {i === 0 && <span className="sim-stack-top-label">top</span>}
        </div>
      ))}
      <div className="sim-stack-base" />
    </div>
  );
}

function InputTape({ chars, consumed }) {
  return (
    <div className="sim-tape">
      {chars.length === 0 ? (
        <div className="sim-tape-empty">ε (empty)</div>
      ) : (
        chars.map((c, i) => (
          <div key={i} className={`sim-tape-cell ${i < consumed ? 'sim-tape-consumed' : i === consumed ? 'sim-tape-head' : ''}`}>
            {c}
          </div>
        ))
      )}
    </div>
  );
}

function SimulatePanel({ initialGrammar }) {
  // mode: 'cfg' | 'gnf' | 'pda'
  const [mode, setMode] = useState('cfg');

  // CFG / GNF inputs
  const [grammarText, setGrammarText] = useState(initialGrammar || 'S -> aSb | ε');
  const grammarRef = useRef(null);

  // Raw PDA input
  const DEFAULT_PDA =
    'q_start,ε,ε,q_loop,S$\n' +
    'q_loop,ε,S,q_loop,aSb\n' +
    'q_loop,ε,S,q_loop,ε\n' +
    'q_loop,a,a,q_loop,ε\n' +
    'q_loop,b,b,q_loop,ε\n' +
    'q_loop,ε,$,q_accept,ε';
  const [pdaText, setPdaText] = useState(DEFAULT_PDA);
  const pdaRef = useRef(null);

  // Shared
  const [inputStr, setInputStr] = useState('aabb');
  const inputRef = useRef(null);
  const [pda, setPDA] = useState(null);
  const [pdaLabel, setPdaLabel] = useState('');
  const [simResult, setSimResult] = useState(null);
  const [currentStep, setCurrentStep] = useState(0);
  const [buildError, setBuildError] = useState(null);
  const [inputError, setInputError] = useState(null);

  const resetSim = () => { setSimResult(null); setCurrentStep(0); setInputError(null); };

  // ── Build PDA ──
  const handleBuild = () => {
    setBuildError(null); resetSim();

    if (mode === 'cfg') {
      const parsed = parseCFG(grammarText);
      if (parsed.error) { setBuildError(parsed.error); return; }
      setPDA(cfgToPDA(parsed));
      setPdaLabel('Standard 3-state PDA (NPDA)');
    } else if (mode === 'gnf') {
      const parsed = parseCFG(grammarText);
      if (parsed.error) { setBuildError(parsed.error); return; }
      try {
        const gnf = cfgToGNF(parsed);
        setPDA(gnfToPDA(gnf));
        setPdaLabel('GNF 2-state PDA');
      } catch (e) { setBuildError('GNF conversion failed: ' + e.message); }
    } else {
      const result = parsePDATransitions(pdaText);
      if (result.error) { setBuildError(result.error); return; }
      setPDA(result.pda);
      setPdaLabel('Custom PDA');
    }
  };

  // ── Simulate ──
  const handleSimulate = () => {
    if (!pda) { setBuildError('Build the PDA first.'); return; }
    resetSim();

    const str = inputStr === 'ε' ? '' : inputStr;
    const val = validateInput(str, pda);
    if (!val.valid) { setInputError(val.error); return; }

    setSimResult(simulate(pda, str));
    setCurrentStep(0);
  };

  const step = simResult?.steps?.[currentStep];
  const totalSteps = simResult?.steps?.length || 0;
  const inputChars = (inputStr === 'ε' ? '' : inputStr).split('');
  const consumed = step ? inputChars.length - step.remaining.length : 0;

  return (
    <div className="vis-root">
      <section className="vis-section">
        <div className="vis-section-head">
          <h2 className="vis-section-title">Simulation Mode</h2>
          <p className="vis-section-sub">Simulate a PDA on an input string — step by step</p>
        </div>

        {/* Mode selector */}
        <div className="sim-mode-tabs">
          {[['cfg','CFG → PDA (standard)'],['gnf','CFG → GNF PDA'],['pda','Raw PDA input']].map(([m, label]) => (
            <button key={m} className={`sim-mode-tab ${mode === m ? 'active' : ''}`}
              onClick={() => { setMode(m); setPDA(null); resetSim(); setBuildError(null); }}>
              {label}
            </button>
          ))}
        </div>

        <div className="sim-setup-grid">
          {/* Left: grammar or PDA input */}
          <div className="glass-card pad-card">
            {mode === 'pda' ? (
              <>
                <div className="card-label">PDA Transitions</div>
                <label className="pda-field-label">One per line: from, input, stackRead, to, stackWrite</label>
                <textarea className="cfg-textarea" ref={pdaRef} value={pdaText}
                  onChange={e => setPdaText(e.target.value)} rows={8} spellCheck={false} />
                <div className="input-hint-row">
                  <span className="input-hint">Use ε for empty · $ = bottom marker</span>
                  <EpsilonBtn textareaRef={pdaRef} value={pdaText} setValue={setPdaText} />
                </div>
                <details className="sk-details">
                  <summary>Format &amp; symbol guide</summary>
                  <SymbolKey items={PDA_FORMAT_KEY} />
                </details>
              </>
            ) : (
              <>
                <div className="card-label">Grammar {mode === 'gnf' ? '(will be converted to GNF)' : ''}</div>
                <textarea className="cfg-textarea" ref={grammarRef} value={grammarText}
                  onChange={e => setGrammarText(e.target.value)}
                  placeholder={'S -> aSb | ε'} spellCheck={false} />
                <div className="input-hint-row">
                  <span className="input-hint">One rule per line · | for alternatives · ε for empty</span>
                  <EpsilonBtn textareaRef={grammarRef} value={grammarText} setValue={setGrammarText} />
                </div>
              </>
            )}
            {buildError && <div className="error-msg" style={{ whiteSpace: 'pre-line' }}>{buildError}</div>}
            <div className="controls-row">
              <button className="btn-primary" onClick={handleBuild}>Build PDA</button>
              <button className="btn-secondary" onClick={() => { setPDA(null); resetSim(); setBuildError(null); }}>Reset</button>
            </div>
          </div>

          {/* Right: input string + PDA info */}
          <div className="glass-card pad-card">
            <div className="card-label">Input String</div>
            <div className="sim-input-row">
              <input ref={inputRef} className="sim-input-field" value={inputStr}
                onChange={e => setInputStr(e.target.value)} placeholder="e.g. aabb" spellCheck={false} />
              <EpsilonBtn textareaRef={inputRef} value={inputStr} setValue={setInputStr} />
            </div>
            {inputError && <div className="error-msg" style={{ whiteSpace: 'pre-line' }}>{inputError}</div>}
            {pda && (
              <div className="sim-pda-info">
                <span className="meta-tag">{pdaLabel}</span>
                <span className="meta-tag">{pda.transitions.length} transitions</span>
                <span className="meta-tag">Terminals: {pda.inputAlphabet.join(', ') || 'none'}</span>
                {(() => { const { isDPDA } = classifyPDA(pda); return (
                  <span className={`meta-tag pda-type-badge ${isDPDA ? 'pda-dpda' : 'pda-npda'}`}>
                    {isDPDA ? 'DPDA' : 'NPDA'}
                  </span>
                ); })()}
              </div>
            )}
            <div className="controls-row">
              <button className="btn-primary" onClick={handleSimulate} disabled={!pda}>Simulate</button>
              <button className="btn-secondary" onClick={resetSim}>Clear</button>
            </div>
          </div>
        </div>
      </section>

      {/* PDA diagram (shown once built) */}
      {pda && (
        <section className="vis-section">
          <div className="vis-section-head">
            <h2 className="vis-section-title">PDA State Machine</h2>
          </div>
          <div className="glass-card pad-card">
            <PDADiagram pda={pda} activeStates={step ? [step.state] : []} />
          </div>
        </section>
      )}

      {/* Result */}
      {simResult && (
        <>
          <section className="vis-section">
            <div className={`sim-verdict ${simResult.accepted ? 'sim-accept' : 'sim-reject'}`}>
              <div className="sim-verdict-icon">{simResult.accepted ? '✓' : '✗'}</div>
              <div className="sim-verdict-text">
                <div className="sim-verdict-title">{simResult.accepted ? 'Accepted' : 'Rejected'}</div>
                <div className="sim-verdict-sub">
                  {simResult.accepted
                    ? `"${inputStr === 'ε' ? 'ε' : inputStr}" is in the language.`
                    : `"${inputStr === 'ε' ? 'ε' : inputStr}" is NOT in the language.${simResult.error ? ' ' + simResult.error : ''}`}
                </div>
              </div>
            </div>
          </section>

          {simResult.accepted && totalSteps > 0 && (
            <section className="vis-section">
              <div className="vis-section-head">
                <h2 className="vis-section-title">Step-by-Step Execution</h2>
                <p className="vis-section-sub">Navigate through each PDA configuration</p>
              </div>

              <div className="sim-nav glass-card pad-card">
                <button className="deck-nav-btn" onClick={() => setCurrentStep(s => Math.max(0, s - 1))} disabled={currentStep === 0}>← Previous</button>
                <div className="sim-nav-center">
                  <span className="sim-step-counter">Step {currentStep + 1} of {totalSteps}</span>
                  <div className="sim-progress">
                    <div className="sim-progress-fill" style={{ width: `${((currentStep + 1) / totalSteps) * 100}%` }} />
                  </div>
                </div>
                <button className="deck-nav-btn" onClick={() => setCurrentStep(s => Math.min(totalSteps - 1, s + 1))} disabled={currentStep >= totalSteps - 1}>Next →</button>
              </div>

              {step && (
                <div className="sim-step-grid">
                  <div className="glass-card pad-card sim-tape-card">
                    <div className="card-label">Input Tape</div>
                    <InputTape chars={inputChars} consumed={consumed} />
                    <div className="sim-tape-legend">
                      <span className="sim-leg sim-leg-consumed">consumed</span>
                      <span className="sim-leg sim-leg-head">reading</span>
                      <span className="sim-leg sim-leg-pending">pending</span>
                    </div>
                  </div>
                  <div className="glass-card pad-card sim-stack-card">
                    <div className="card-label">Stack</div>
                    <LiveStack stack={step.stack} />
                  </div>
                  <div className="glass-card pad-card sim-desc-card">
                    <div className="card-label">State: {step.state}</div>
                    <div className="sim-step-desc">{step.description}</div>
                    {step.transitionLabel && (
                      <div className="sim-transition-label">
                        <span className="sim-trans-badge">Transition</span>
                        <code className="sim-trans-code">{step.transitionLabel}</code>
                      </div>
                    )}
                    {step.type === 'accept' && (
                      <div className="sim-accept-note">Input fully consumed — string accepted.</div>
                    )}
                  </div>
                </div>
              )}

              <div className="glass-card pad-card" style={{ marginTop: '1.5rem' }}>
                <div className="card-label">Full Execution Trace</div>
                <div className="sim-trace">
                  <div className="sim-trace-header">
                    <span>#</span><span>State</span><span>Stack</span><span>Remaining</span><span>Action</span>
                  </div>
                  {simResult.steps.map((s, i) => {
                    const stackStr = s.stack.length ? `[${s.stack.join(', ')}]` : '[]';
                    const remStr   = s.remaining.length ? `"${s.remaining.join('')}"` : 'ε';
                    return (
                      <div key={i} className={`sim-trace-row ${i === currentStep ? 'sim-trace-active' : ''}`}
                        onClick={() => setCurrentStep(i)}>
                        <span className="sim-trace-num">{i}</span>
                        <span className="sim-trace-state" title={s.state}>{s.state}</span>
                        <span className="sim-trace-stack" title={stackStr}>{stackStr}</span>
                        <span className="sim-trace-rem"   title={remStr}>{remStr}</span>
                        <span className="sim-trace-desc"  title={s.description}>{s.description}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </section>
          )}
        </>
      )}

      {!pda && (
        <div className="vis-empty-state glass-card">
          <div className="ves-title">Build a PDA to begin</div>
          <p>Choose a mode above, enter your grammar or PDA, click <strong>Build PDA</strong>, then <strong>Simulate</strong>.</p>
        </div>
      )}
    </div>
  );
}
