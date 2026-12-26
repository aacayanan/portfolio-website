import { useEffect, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import { vfs } from '../utils/terminalFs';
import {
  executeCommand,
  getAutocomplete,
  getClaudeAutocomplete,
  runClaudePrompt,
} from '../utils/terminalCommands';

const DEFAULT_WIDTH = 660;
const DEFAULT_HEIGHT = 440;
const MIN_WIDTH = 360;
const MIN_HEIGHT = 260;

const WELCOME_LINES = [
  {
    text: "Welcome to Aaron's archive. Everything here lives in contributions.csv.",
    tone: 'default',
  },
  {
    segments: [
      { text: 'Type ', tone: 'muted' },
      { text: 'help', tone: 'green' },
      { text: ', ', tone: 'muted' },
      { text: 'ls', tone: 'green' },
      { text: ', ', tone: 'muted' },
      { text: 'tree', tone: 'green' },
      { text: ', or ', tone: 'muted' },
      { text: 'claude', tone: 'claude' },
      { text: ' to explore.  (theme: ubuntu | ghostty)', tone: 'muted' },
    ],
  },
  { text: '' },
];

const PERMISSION_MODES = [
  {
    id: 'bypass',
    icon: '▸▸',
    label: 'bypass permissions on',
    className: 'claude-status-bypass',
  },
  {
    id: 'accept',
    icon: '▸▸',
    label: 'accept edits on',
    className: 'claude-status-accept',
  },
  {
    id: 'plan',
    icon: '⏸',
    label: 'plan mode on',
    className: 'claude-status-plan',
  },
];

function getInitialRect() {
  if (typeof window === 'undefined') {
    return { x: 120, y: 120, width: DEFAULT_WIDTH, height: DEFAULT_HEIGHT };
  }
  const width = Math.min(DEFAULT_WIDTH, window.innerWidth - 32);
  const height = Math.min(DEFAULT_HEIGHT, window.innerHeight - 96);
  const x = Math.max(16, Math.round((window.innerWidth - width) / 2));
  const y = Math.max(48, Math.round((window.innerHeight - height) / 2));
  return { x, y, width, height };
}

function PromptPrefix({ theme, cwd }) {
  const host = theme === 'ubuntu' ? 'aaron@ubuntu' : 'aaron@ghostty';
  return (
    <span className="shrink-0 select-none">
      <span className="term-green font-semibold">{host}</span>
      <span className="term-muted">:</span>
      <span className="term-accent font-semibold">{cwd}</span>
      <span className="term-default">$ </span>
    </span>
  );
}

PromptPrefix.propTypes = {
  theme: PropTypes.oneOf(['ubuntu', 'ghostty']).isRequired,
  cwd: PropTypes.string.isRequired,
};

/**
 * Pixel-accurate Clawd mascot matching the Claude Code startup header,
 * using evenodd cutouts so the terminal's exact background shines through the eyes.
 */
function ClawdMascot() {
  return (
    <svg
      width="58"
      height="36"
      viewBox="0 0 12 7.4"
      fill="none"
      shapeRendering="crispEdges"
      aria-hidden="true"
      className="shrink-0 mt-0.5"
    >
      <path
        fill="#D77757"
        fillRule="evenodd"
        clipRule="evenodd"
        d={[
          // Main body + side arms + 4 legs
          'M1 0 H11 V2.2 H12 V3.6 H11 V5.2 H10 V7.2 H9 V5.2 H8.3 V7.2 H7.3 V5.2 H4.7 V7.2 H3.7 V5.2 H3 V7.2 H2 V5.2 H1 V3.6 H0 V2.2 H1 Z',
          // Left eye cutout
          'M2.35 1.45 H3.15 V3.1 H2.35 Z',
          // Right eye cutout
          'M8.85 1.45 H9.65 V3.1 H8.85 Z',
        ].join(' ')}
      />
    </svg>
  );
}

function toneClass(tone) {
  switch (tone) {
    case 'muted':
      return 'term-muted';
    case 'accent':
      return 'term-accent';
    case 'green':
      return 'term-green';
    case 'error':
      return 'term-error';
    case 'header':
      return 'term-header font-semibold';
    case 'claude':
      return 'term-claude font-semibold';
    default:
      return 'term-default';
  }
}

function RenderTerminalLines({ lines }) {
  return lines.map((line, idx) => {
    if (line.type === 'prompt') {
      return (
        <div key={idx} className="whitespace-pre-wrap break-words">
          <PromptPrefix theme={line.theme} cwd={line.cwd} />
          <span className="term-default">{line.command}</span>
        </div>
      );
    }

    if (line.type === 'claude-user') {
      return (
        <div key={idx} className="whitespace-pre-wrap break-words mt-3 mb-1">
          <span className="term-muted select-none">❯ </span>
          <span className="term-header">{line.text}</span>
        </div>
      );
    }

    if (line.segments) {
      return (
        <div key={idx} className="whitespace-pre-wrap break-words">
          {line.segments.map((seg, segIdx) =>
            seg.href ? (
              <a
                key={segIdx}
                href={seg.href}
                target="_blank"
                rel="noopener noreferrer"
                className={`${toneClass(seg.tone)} underline underline-offset-2 hover:opacity-80`}
              >
                {seg.text}
              </a>
            ) : (
              <span key={segIdx} className={toneClass(seg.tone)}>
                {seg.text}
              </span>
            ),
          )}
        </div>
      );
    }

    return (
      <div
        key={idx}
        className={`whitespace-pre-wrap break-words ${toneClass(line.tone)}`}
      >
        {line.text || '\u00A0'}
      </div>
    );
  });
}

RenderTerminalLines.propTypes = {
  lines: PropTypes.arrayOf(PropTypes.object).isRequired,
};

export default function TerminalWindow({ isOpen, onClose }) {
  const [theme, setTheme] = useState('ubuntu');
  const [cwd, setCwd] = useState('~');
  const [input, setInput] = useState('');
  const [lines, setLines] = useState(WELCOME_LINES);
  const [history, setHistory] = useState([]);
  const [historyIdx, setHistoryIdx] = useState(-1);

  // Interactive Claude Code TUI mode state
  const [claudeMode, setClaudeMode] = useState(false);
  const [claudeLines, setClaudeLines] = useState([]);
  const [claudeInput, setClaudeInput] = useState('');
  const [claudeHistory, setClaudeHistory] = useState([]);
  const [claudeHistoryIdx, setClaudeHistoryIdx] = useState(-1);
  const [permModeIdx, setPermModeIdx] = useState(0);

  const [rect, setRect] = useState(getInitialRect);
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 640 : false,
  );

  const outputRef = useRef(null);
  const claudeOutputRef = useRef(null);
  const inputRef = useRef(null);
  const claudeInputRef = useRef(null);
  const dragRef = useRef(null);
  const resizeRef = useRef(null);

  // Track viewport size & keep floating window clamped inside viewport
  useEffect(() => {
    const onResize = () => {
      const mobile = window.innerWidth < 640;
      setIsMobile(mobile);
      if (!mobile) {
        setRect((prev) => {
          const width = Math.min(prev.width, window.innerWidth - 24);
          const height = Math.min(prev.height, window.innerHeight - 24);
          const x = Math.min(
            Math.max(8, prev.x),
            Math.max(8, window.innerWidth - 140),
          );
          const y = Math.min(
            Math.max(8, prev.y),
            Math.max(8, window.innerHeight - 48),
          );
          return { x, y, width, height };
        });
      }
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Focus active input when opened or switching between bash and Claude Code
  useEffect(() => {
    if (isOpen) {
      const id = requestAnimationFrame(() => {
        if (claudeMode) {
          claudeInputRef.current?.focus();
        } else {
          inputRef.current?.focus();
        }
      });
      return () => cancelAnimationFrame(id);
    }
    return undefined;
  }, [isOpen, claudeMode]);

  // Auto-scroll active view on new output
  useEffect(() => {
    if (claudeMode && claudeOutputRef.current) {
      claudeOutputRef.current.scrollTop = claudeOutputRef.current.scrollHeight;
    } else if (!claudeMode && outputRef.current) {
      outputRef.current.scrollTop = outputRef.current.scrollHeight;
    }
  }, [lines, claudeLines, claudeMode, isOpen]);

  // Pointer drag & resize listeners
  useEffect(() => {
    const handlePointerMove = (e) => {
      if (dragRef.current) {
        const { startX, startY, originX, originY } = dragRef.current;
        const nextX = originX + (e.clientX - startX);
        const nextY = originY + (e.clientY - startY);
        const maxX = Math.max(8, window.innerWidth - 140);
        const maxY = Math.max(8, window.innerHeight - 48);
        setRect((prev) => ({
          ...prev,
          x: Math.min(Math.max(-prev.width + 140, nextX), maxX),
          y: Math.min(Math.max(8, nextY), maxY),
        }));
      } else if (resizeRef.current) {
        const { dir, startX, startY, originW, originH } = resizeRef.current;
        const maxW = window.innerWidth - 16;
        const maxH = window.innerHeight - 16;
        setRect((prev) => {
          let width = prev.width;
          let height = prev.height;
          if (dir === 'e' || dir === 'se') {
            width = Math.min(
              Math.max(MIN_WIDTH, originW + (e.clientX - startX)),
              maxW - Math.max(0, prev.x),
            );
          }
          if (dir === 's' || dir === 'se') {
            height = Math.min(
              Math.max(MIN_HEIGHT, originH + (e.clientY - startY)),
              maxH - Math.max(0, prev.y),
            );
          }
          return { ...prev, width, height };
        });
      }
    };

    const handlePointerUp = () => {
      if (dragRef.current || resizeRef.current) {
        dragRef.current = null;
        resizeRef.current = null;
        document.body.style.userSelect = '';
      }
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
    };
  }, []);

  if (!isOpen) return null;

  const startDrag = (e) => {
    if (isMobile || e.button !== 0) return;
    if (e.target.closest('button')) return;
    e.preventDefault();
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      originX: rect.x,
      originY: rect.y,
    };
    document.body.style.userSelect = 'none';
  };

  const startResize = (dir) => (e) => {
    if (isMobile || e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    resizeRef.current = {
      dir,
      startX: e.clientX,
      startY: e.clientY,
      originW: rect.width,
      originH: rect.height,
    };
    document.body.style.userSelect = 'none';
  };

  const handleShellSubmit = (e) => {
    e.preventDefault();
    const raw = input;
    const promptLine = {
      type: 'prompt',
      cwd,
      theme,
      command: raw,
    };

    const result = executeCommand(raw, { cwd, theme }, vfs);

    if (raw.trim()) {
      setHistory((prev) => [...prev, raw]);
    }
    setHistoryIdx(-1);
    setInput('');

    if (result.openUrl) {
      window.open(result.openUrl, '_blank', 'noopener,noreferrer');
    }

    if (result.cwd) setCwd(result.cwd);
    if (result.theme) setTheme(result.theme);

    if (result.close) {
      onClose();
      return;
    }

    if (result.clear) {
      setLines([]);
      return;
    }

    setLines((prev) => [...prev, promptLine, ...(result.lines || [])]);

    if (result.launchClaude) {
      const seeded = [];
      if (result.initialPrompt) {
        const reply = runClaudePrompt(result.initialPrompt);
        seeded.push(
          { type: 'claude-user', text: result.initialPrompt },
          ...(reply.lines || []),
        );
      }
      setClaudeLines(seeded);
      setClaudeInput('');
      setClaudeHistoryIdx(-1);
      setClaudeMode(true);
    }
  };

  const handleShellKeyDown = (e) => {
    if (e.key === 'Tab') {
      e.preventDefault();
      const completed = getAutocomplete(input, cwd, vfs);
      if (completed !== null) setInput(completed);
      return;
    }

    if (e.key === 'ArrowUp') {
      if (history.length === 0) return;
      e.preventDefault();
      const nextIdx =
        historyIdx === -1 ? history.length - 1 : Math.max(0, historyIdx - 1);
      setHistoryIdx(nextIdx);
      setInput(history[nextIdx]);
      return;
    }

    if (e.key === 'ArrowDown') {
      if (historyIdx === -1) return;
      e.preventDefault();
      if (historyIdx >= history.length - 1) {
        setHistoryIdx(-1);
        setInput('');
      } else {
        const nextIdx = historyIdx + 1;
        setHistoryIdx(nextIdx);
        setInput(history[nextIdx]);
      }
      return;
    }

    if (e.ctrlKey && e.key.toLowerCase() === 'l') {
      e.preventDefault();
      setLines([]);
      return;
    }

    if (e.ctrlKey && e.key.toLowerCase() === 'c') {
      e.preventDefault();
      setLines((prev) => [
        ...prev,
        { type: 'prompt', cwd, theme, command: `${input}^C` },
      ]);
      setInput('');
      setHistoryIdx(-1);
      return;
    }

    if (e.key === 'Escape') {
      onClose();
    }
  };

  const handleClaudeSubmit = (e) => {
    e.preventDefault();
    const raw = claudeInput.trim();
    if (!raw) return;

    setClaudeHistory((prev) => [...prev, raw]);
    setClaudeHistoryIdx(-1);
    setClaudeInput('');

    const res = runClaudePrompt(raw);

    if (res.exitClaude) {
      setClaudeMode(false);
      return;
    }

    if (res.clearClaude) {
      setClaudeLines([]);
      return;
    }

    setClaudeLines((prev) => [
      ...prev,
      { type: 'claude-user', text: raw },
      ...(res.lines || []),
    ]);
  };

  const handleClaudeKeyDown = (e) => {
    if (e.key === 'Tab' && e.shiftKey) {
      e.preventDefault();
      setPermModeIdx((idx) => (idx + 1) % PERMISSION_MODES.length);
      return;
    }

    if (e.key === 'Tab') {
      e.preventDefault();
      const completed = getClaudeAutocomplete(claudeInput);
      if (completed !== null) setClaudeInput(completed);
      return;
    }

    if (e.key === 'ArrowUp') {
      if (claudeHistory.length === 0) return;
      e.preventDefault();
      const nextIdx =
        claudeHistoryIdx === -1
          ? claudeHistory.length - 1
          : Math.max(0, claudeHistoryIdx - 1);
      setClaudeHistoryIdx(nextIdx);
      setClaudeInput(claudeHistory[nextIdx]);
      return;
    }

    if (e.key === 'ArrowDown') {
      if (claudeHistoryIdx === -1) return;
      e.preventDefault();
      if (claudeHistoryIdx >= claudeHistory.length - 1) {
        setClaudeHistoryIdx(-1);
        setClaudeInput('');
      } else {
        const nextIdx = claudeHistoryIdx + 1;
        setClaudeHistoryIdx(nextIdx);
        setClaudeInput(claudeHistory[nextIdx]);
      }
      return;
    }

    if (
      e.ctrlKey &&
      (e.key.toLowerCase() === 'c' || e.key.toLowerCase() === 'd')
    ) {
      e.preventDefault();
      if (claudeInput.length > 0 && e.key.toLowerCase() === 'c') {
        setClaudeInput('');
      } else {
        setClaudeMode(false);
      }
      return;
    }

    if (e.ctrlKey && e.key.toLowerCase() === 'l') {
      e.preventDefault();
      setClaudeLines([]);
    }
  };

  const handleBodyClick = () => {
    const selection = window.getSelection();
    if (selection && selection.toString().length > 0) return;
    if (claudeMode) {
      claudeInputRef.current?.focus();
    } else {
      inputRef.current?.focus();
    }
  };

  const windowStyle = isMobile
    ? {
        left: '12px',
        right: '12px',
        bottom: '12px',
        height: '64vh',
        maxHeight: '500px',
      }
    : {
        left: `${rect.x}px`,
        top: `${rect.y}px`,
        width: `${rect.width}px`,
        height: `${rect.height}px`,
      };

  const titleLabel = claudeMode
    ? '✳ Claude Code'
    : theme === 'ubuntu'
      ? `aaron@ubuntu: ${cwd === '~' ? '~/portfolio' : cwd}`
      : `aaron@ghostty: ${cwd === '~' ? '~/portfolio' : cwd}`;

  const activePerm = PERMISSION_MODES[permModeIdx];

  return (
    <div
      role="dialog"
      aria-label="Interactive portfolio terminal"
      data-term-theme={theme}
      style={windowStyle}
      className="term-window fixed z-[70] flex flex-col rounded-xl overflow-hidden font-mono text-[13px] leading-relaxed"
    >
      {/* Ghostty-style minimal draggable titlebar */}
      <div
        onPointerDown={startDrag}
        className={`term-header-bar flex items-center justify-between h-9 px-3.5 shrink-0 select-none ${
          isMobile ? '' : 'cursor-grab active:cursor-grabbing'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <span className="term-accent text-xs font-semibold shrink-0">
            &gt;_
          </span>
          <span className="term-muted text-xs truncate">{titleLabel}</span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {claudeMode && (
            <button
              type="button"
              onClick={() => setClaudeMode(false)}
              title="Exit Claude Code back to shell"
              className="term-ctrl text-[11px] px-1.5 py-0.5 rounded transition-colors"
            >
              /exit
            </button>
          )}
          <button
            type="button"
            onClick={() =>
              setTheme((t) => (t === 'ubuntu' ? 'ghostty' : 'ubuntu'))
            }
            title="Switch terminal theme (ubuntu / ghostty)"
            className="term-ctrl text-[11px] px-1.5 py-0.5 rounded transition-colors"
          >
            {theme}
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close terminal"
            className="term-ctrl w-6 h-6 flex items-center justify-center rounded transition-colors"
          >
            <svg
              width="12"
              height="12"
              viewBox="0 0 12 12"
              fill="none"
              aria-hidden="true"
            >
              <path
                d="M3 3l6 6M9 3l-6 6"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
            </svg>
          </button>
        </div>
      </div>

      {claudeMode ? (
        /* ─── Authentic Claude Code TUI Screen ─── */
        <div
          onClick={handleBodyClick}
          className="flex-1 flex flex-col min-h-0 cursor-text"
        >
          {/* Scrollable top welcome header + conversation */}
          <div
            ref={claudeOutputRef}
            className="term-body flex-1 overflow-y-auto px-4 pt-4 pb-3"
          >
            <div className="flex items-start gap-4">
              <ClawdMascot />
              <div className="min-w-0 leading-[1.45]">
                <div>
                  <span className="term-header font-bold">Claude Code</span>{' '}
                  <span className="term-muted">v2.1.352</span>
                </div>
                <div className="term-muted truncate">
                  Router: openrouter/auto with high effort · API Usage Billing
                </div>
                <div className="term-muted truncate">
                  ~/Code/portfolio-website
                </div>
              </div>
            </div>

            {claudeLines.length > 0 && (
              <div className="mt-3">
                <RenderTerminalLines lines={claudeLines} />
              </div>
            )}
          </div>

          {/* Pinned Claude Code bottom prompt box + status bar */}
          <div className="shrink-0 px-3 pb-2.5">
            <form
              onSubmit={handleClaudeSubmit}
              className="claude-rule border-t border-b py-1.5 flex items-center gap-2"
            >
              <span className="term-header font-semibold select-none shrink-0">
                ❯
              </span>
              <div className="relative flex-1 min-w-0">
                {claudeInput.length === 0 && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 flex items-center truncate select-none"
                  >
                    <span className="bg-[#E8D5CC] text-[#1A1624]">T</span>
                    <span className="claude-placeholder">
                      ry &quot;who is aaron?&quot;
                    </span>
                  </div>
                )}
                <input
                  ref={claudeInputRef}
                  type="text"
                  value={claudeInput}
                  onChange={(e) => setClaudeInput(e.target.value)}
                  onKeyDown={handleClaudeKeyDown}
                  autoCapitalize="none"
                  autoCorrect="off"
                  autoComplete="off"
                  spellCheck={false}
                  aria-label="Claude Code prompt input"
                  className={`w-full bg-transparent border-0 outline-none p-0 text-[13px] leading-relaxed term-default ${
                    claudeInput.length === 0
                      ? 'caret-transparent'
                      : 'caret-[#E8D5CC]'
                  }`}
                />
              </div>
            </form>

            {/* Status bar below bottom rule */}
            <div className="pt-1.5 pl-4 text-[12px] leading-[1.45] select-none">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                <span className="claude-status-blue inline-flex items-center gap-1 font-medium">
                  <svg
                    width="11"
                    height="11"
                    viewBox="0 0 16 16"
                    fill="none"
                    aria-hidden="true"
                    className="shrink-0"
                  >
                    <circle
                      cx="5"
                      cy="3.5"
                      r="1.75"
                      stroke="currentColor"
                      strokeWidth="1.5"
                    />
                    <circle
                      cx="5"
                      cy="12.5"
                      r="1.75"
                      stroke="currentColor"
                      strokeWidth="1.5"
                    />
                    <circle
                      cx="11.5"
                      cy="5.5"
                      r="1.75"
                      stroke="currentColor"
                      strokeWidth="1.5"
                    />
                    <path
                      d="M5 5.25V10.75M11.5 7.25C11.5 9.2 5 8.5 5 10.75"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      strokeLinecap="round"
                    />
                  </svg>
                  master
                </span>

                <span className="term-muted opacity-50">|</span>

                <span className="claude-status-blue inline-flex items-center gap-1 font-medium">
                  <span aria-hidden="true">↳</span>
                  Router: openrouter/auto
                </span>

                <span className="term-muted opacity-50">|</span>

                <span className="claude-status-effort font-medium">
                  &#125; high
                </span>
              </div>

              <div className="flex items-center gap-1.5 font-medium">
                <span className="term-green">+0</span>
                <span className="term-error">-0</span>
              </div>

              <div className="flex flex-wrap items-center gap-x-1.5">
                <button
                  type="button"
                  onClick={() =>
                    setPermModeIdx((idx) => (idx + 1) % PERMISSION_MODES.length)
                  }
                  className={`${activePerm.className} font-medium hover:opacity-85 transition-opacity`}
                >
                  {activePerm.icon} {activePerm.label}
                </button>
                <span className="term-muted">
                  (shift+tab to cycle · /exit for shell)
                </span>
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* ─── Standard Bash/Zsh Shell Screen ─── */
        <div
          ref={outputRef}
          onClick={handleBodyClick}
          className="term-body flex-1 overflow-y-auto px-4 py-3 cursor-text"
        >
          <RenderTerminalLines lines={lines} />

          {/* Active command prompt */}
          <form onSubmit={handleShellSubmit} className="flex items-start mt-0.5">
            <PromptPrefix theme={theme} cwd={cwd} />
            <input
              ref={inputRef}
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleShellKeyDown}
              autoCapitalize="none"
              autoCorrect="off"
              autoComplete="off"
              spellCheck={false}
              aria-label="Terminal command input"
              className="term-input flex-1 min-w-0 bg-transparent border-0 outline-none p-0 text-[13px] leading-relaxed"
            />
          </form>
        </div>
      )}

      {/* Desktop resize handles (right edge, bottom edge, bottom-right corner) */}
      {!isMobile && (
        <>
          <div
            onPointerDown={startResize('e')}
            aria-hidden="true"
            className="absolute top-9 right-0 bottom-3 w-1.5 cursor-ew-resize"
          />
          <div
            onPointerDown={startResize('s')}
            aria-hidden="true"
            className="absolute left-0 right-3 bottom-0 h-1.5 cursor-ns-resize"
          />
          <div
            onPointerDown={startResize('se')}
            aria-hidden="true"
            className="term-resize-grip absolute right-0 bottom-0 w-4 h-4 cursor-nwse-resize flex items-end justify-end p-1"
          >
            <svg
              width="8"
              height="8"
              viewBox="0 0 8 8"
              fill="none"
              aria-hidden="true"
            >
              <path
                d="M7 1L1 7M7 4.5L4.5 7"
                stroke="currentColor"
                strokeWidth="1.2"
                strokeLinecap="round"
              />
            </svg>
          </div>
        </>
      )}
    </div>
  );
}

TerminalWindow.propTypes = {
  isOpen: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
};
