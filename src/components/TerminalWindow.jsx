import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import VimViewer from './VimViewer';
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
      { text: ', ', tone: 'muted' },
      { text: 'vim', tone: 'green' },
      { text: ', or ', tone: 'muted' },
      { text: 'claude', tone: 'claude' },
      { text: ' to explore.  (theme: ubuntu | ghostty)', tone: 'muted' },
    ],
  },
  { text: '' },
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

function GitBranchIcon({ size = 11 }) {
  return (
    <svg
      width={size}
      height={size}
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
  );
}

GitBranchIcon.propTypes = {
  size: PropTypes.number,
};

function PromptPrefix({ theme, cwd, error = false }) {
  if (theme === 'ghostty') {
    const dirLabel = cwd === '~' ? '~/portfolio' : cwd;
    return (
      <span className="inline-flex items-center shrink-0 select-none whitespace-pre leading-5 h-5">
        <span className="term-starship-dir font-semibold">{dirLabel}</span>
        <span className="term-muted"> on </span>
        <span className="term-starship-git font-semibold inline-flex items-center gap-1">
          <GitBranchIcon size={11} />
          <span>master</span>
        </span>
        <span
          className={`${error ? 'term-error' : 'term-green'} font-semibold`}
        >
          {' ❯ '}
        </span>
      </span>
    );
  }

  return (
    <span className="shrink-0 select-none whitespace-pre leading-5">
      <span className="term-green font-semibold">aaron@ubuntu</span>
      <span className="term-muted">:</span>
      <span className="term-accent font-semibold">{cwd}</span>
      <span className="term-default">$ </span>
    </span>
  );
}

