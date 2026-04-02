import { useState } from 'react';
import './App.css';
import Home from './pages/Home.jsx';
import Visualizer from './pages/Visualizer.jsx';

function TopNav({ page, onNavigate }) {
  return (
    <header className="topnav">
      <div className="topnav-inner">
        <button className="topnav-brand" onClick={() => onNavigate('home')}>
          <div className="brand-mark">
            <svg viewBox="0 0 20 20" fill="none">
              <rect x="2" y="2" width="7" height="7" rx="2" fill="currentColor" opacity="0.9"/>
              <rect x="11" y="2" width="7" height="7" rx="2" fill="currentColor" opacity="0.6"/>
              <rect x="2" y="11" width="7" height="7" rx="2" fill="currentColor" opacity="0.6"/>
              <rect x="11" y="11" width="7" height="7" rx="2" fill="currentColor" opacity="0.35"/>
            </svg>
          </div>
          <div className="brand-text">
            <span className="brand-name">CFG · PDA</span>
            <span className="brand-sub">Formal Languages</span>
          </div>
        </button>

        <nav className="topnav-links">
          <button className={`topnav-link ${page === 'home' ? 'active' : ''}`} onClick={() => onNavigate('home')}>
            Home
          </button>
          <button className={`topnav-link ${page === 'visualizer' ? 'active' : ''}`} onClick={() => onNavigate('visualizer')}>
            Visualizer
          </button>
        </nav>
      </div>
    </header>
  );
}

export default function App() {
  const [page, setPage] = useState('home');
  const [initialGrammar, setInitialGrammar] = useState(null);

  const handleNavigate = (target, grammar = null) => {
    setPage(target);
    if (grammar !== null) setInitialGrammar(grammar);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="app-root">
      <TopNav page={page} onNavigate={handleNavigate} />
      <main className="app-main">
        {page === 'home'       && <Home onNavigate={handleNavigate} />}
        {page === 'visualizer' && <Visualizer initialGrammar={initialGrammar} />}
      </main>
      <footer className="app-footer">
        CFG / PDA Conversion Tool — For educational use in Formal Languages and Automata Theory
      </footer>
    </div>
  );
}
