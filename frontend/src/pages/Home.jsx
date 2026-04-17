import { useState } from 'react';

const EXAMPLES = [
  { name: "Balanced Parentheses", lang: 'aⁿbⁿ, n ≥ 0', grammar: 'S -> aSb | ε' },
  { name: 'Even Palindromes',     lang: 'Even-length palindromes over {a,b}', grammar: 'S -> aSa | bSb | ε' },
  { name: 'Arithmetic Expressions', lang: 'Expressions with + and *', grammar: 'E -> E+T | T\nT -> T*F | F\nF -> a' },
  { name: 'Simple Concatenation', lang: 'aⁿbᵐ, n,m ≥ 1', grammar: 'S -> AB\nA -> aA | a\nB -> bB | b' },
];

// ── Theory content for each concept card ──

const CFG_THEORY = (
  <div className="theory-body">
    <p className="theory-intro">
      A Context-Free Grammar is a set of rules used to generate strings in a language.
    </p>

    <div className="theory-block">
      <div className="theory-block-title">Structure</div>
      <p>A CFG is written as G = (V, &Sigma;, R, S) where:</p>
      <table className="theory-table">
        <tbody>
          <tr><td className="theory-sym">V</td><td>Variables — symbols that can be replaced (e.g. S, A, B)</td></tr>
          <tr><td className="theory-sym">&Sigma;</td><td>Terminals — the actual output symbols (e.g. a, b)</td></tr>
          <tr><td className="theory-sym">R</td><td>Rules (productions) — how variables expand</td></tr>
          <tr><td className="theory-sym">S</td><td>Start symbol — where every derivation begins</td></tr>
        </tbody>
      </table>
    </div>

    <div className="theory-block">
      <div className="theory-block-title">Example</div>
      <div className="theory-code">S → aSb | ε</div>
      <p>This rule says: S can expand to <em>aSb</em> (wrap more letters around S) or to <em>ε</em> (the empty string, stopping the recursion).</p>
    </div>

    <div className="theory-block">
      <div className="theory-block-title">Derivation trace</div>
      <div className="theory-derivation">
        <span>S</span>
        <span className="theory-arrow">→</span>
        <span>aSb</span>
        <span className="theory-arrow">→</span>
        <span>aaSbb</span>
        <span className="theory-arrow">→</span>
        <span>aabb</span>
      </div>
      <p>Each step replaces a variable using one of the rules until only terminals remain.</p>
    </div>

    <div className="theory-key">
      A CFG answers: "How can I build strings?"
    </div>
  </div>
);