PromptPrefix.propTypes = {
  theme: PropTypes.oneOf(['ubuntu', 'ghostty']).isRequired,
  cwd: PropTypes.string.isRequired,
  error: PropTypes.bool,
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
        <div key={idx} className="flex items-start leading-5 min-h-[20px]">
          <PromptPrefix
            theme={line.theme}
            cwd={line.cwd}
            error={Boolean(line.error)}
          />
          <span className="term-default whitespace-pre-wrap break-all leading-5">
            {line.command}
          </span>
        </div>
      );
    }

    if (line.type === 'claude-user') {
      return (
        <div
          key={idx}
          className="whitespace-pre-wrap break-words leading-5 mt-3 mb-1"
        >
          <span className="term-muted select-none whitespace-pre leading-none">
            ❯{' '}
          </span>
          <span className="term-header">{line.text}</span>
        </div>
      );
    }

    if (line.segments) {
      return (
        <div key={idx} className="whitespace-pre-wrap break-words leading-5">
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
              <span
                key={segIdx}
                className={`${toneClass(seg.tone)} ${
                  seg.tone === 'claude' ? 'leading-none' : ''
                }`}
              >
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
        className={`whitespace-pre-wrap break-words leading-5 ${toneClass(line.tone)}`}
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
  const [lastError, setLastError] = useState(false);

  // Interactive Claude Code TUI mode state
  const [claudeMode, setClaudeMode] = useState(false);
  const [claudeLines, setClaudeLines] = useState([]);
  const [claudeInput, setClaudeInput] = useState('');
  const [claudeHistory, setClaudeHistory] = useState([]);
  const [claudeHistoryIdx, setClaudeHistoryIdx] = useState(-1);

  // Interactive Vim viewer mode state
  const [vimFile, setVimFile] = useState(null);
  const [vimTitle, setVimTitle] = useState('');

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
          const width = Math.round(
            Math.min(prev.width, window.innerWidth - 24),
          );
          const height = Math.round(
            Math.min(prev.height, window.innerHeight - 24),
          );
          const x = Math.round(
            Math.min(
              Math.max(8, prev.x),
              Math.max(8, window.innerWidth - 140),
            ),
          );
          const y = Math.round(
            Math.min(
              Math.max(8, prev.y),
              Math.max(8, window.innerHeight - 48),
            ),
          );
          return { x, y, width, height };
        });
      }
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Focus active input when opened or switching between bash, Claude Code, and Vim
  useEffect(() => {
    if (isOpen && !vimFile) {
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
  }, [isOpen, claudeMode, vimFile]);

  // Auto-scroll active view synchronously before paint to prevent 1-frame jump
  useLayoutEffect(() => {
    if (claudeMode && claudeOutputRef.current) {
      claudeOutputRef.current.scrollTop = claudeOutputRef.current.scrollHeight;
    } else if (!claudeMode && outputRef.current) {
      outputRef.current.scrollTop = outputRef.current.scrollHeight;
    }
  }, [lines, claudeLines, claudeMode, isOpen]);

  // Pointer drag & resize listeners (snapped to integer pixels)
  useEffect(() => {
    const handlePointerMove = (e) => {
      if (dragRef.current) {
        const { startX, startY, originX, originY } = dragRef.current;
        const nextX = Math.round(originX + (e.clientX - startX));
        const nextY = Math.round(originY + (e.clientY - startY));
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
            width = Math.round(
              Math.min(
                Math.max(MIN_WIDTH, originW + (e.clientX - startX)),
                maxW - Math.max(0, prev.x),
              ),
            );
          }
          if (dir === 's' || dir === 'se') {
            height = Math.round(
              Math.min(
                Math.max(MIN_HEIGHT, originH + (e.clientY - startY)),
                maxH - Math.max(0, prev.y),
              ),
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
      error: lastError,
    };

    const result = executeCommand(raw, { cwd, theme }, vfs);
    const hasError = Boolean(result.lines?.some((l) => l.tone === 'error'));

    if (raw.trim()) {
      setHistory((prev) => [...prev, raw]);
    }
    setHistoryIdx(-1);
    setInput('');
    setLastError(hasError);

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
      setLastError(false);
      return;
    }

    setLines((prev) => [...prev, promptLine, ...(result.lines || [])]);

    if (result.launchVim) {
      setVimFile(result.launchVim);
      setVimTitle(result.launchVim.filename);
      return;
    }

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
      setLastError(false);
      return;
    }

    if (e.ctrlKey && e.key.toLowerCase() === 'c') {
      e.preventDefault();
      setLines((prev) => [
        ...prev,
        {
          type: 'prompt',
          cwd,
          theme,
          command: `${input}^C`,
          error: lastError,
        },
      ]);
      setInput('');
      setHistoryIdx(-1);
      setLastError(true);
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

  const titleLabel = vimFile
    ? `vim ${vimTitle || vimFile.filename}`
    : claudeMode
      ? '✳ Claude Code'
      : theme === 'ubuntu'
        ? `aaron@ubuntu: ${cwd === '~' ? '~/portfolio' : cwd}`
        : `aaron@ghostty: ${cwd === '~' ? '~/portfolio' : cwd}`;

  return (
    <div
      role="dialog"
      aria-label="Interactive portfolio terminal"
      data-term-theme={theme}
      style={windowStyle}
      className="term-window fixed z-[70] flex flex-col rounded-xl overflow-hidden font-mono text-[13px] leading-5"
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
          {vimFile && (
            <button
              type="button"
              onClick={() => setVimFile(null)}
              title="Exit Vim back to shell (:q)"
              className="term-ctrl text-[11px] px-1.5 py-0.5 rounded transition-colors"
            >
              :q
            </button>
          )}
          {claudeMode && !vimFile && (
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

      {vimFile ? (
        <VimViewer
          file={vimFile}
          vfs={vfs}
          cwd={cwd}
          onExit={() => setVimFile(null)}
          onFileChange={(name) => setVimTitle(name)}
        />
      ) : claudeMode ? (
        /* ─── Authentic Claude Code TUI Screen ─── */
        <div
          onClick={handleBodyClick}
          className="flex-1 flex flex-col min-h-0 cursor-text"
        >
          {/* Scrollable top welcome header + conversation */}
          <div
            ref={claudeOutputRef}
            className="term-body flex-1 overflow-y-scroll px-4 pt-4 pb-3"
          >
            <div className="flex items-start gap-4">
              <ClawdMascot />
              <div className="min-w-0 leading-[19px]">
                <div>
                  <span className="term-header font-bold">Claude Code</span>{' '}
                  <span className="term-muted">v2.1.352</span>
                </div>
                <div className="term-muted truncate">
                  Router: openrouter/auto · high effort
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
              <span className="term-header font-semibold select-none shrink-0 leading-none h-5 flex items-center">
                ❯
              </span>
              <div className="relative flex-1 min-w-0 h-5">
                {claudeInput.length === 0 && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 truncate select-none leading-5 h-5"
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
                  className={`block w-full appearance-none bg-transparent border-0 outline-none p-0 m-0 font-mono text-[13px] leading-5 h-5 term-default ${
                    claudeInput.length === 0
                      ? 'caret-transparent'
                      : 'caret-[#E8D5CC]'
                  }`}
                />
              </div>
            </form>

            {/* Clean two-line status bar */}
            <div className="pt-1.5 pl-4 text-[12px] leading-[1.5] select-none">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                <span className="claude-status-blue inline-flex items-center gap-1 font-medium">
                  <GitBranchIcon size={11} />
                  master
                </span>

                <span className="term-muted opacity-45">|</span>

                <span className="claude-status-blue inline-flex items-center gap-1 font-medium">
                  <span aria-hidden="true">↳</span>
                  Router: openrouter/auto
                </span>

                <span className="term-muted opacity-45">|</span>

                <span className="claude-status-effort font-medium">
                  &#125; high
                </span>
              </div>

              <div className="claude-status-auto font-medium mt-0.5 leading-[18px]">
                <span className="leading-none">▸▸</span> auto mode
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* ─── Standard Bash/Zsh Shell Screen ─── */
        <div
          ref={outputRef}
          onClick={handleBodyClick}
          className="term-body flex-1 overflow-y-scroll px-4 py-3 cursor-text"
        >
          <RenderTerminalLines lines={lines} />

          {/* Active command prompt */}
          <form
            onSubmit={handleShellSubmit}
            className="flex items-start leading-5 h-5"
          >
            <PromptPrefix theme={theme} cwd={cwd} error={lastError} />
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
              className="term-input block flex-1 min-w-0 appearance-none bg-transparent border-0 outline-none p-0 m-0 font-mono text-[13px] leading-5 h-5"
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
