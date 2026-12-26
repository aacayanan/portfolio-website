import PropTypes from 'prop-types';
import ThemeToggle from './ThemeToggle';

export default function Sidebar({ onToggleTerminal, isTerminalOpen }) {
  return (
    <aside className="fixed left-0 top-0 bottom-0 w-12 hidden lg:flex flex-col items-center justify-between py-8 bg-[var(--bg)] border-r border-[var(--border)] z-10">
      {/* Top: name — vertical */}
      <a
        href="#home"
        className="text-[var(--fg-muted)] text-[0.65rem] font-medium tracking-widest uppercase"
        style={{ writingMode: 'vertical-rl', textOrientation: 'mixed', transform: 'rotate(180deg)' }}
      >
        Aaron Cayanan
      </a>

      {/* Bottom: terminal trigger + dark mode toggle */}
      <div className="flex flex-col items-center gap-2">
        <button
          type="button"
          onClick={onToggleTerminal}
          aria-label={isTerminalOpen ? 'Close terminal' : 'Open terminal'}
          aria-pressed={isTerminalOpen}
          title="Open archive terminal"
          className={`p-2 rounded-md transition-colors hover:bg-[var(--bg-elevated)] ${
            isTerminalOpen
              ? 'text-[var(--fg)] bg-[var(--bg-elevated)]'
              : 'text-[var(--fg-muted)] hover:text-[var(--fg)]'
          }`}
        >
          <svg
            width="17"
            height="17"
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
    </aside>
  );
}

Sidebar.propTypes = {
  onToggleTerminal: PropTypes.func.isRequired,
  isTerminalOpen: PropTypes.bool.isRequired,
};