const PDA_THEORY = (
  <div className="theory-body">
    <p className="theory-intro">
      A Pushdown Automaton is a machine that checks whether a string belongs to a language.
    </p>

    <div className="theory-block">
      <div className="theory-block-title">Structure</div>
      <p>A PDA is written as (Q, &Sigma;, &Gamma;, &delta;, q&#8320;, Z&#8320;, F) where:</p>
      <table className="theory-table">
        <tbody>
          <tr><td className="theory-sym">Q</td><td>States — positions the machine can be in</td></tr>
          <tr><td className="theory-sym">&Sigma;</td><td>Input symbols — the alphabet being read</td></tr>
          <tr><td className="theory-sym">&Gamma;</td><td>Stack symbols — what can be pushed/popped</td></tr>
          <tr><td className="theory-sym">&delta;</td><td>Transitions — rules for moving between states</td></tr>
          <tr><td className="theory-sym">q&#8320;</td><td>Start state</td></tr>
          <tr><td className="theory-sym">Z&#8320;</td><td>Initial stack symbol (bottom marker)</td></tr>
          <tr><td className="theory-sym">F</td><td>Accept states</td></tr>
        </tbody>
      </table>
    </div>

    <div className="theory-block">
      <div className="theory-block-title">The stack is the key feature</div>
      <p>
        A regular finite automaton has no memory. A PDA adds a stack, which lets it
        remember an unbounded amount of information — enough to handle nested structures
        like balanced parentheses.
      </p>
      <div className="theory-code">aabb — needs to remember how many a's were seen</div>
    </div>

    <div className="theory-block">
      <div className="theory-block-title">Why finite automata are not enough</div>
      <p>
        The language aⁿbⁿ (equal numbers of a's and b's) cannot be recognised by a
        finite automaton. A PDA can, because it pushes each 'a' onto the stack and
        pops one for each 'b'.
      </p>
    </div>

    <div className="theory-key">
      A PDA answers: "Does this string follow the rules?"
    </div>
  </div>
);

const EQUIV_THEORY = (
  <div className="theory-body">
    <p className="theory-intro">
      CFGs and PDAs are two different formalisms that describe exactly the same class of languages — the context-free languages.
    </p>

    <div className="theory-block">
      <div className="theory-block-title">Comparison</div>
      <table className="theory-table">
        <thead>
          <tr><th>CFG</th><th>PDA</th></tr>
        </thead>
        <tbody>
          <tr><td>Generates strings</td><td>Verifies strings</td></tr>
          <tr><td>Uses production rules</td><td>Uses a stack</td></tr>
          <tr><td>Declarative (what)</td><td>Operational (how)</td></tr>
          <tr><td>S → aSb</td><td>(q, a, a) → (q, ε)</td></tr>
        </tbody>
      </table>
    </div>

    <div className="theory-block">
      <div className="theory-block-title">The standard construction</div>
      <p>
        Every CFG converts to a PDA with exactly 3 states using this construction:
      </p>
      <ol className="theory-list">
        <li>Push the start symbol onto the stack.</li>
        <li>For each production A → α, add a transition that replaces A with α on the stack.</li>
        <li>For each terminal a, add a transition that reads a from input and pops a from the stack.</li>
        <li>When the stack is empty, accept.</li>
      </ol>
    </div>

    <div className="theory-block">
      <div className="theory-block-title">The reverse direction</div>
      <p>
        Every PDA can also be converted back to a CFG. Each stack-swap transition
        (q, ε, A) → (q, α) directly encodes the production A → α.
      </p>
    </div>

    <div className="theory-key">
      CFG and PDA are equivalent — they define the same languages.
    </div>
  </div>
);

const CONCEPTS = [
  {
    tag: 'Context-Free Grammar',
    title: 'Production Rules',
    color: 'rose',
    summary: 'A CFG consists of variables, terminals, a start symbol, and production rules A → α. It generates strings through recursive substitution.',
    theory: CFG_THEORY,
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
        <path d="M4 6h16M4 10h10M4 14h12M4 18h8" strokeLinecap="round"/>
      </svg>
    ),
  },
  {
    tag: 'Pushdown Automaton',
    title: 'Stack Machine',
    color: 'blush',
    summary: 'A PDA is a finite automaton with a stack. It reads input one symbol at a time and can push or pop exactly one stack symbol per transition.',
    theory: PDA_THEORY,
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
        <rect x="8" y="3" width="8" height="4" rx="1"/>
        <rect x="8" y="9" width="8" height="4" rx="1"/>
        <rect x="8" y="15" width="8" height="4" rx="1"/>
        <path d="M8 5H5M8 11H5M8 17H5" strokeLinecap="round"/>
      </svg>
    ),
  },
  {
    tag: 'Equivalence Theorem',
    title: 'Same Power',
    color: 'lilac',
    summary: 'Every CFG has an equivalent PDA and vice versa. The standard 3-state construction converts each production rule into a stack-swap transition.',
    theory: EQUIV_THEORY,
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
        <path d="M7 12h10M12 7l5 5-5 5" strokeLinecap="round" strokeLinejoin="round"/>
        <path d="M17 12H7M12 17l-5-5 5-5" strokeLinecap="round" strokeLinejoin="round" opacity="0.4"/>
      </svg>
    ),
  },
];

function ConceptCard({ concept }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={`concept-card concept-${concept.color} ${open ? 'concept-card-open' : ''}`}>
      <div className="concept-icon">{concept.icon}</div>
      <div className="concept-tag">{concept.tag}</div>
      <h3>{concept.title}</h3>
      <p>{concept.summary}</p>
      <button className="concept-expand-btn" onClick={() => setOpen(o => !o)}>
        {open ? 'Hide theory' : 'Read theory'}
        <span className={`concept-expand-arrow ${open ? 'open' : ''}`}>›</span>
      </button>
      {open && (
        <div className="concept-theory-panel">
          {concept.theory}
        </div>
      )}
    </div>
  );
}

