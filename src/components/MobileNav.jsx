import PropTypes from 'prop-types';
import ThemeToggle from './ThemeToggle';

const navLinks = [
  { name: 'home', path: '#home' },
  { name: 'experience', path: '#experience' },
  { name: 'skills', path: '#skills' },
  { name: 'work', path: '#projects' },
];

export default function MobileNav({ onToggleTerminal, isTerminalOpen }) {
  return (
    <nav className="lg:hidden fixed top-0 left-0 right-0 z-50 bg-[var(--bg)] border-b border-[var(--border)] h-12 flex items-center justify-between px-6">
      <a href="#home" className="text-[var(--fg)] text-sm font-medium">
        AC
      </a>

      <div className="flex items-center gap-4">
        {navLinks.map((link) => (
          <a
            key={link.path}
            href={link.path}
            className="text-[var(--fg-muted)] text-xs hover:text-[var(--fg)] transition-colors"
          >
            {link.name}
          </a>
        ))}
        <button
          type="button"
          onClick={onToggleTerminal}
          aria-label={isTerminalOpen ? 'Close terminal' : 'Open terminal'}
          aria-pressed={isTerminalOpen}
          title="Open archive terminal"
          className={`p-1.5 rounded-md transition-colors hover:bg-[var(--bg-elevated)] ${
            isTerminalOpen
              ? 'text-[var(--fg)] bg-[var(--bg-elevated)]'
              : 'text-[var(--fg-muted)] hover:text-[var(--fg)]'
          }`}
        >
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <polyline points="4 17 10 11 4 5" />
            <line x1="12" y1="19" x2="20" y2="19" />
          </svg>
        </button>
        <ThemeToggle />
      </div>
    </nav>
  );
}

MobileNav.propTypes = {
  onToggleTerminal: PropTypes.func.isRequired,
  isTerminalOpen: PropTypes.bool.isRequired,
};
