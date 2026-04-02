const EXAMPLES = [
  { name: "Balanced Parentheses", lang: 'aⁿbⁿ, n ≥ 0', grammar: 'S -> aSb | ε' },
  { name: 'Even Palindromes',     lang: 'Even-length palindromes over {a,b}', grammar: 'S -> aSa | bSb | ε' },
  { name: 'Arithmetic Expressions', lang: 'Expressions with + and *', grammar: 'E -> E+T | T\nT -> T*F | F\nF -> a' },
  { name: 'Simple Concatenation', lang: 'aⁿbᵐ, n,m ≥ 1', grammar: 'S -> AB\nA -> aA | a\nB -> bB | b' },
];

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
            <div className="hd-arrow">
              <div className="hd-arrow-line" />
              <div className="hd-arrow-tip" />
            </div>
            <div className="hd-node hd-node-loop">
              <div className="hd-node-label">q₁</div>
              <div className="hd-node-sub">Loop</div>
            </div>
            <div className="hd-arrow">
              <div className="hd-arrow-line" />
              <div className="hd-arrow-tip" />
            </div>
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
        <div className="stat-pill">
          <span className="stat-pill-num">3</span>
          <span className="stat-pill-label">States in every PDA</span>
        </div>
        <div className="stat-pill-divider" />
        <div className="stat-pill">
          <span className="stat-pill-num">2</span>
          <span className="stat-pill-label">Conversion directions</span>
        </div>
        <div className="stat-pill-divider" />
        <div className="stat-pill">
          <span className="stat-pill-num">{EXAMPLES.length}</span>
          <span className="stat-pill-label">Built-in examples</span>
        </div>
      </section>

      {/* ── Concepts ── */}
      <section className="home-section">
        <div className="home-section-header">
          <h2>Core Concepts</h2>
          <p>The theory behind the tool</p>
        </div>
        <div className="concepts-grid">
          <div className="concept-card concept-rose">
            <div className="concept-icon">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                <path d="M4 6h16M4 10h10M4 14h12M4 18h8" strokeLinecap="round"/>
              </svg>
            </div>
            <div className="concept-tag">Context-Free Grammar</div>
            <h3>Production Rules</h3>
            <p>A CFG consists of variables, terminals, a start symbol, and production rules A → α. It generates strings through recursive substitution.</p>
          </div>
          <div className="concept-card concept-blush">
            <div className="concept-icon">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                <rect x="8" y="3" width="8" height="4" rx="1"/>
                <rect x="8" y="9" width="8" height="4" rx="1"/>
                <rect x="8" y="15" width="8" height="4" rx="1"/>
                <path d="M8 5H5M8 11H5M8 17H5" strokeLinecap="round"/>
              </svg>
            </div>
            <div className="concept-tag">Pushdown Automaton</div>
            <h3>Stack Machine</h3>
            <p>A PDA is a finite automaton with a stack. It reads input one symbol at a time and can push or pop exactly one stack symbol per transition.</p>
          </div>
          <div className="concept-card concept-lilac">
            <div className="concept-icon">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                <path d="M7 12h10M12 7l5 5-5 5" strokeLinecap="round" strokeLinejoin="round"/>
                <path d="M17 12H7M12 17l-5-5 5-5" strokeLinecap="round" strokeLinejoin="round" opacity="0.4"/>
              </svg>
            </div>
            <div className="concept-tag">Equivalence Theorem</div>
            <h3>Same Power</h3>
            <p>Every CFG has an equivalent PDA and vice versa. The standard 3-state construction converts each production rule into a stack-swap transition.</p>
          </div>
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

      {/* ── How to use ── */}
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

      {/* ── CTA ── */}
      <section className="home-cta">
        <div className="home-cta-inner">
          <h2>Ready to explore?</h2>
          <p>Open the visualizer and step through a CFG → PDA conversion interactively.</p>
          <button className="btn-hero-primary" onClick={() => onNavigate('visualizer')}>
            Open Visualizer
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
              <path d="M3 8h10M9 4l4 4-4 4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
            </svg>
          </button>
        </div>
      </section>

    </div>
  );
}