export default function Home({ onNavigate }) {
  return (
    <div className="home-root">

      {/* ── Hero ── */}
      <section className="hero">
        <div className="hero-inner">
          <div className="hero-label">Formal Language Theory</div>
          <h1 className="hero-title">
            Context-Free Grammars<br />
            <span className="hero-accent">meet</span> Pushdown Automata
          </h1>
          <p className="hero-desc">
            An interactive tool for understanding the equivalence between CFGs and PDAs.
            Enter a grammar, watch the PDA get built step by step, and explore both
            directions of the conversion theorem.
          </p>
          <div className="hero-actions">
            <button className="btn-hero-primary" onClick={() => onNavigate('visualizer')}>
              Open Visualizer
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                <path d="M3 8h10M9 4l4 4-4 4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
              </svg>
            </button>
            <button className="btn-hero-ghost" onClick={() => document.getElementById('examples').scrollIntoView({ behavior: 'smooth' })}>
              See Examples
            </button>
          </div>
        </div>
        <div className="hero-visual">
          <div className="hero-diagram">
            <div className="hd-node hd-node-start">
              <div className="hd-node-label">q₀</div>
              <div className="hd-node-sub">Start</div>
            </div>
            <div className="hd-arrow"><div className="hd-arrow-line" /><div className="hd-arrow-tip" /></div>
            <div className="hd-node hd-node-loop">
              <div className="hd-node-label">q₁</div>
              <div className="hd-node-sub">Loop</div>
            </div>
            <div className="hd-arrow"><div className="hd-arrow-line" /><div className="hd-arrow-tip" /></div>
            <div className="hd-node hd-node-accept">
              <div className="hd-node-label">q₂</div>
              <div className="hd-node-sub">Accept</div>
            </div>
          </div>
          <div className="hero-stack-preview">
            <div className="hsp-label">Stack</div>
            <div className="hsp-cells">
              <div className="hsp-cell hsp-var">S</div>
              <div className="hsp-cell hsp-bot">$</div>
            </div>
          </div>
        </div>
      </section>

      {/* ── Stats ── */}
      <section className="home-stats">
        <div className="stat-pill"><span className="stat-pill-num">3</span><span className="stat-pill-label">States in every PDA</span></div>
        <div className="stat-pill-divider" />
        <div className="stat-pill"><span className="stat-pill-num">2</span><span className="stat-pill-label">Conversion directions</span></div>
        <div className="stat-pill-divider" />
        <div className="stat-pill"><span className="stat-pill-num">{EXAMPLES.length}</span><span className="stat-pill-label">Built-in examples</span></div>
      </section>

      {/* ── Concepts ── */}
      <section className="home-section">
        <div className="home-section-header">
          <h2>Core Concepts</h2>
          <p>Click any card to expand the full theory</p>
        </div>
        <div className="concepts-grid">
          {CONCEPTS.map(c => <ConceptCard key={c.tag} concept={c} />)}
        </div>
      </section>

      {/* ── Examples ── */}
      <section className="home-section" id="examples">
        <div className="home-section-header">
          <h2>Try an Example</h2>
          <p>Click any grammar to open it in the visualizer</p>
        </div>
        <div className="examples-grid-home">
          {EXAMPLES.map((ex, i) => (
            <button key={i} className="example-card" onClick={() => onNavigate('visualizer', ex.grammar)}>
              <div className="example-card-num">{String(i + 1).padStart(2, '0')}</div>
              <div className="example-card-body">
                <div className="example-card-name">{ex.name}</div>
                <div className="example-card-lang">{ex.lang}</div>
                <div className="example-card-grammar">{ex.grammar}</div>
              </div>
              <div className="example-card-arrow">→</div>
            </button>
          ))}
        </div>
      </section>

      {/* ── How it works ── */}
      <section className="home-section">
        <div className="home-section-header">
          <h2>How It Works</h2>
          <p>Four steps to understand the conversion</p>
        </div>
        <div className="steps-row">
          {[
            { n: '01', title: 'Enter a Grammar', desc: 'Type your CFG production rules. Use uppercase for variables, lowercase for terminals, and | to separate alternatives.' },
            { n: '02', title: 'Convert',          desc: 'Click Convert to PDA. The tool applies the standard 3-state construction algorithm to your grammar.' },
            { n: '03', title: 'Step Through',     desc: 'Use the flashcard deck to walk through each transition being added — one step at a time, with visual cues.' },
            { n: '04', title: 'Explore Both Ways', desc: 'Switch to PDA → CFG mode to go the other direction and reconstruct a grammar from PDA transitions.' },
          ].map(s => (
            <div key={s.n} className="step-row-item">
              <div className="step-row-num">{s.n}</div>
              <div className="step-row-title">{s.title}</div>
              <div className="step-row-desc">{s.desc}</div>
            </div>
          ))}
        </div>
      </section>

    </div>
  );
}
