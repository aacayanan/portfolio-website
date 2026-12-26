import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import { getVimBufferForNode } from '../utils/terminalFs';

const ROW_HEIGHT = 20;
const CHAR_WIDTH = 7.82;

const VIM_HELP_BUFFER = {
  filename: 'vim-help.txt',
  path: '~/vim-help.txt',
  kind: 'readme',
  lines: [
    '# Vim Viewer Keybindings',
    '',
    'Motions:',
    '  h j k l / arrows   move left, down, up, right (counts supported: 5j, 3w)',
    '  w / b / e          next word / previous word / end of word',
    '  0 / ^ / $          start of line / first non-blank / end of line',
    '  gg / G / <n>G      first line / last line / jump to line <n>',
    '  %                  jump to matching bracket ( ) [ ] { }',
    '',
    'Viewport:',
    '  Ctrl+d / Ctrl+u    half-page down / up',
    '  Ctrl+f / Ctrl+b    full-page down / up',
    '  H / M / L          top / middle / bottom of visible screen',
    '  zz / zt / zb       center / top / bottom current line in viewport',
    '',
    'Search & Visual:',
    '  /pattern  ?pattern search forward / backward',
    '  n / N              next / previous match',
    '  *                  search word under cursor',
    '  v / V              character / line visual selection',
    '  y / yy             yank selection or current line to clipboard',
    '',
    'Ex Commands:',
    '  :q  :q!  ZZ  ZQ    exit Vim back to shell',
    '  :e <file>          open another archive file (e.g. :e contributions.csv)',
    '  :<number>          jump to line number',
    '  :set nu / nonu     toggle line numbers',
    '  :set rnu / nornu   toggle relative line numbers',
    '  :noh               clear search highlights',
  ],
  byteSize: 0,
};

function isWordChar(ch) {
  return ch !== undefined && /[A-Za-z0-9_]/.test(ch);
}

function charClass(ch) {
  if (!ch || /\s/.test(ch)) return 0;
  if (isWordChar(ch)) return 1;
  return 2;
}

function clampCol(lines, row, col) {
  const len = lines[row]?.length ?? 0;
  if (len === 0) return 0;
  return Math.min(Math.max(0, col), len - 1);
}

function moveWordForward(lines, row, col) {
  let r = row;
  let c = col;
  let line = lines[r] || '';

  if (c < line.length) {
    const startCls = charClass(line[c]);
    if (startCls !== 0) {
      while (c < line.length && charClass(line[c]) === startCls) c += 1;
    }
    while (c < line.length && charClass(line[c]) === 0) c += 1;
    if (c < line.length) return { row: r, col: c };
  }

  while (r < lines.length - 1) {
    r += 1;
    line = lines[r] || '';
    c = 0;
    while (c < line.length && charClass(line[c]) === 0) c += 1;
    if (c < line.length || line.length === 0) return { row: r, col: c };
  }

  return { row: r, col: clampCol(lines, r, line.length - 1) };
}

function moveWordBackward(lines, row, col) {
  let r = row;
  let c = col - 1;

  while (r >= 0) {
    const line = lines[r] || '';
    if (c >= line.length) c = line.length - 1;
    while (c >= 0 && charClass(line[c]) === 0) c -= 1;
    if (c >= 0) {
      const cls = charClass(line[c]);
      while (c > 0 && charClass(line[c - 1]) === cls) c -= 1;
      return { row: r, col: c };
    }
    r -= 1;
    if (r >= 0) c = (lines[r]?.length ?? 0) - 1;
  }

  return { row: 0, col: 0 };
}

function moveWordEnd(lines, row, col) {
  let r = row;
  let c = col + 1;

  while (r < lines.length) {
    const line = lines[r] || '';
    while (c < line.length && charClass(line[c]) === 0) c += 1;
    if (c < line.length) {
      const cls = charClass(line[c]);
      while (c + 1 < line.length && charClass(line[c + 1]) === cls) c += 1;
      return { row: r, col: c };
    }
    r += 1;
    c = 0;
  }

  const last = lines.length - 1;
  return { row: last, col: clampCol(lines, last, (lines[last]?.length ?? 1) - 1) };
}

function findMatchingBracket(lines, row, col) {
  const openMap = { '(': ')', '[': ']', '{': '}' };
  const closeMap = { ')': '(', ']': '[', '}': '{' };
  const line = lines[row] || '';
  let c = col;

  // If cursor isn't on a bracket, scan right on current line (standard Vim `%` behavior)
  if (!openMap[line[c]] && !closeMap[line[c]]) {
    for (let i = c; i < line.length; i += 1) {
      if (openMap[line[i]] || closeMap[line[i]]) {
        c = i;
        break;
      }
    }
  }

  const ch = line[c];
  if (openMap[ch]) {
    const target = openMap[ch];
    let depth = 0;
    for (let r = row; r < lines.length; r += 1) {
      const l = lines[r] || '';
      for (let i = r === row ? c : 0; i < l.length; i += 1) {
        if (l[i] === ch) depth += 1;
        else if (l[i] === target) {
          depth -= 1;
          if (depth === 0) return { row: r, col: i };
        }
      }
    }
  } else if (closeMap[ch]) {
    const target = closeMap[ch];
    let depth = 0;
    for (let r = row; r >= 0; r -= 1) {
      const l = lines[r] || '';
      for (let i = r === row ? c : l.length - 1; i >= 0; i -= 1) {
        if (l[i] === ch) depth += 1;
        else if (l[i] === target) {
          depth -= 1;
          if (depth === 0) return { row: r, col: i };
        }
      }
    }
  }
  return null;
}

function getWordUnderCursor(line, col) {
  if (!line || !isWordChar(line[col])) return '';
  let start = col;
  let end = col;
  while (start > 0 && isWordChar(line[start - 1])) start -= 1;
  while (end + 1 < line.length && isWordChar(line[end + 1])) end += 1;
  return line.slice(start, end + 1);
}

function computeSearchMatches(lines, query) {
  if (!query) return [];
  const needle = query.toLowerCase();
  const matches = [];
  for (let r = 0; r < lines.length; r += 1) {
    const lower = (lines[r] || '').toLowerCase();
    let idx = lower.indexOf(needle, 0);
    while (idx !== -1) {
      matches.push({ row: r, start: idx, end: idx + needle.length });
      idx = lower.indexOf(needle, idx + Math.max(1, needle.length));
    }
  }
  return matches;
}

function normalizeVisualRange(anchor, cursor) {
  if (
    anchor.row < cursor.row ||
    (anchor.row === cursor.row && anchor.col <= cursor.col)
  ) {
    return { start: anchor, end: cursor };
  }
  return { start: cursor, end: anchor };
}

function copyText(text) {
  if (navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(text).catch(() => {});
  }
}

export default function VimViewer({ file, vfs, cwd, onExit, onFileChange }) {
  const [buffer, setBuffer] = useState(file);
  const [cursorRow, setCursorRow] = useState(0);
  const [cursorCol, setCursorCol] = useState(0);
  const [desiredCol, setDesiredCol] = useState(0);
  const [topLine, setTopLine] = useState(0);
  const [leftCol, setLeftCol] = useState(0);

  // Modes: 'normal' | 'visual' | 'visual-line' | 'command' | 'search-fwd' | 'search-bwd'
  const [mode, setMode] = useState('normal');
  const [visualAnchor, setVisualAnchor] = useState(null);
  const [cmdText, setCmdText] = useState('');
  const [pendingKeys, setPendingKeys] = useState('');
  const [countStr, setCountStr] = useState('');
  const [message, setMessage] = useState({
    text: `"${file.filename}" [readonly] ${file.lines.length}L, ${file.byteSize}B`,
    tone: 'muted',
  });

  // Options & search state
  const [showNumbers, setShowNumbers] = useState(true);
  const [relativeNumbers, setRelativeNumbers] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchDir, setSearchDir] = useState(1);
  const [hlSearch, setHlSearch] = useState(true);

  // Measured viewport dimensions
  const [visibleRows, setVisibleRows] = useState(16);
  const [visibleCols, setVisibleCols] = useState(68);

  const containerRef = useRef(null);
  const viewportRef = useRef(null);
  const cmdInputRef = useRef(null);

  const lines = useMemo(
    () => (buffer.lines.length > 0 ? buffer.lines : ['']),
    [buffer.lines],
  );
  const gutterChars = showNumbers
    ? Math.max(3, String(lines.length).length + 1)
    : 0;

  // Focus container on mount and when returning from command/search bar
  useEffect(() => {
    if (mode === 'command' || mode === 'search-fwd' || mode === 'search-bwd') {
      cmdInputRef.current?.focus();
    } else {
      containerRef.current?.focus();
    }
  }, [mode]);

  // Measure exact integer rows/cols available inside viewport
  useLayoutEffect(() => {
    const el = viewportRef.current;
    if (!el) return undefined;

    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      const usableH = Math.max(ROW_HEIGHT * 4, rect.height - 8);
      const rows = Math.max(4, Math.floor(usableH / ROW_HEIGHT));
      const gutterPx = showNumbers ? (gutterChars + 1) * CHAR_WIDTH + 6 : 0;
      const usableW = Math.max(120, rect.width - 16 - gutterPx);
      const cols = Math.max(16, Math.floor(usableW / CHAR_WIDTH));
      setVisibleRows(rows);
      setVisibleCols(cols);
    };

    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, [showNumbers, gutterChars]);

  // Keep cursor visible inside viewport vertically & horizontally
  useLayoutEffect(() => {
    setTopLine((prevTop) => {
      if (cursorRow < prevTop) return cursorRow;
      if (cursorRow >= prevTop + visibleRows) {
        return Math.max(0, cursorRow - visibleRows + 1);
      }
      return prevTop;
    });
  }, [cursorRow, visibleRows]);

  useLayoutEffect(() => {
    setLeftCol((prevLeft) => {
      if (cursorCol < prevLeft) return cursorCol;
      if (cursorCol >= prevLeft + visibleCols) {
        return Math.max(0, cursorCol - visibleCols + 1);
      }
      return prevLeft;
    });
  }, [cursorCol, visibleCols]);

  const matches = useMemo(
    () => (hlSearch && searchQuery ? computeSearchMatches(lines, searchQuery) : []),
    [lines, searchQuery, hlSearch],
  );

  const openBuffer = (nextBuf, statusMsg) => {
    setBuffer(nextBuf);
    setCursorRow(0);
    setCursorCol(0);
    setDesiredCol(0);
    setTopLine(0);
    setLeftCol(0);
    setMode('normal');
    setVisualAnchor(null);
    setPendingKeys('');
    setCountStr('');
    setMessage(
      statusMsg || {
        text: `"${nextBuf.filename}" [readonly] ${nextBuf.lines.length}L, ${nextBuf.byteSize}B`,
        tone: 'muted',
      },
    );
    onFileChange?.(nextBuf.filename);
  };

  const jumpSearch = (query, direction, fromRow = cursorRow, fromCol = cursorCol) => {
    const all = computeSearchMatches(lines, query);
    if (all.length === 0) {
      setMessage({ text: `E486: Pattern not found: ${query}`, tone: 'error' });
      return;
    }

    let target = null;
    let wrapped = false;

    if (direction > 0) {
      target = all.find(
        (m) => m.row > fromRow || (m.row === fromRow && m.start > fromCol),
      );
      if (!target) {
        target = all[0];
        wrapped = true;
      }
    } else {
      for (let i = all.length - 1; i >= 0; i -= 1) {
        const m = all[i];
        if (m.row < fromRow || (m.row === fromRow && m.start < fromCol)) {
          target = m;
          break;
        }
      }
      if (!target) {
        target = all[all.length - 1];
        wrapped = true;
      }
    }

    setCursorRow(target.row);
    setCursorCol(target.start);
    setDesiredCol(target.start);
    setMessage(
      wrapped
        ? {
            text:
              direction > 0
                ? 'search hit BOTTOM, continuing at TOP'
                : 'search hit TOP, continuing at BOTTOM',
            tone: 'claude',
          }
        : {
            text: `${direction > 0 ? '/' : '?'}${query}  [${all.indexOf(target) + 1}/${all.length}]`,
            tone: 'muted',
          },
    );
  };

  const executeExCommand = (raw) => {
    const trimmed = raw.trim();
    setMode('normal');
    setCmdText('');

    if (!trimmed) return;

    // Quit commands
    if (
      trimmed === 'q' ||
      trimmed === 'q!' ||
      trimmed === 'wq' ||
      trimmed === 'wq!' ||
      trimmed === 'x' ||
      trimmed === 'qa' ||
      trimmed === 'qa!'
    ) {
      onExit();
      return;
    }

    // Numeric line jump (e.g. :12)
    if (/^\d+$/.test(trimmed)) {
      const targetRow = Math.min(
        Math.max(0, parseInt(trimmed, 10) - 1),
        lines.length - 1,
      );
      setCursorRow(targetRow);
      setCursorCol(clampCol(lines, targetRow, desiredCol));
      setMessage({ text: '', tone: 'muted' });
      return;
    }

    if (trimmed === 'noh' || trimmed === 'nohlsearch') {
      setHlSearch(false);
      setMessage({ text: '', tone: 'muted' });
      return;
    }

    if (trimmed === 'help' || trimmed === 'h') {
      openBuffer(VIM_HELP_BUFFER, {
        text: 'Vim help buffer · :q to exit or :e README.md to return',
        tone: 'muted',
      });
      return;
    }

    if (trimmed === 'w' || trimmed === 'w!') {
      setMessage({
        text: 'E45: \'readonly\' option is set (archive buffer is read-only)',
        tone: 'error',
      });
      return;
    }

    // :set options
    if (trimmed.startsWith('set ')) {
      const opt = trimmed.slice(4).trim();
      if (opt === 'nu' || opt === 'number') {
        setShowNumbers(true);
        setMessage({ text: '', tone: 'muted' });
        return;
      }
      if (opt === 'nonu' || opt === 'nonumber') {
        setShowNumbers(false);
        setMessage({ text: '', tone: 'muted' });
        return;
      }
      if (opt === 'rnu' || opt === 'relativenumber') {
        setShowNumbers(true);
        setRelativeNumbers(true);
        setMessage({ text: '', tone: 'muted' });
        return;
      }
      if (opt === 'nornu' || opt === 'norelativenumber') {
        setRelativeNumbers(false);
        setMessage({ text: '', tone: 'muted' });
        return;
      }
      setMessage({ text: `E518: Unknown option: ${opt}`, tone: 'error' });
      return;
    }

    // :e <file>
    if (trimmed.startsWith('e ') || trimmed.startsWith('edit ')) {
      const target = trimmed.replace(/^edit?\s+/, '').trim();
      const resolved = vfs.resolvePath(cwd, target);
      const node = vfs.getNode(resolved);
      if (!node) {
        setMessage({
          text: `E484: Can't open file ${target}`,
          tone: 'error',
        });
        return;
      }
      if (node.type === 'dir') {
        setMessage({
          text: `"${target}" is a directory`,
          tone: 'error',
        });
        return;
      }
      const nextBuf = getVimBufferForNode(node);
      if (nextBuf) openBuffer(nextBuf);
      return;
    }

    setMessage({
      text: `E492: Not an editor command: ${trimmed}`,
      tone: 'error',
    });
  };

  const handleCmdSubmit = (e) => {
    e.preventDefault();
    if (mode === 'command') {
      executeExCommand(cmdText);
      return;
    }

    const q = cmdText;
    const dir = mode === 'search-fwd' ? 1 : -1;
    setMode('normal');
    setCmdText('');

    if (!q) return;
    setSearchQuery(q);
    setSearchDir(dir);
    setHlSearch(true);
    jumpSearch(q, dir, cursorRow, cursorCol);
  };

  const handleCmdKeyDown = (e) => {
    e.stopPropagation();
    if (e.key === 'Escape') {
      e.preventDefault();
      setMode('normal');
      setCmdText('');
      return;
    }
    if (e.key === 'Backspace' && cmdText === '') {
      e.preventDefault();
      setMode('normal');
    }
  };

  const yankSelection = () => {
    if (mode === 'visual-line' && visualAnchor) {
      const r1 = Math.min(visualAnchor.row, cursorRow);
      const r2 = Math.max(visualAnchor.row, cursorRow);
      const text = lines.slice(r1, r2 + 1).join('\n');
      copyText(text);
      const count = r2 - r1 + 1;
      setMode('normal');
      setVisualAnchor(null);
      setMessage({
        text: `${count} line${count === 1 ? '' : 's'} yanked`,
        tone: 'muted',
      });
      return;
    }

    if (mode === 'visual' && visualAnchor) {
      const { start, end } = normalizeVisualRange(visualAnchor, {
        row: cursorRow,
        col: cursorCol,
      });
      let text;
      if (start.row === end.row) {
        text = (lines[start.row] || '').slice(start.col, end.col + 1);
      } else {
        const parts = [
          (lines[start.row] || '').slice(start.col),
          ...lines.slice(start.row + 1, end.row),
          (lines[end.row] || '').slice(0, end.col + 1),
        ];
        text = parts.join('\n');
      }
      copyText(text);
      setMode('normal');
      setVisualAnchor(null);
      setMessage({ text: 'selection yanked', tone: 'muted' });
    }
  };

  const handleKeyDown = (e) => {
    if (mode === 'command' || mode === 'search-fwd' || mode === 'search-bwd') {
      return;
    }

    // Never let Escape bubble up and close the floating terminal window
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      setMode('normal');
      setVisualAnchor(null);
      setPendingKeys('');
      setCountStr('');
      setMessage({ text: '', tone: 'muted' });
      return;
    }

    if (e.metaKey || e.altKey) return;

    const count = countStr ? Math.max(1, parseInt(countStr, 10)) : 1;

    // Ctrl shortcuts
    if (e.ctrlKey) {
      const k = e.key.toLowerCase();
      if (k === 'd' || k === 'u' || k === 'f' || k === 'b') {
        e.preventDefault();
        const step =
          k === 'd' || k === 'u'
            ? Math.max(1, Math.floor(visibleRows / 2))
            : Math.max(1, visibleRows - 2);
        const delta = k === 'd' || k === 'f' ? step : -step;
        const nextRow = Math.min(
          Math.max(0, cursorRow + delta),
          lines.length - 1,
        );
        setCursorRow(nextRow);
        setCursorCol(clampCol(lines, nextRow, desiredCol));
        setTopLine((prev) =>
          Math.min(
            Math.max(0, prev + delta),
            Math.max(0, lines.length - visibleRows),
          ),
        );
        setPendingKeys('');
        setCountStr('');
        return;
      }
      if (k === 'c') {
        e.preventDefault();
        setMode('normal');
        setVisualAnchor(null);
        setPendingKeys('');
        setCountStr('');
        setMessage({
          text: 'Type  :q<Enter>  to exit Vim',
          tone: 'muted',
        });
        return;
      }
      return;
    }

    const key = e.key;

    // Ignore bare modifier keys
    if (
      key === 'Shift' ||
      key === 'Control' ||
      key === 'CapsLock' ||
      key === 'Tab'
    ) {
      return;
    }

    e.preventDefault();

    // Pending two-key sequences (g*, z*, Z*, y*)
    if (pendingKeys) {
      const combo = pendingKeys + key;
      setPendingKeys('');
      setCountStr('');

      if (combo === 'gg') {
        const target = countStr
          ? Math.min(Math.max(0, count - 1), lines.length - 1)
          : 0;
        setCursorRow(target);
        setCursorCol(clampCol(lines, target, desiredCol));
        return;
      }
      if (combo === 'zz') {
        setTopLine(Math.max(0, cursorRow - Math.floor(visibleRows / 2)));
        return;
      }
      if (combo === 'zt') {
        setTopLine(cursorRow);
        return;
      }
      if (combo === 'zb') {
        setTopLine(Math.max(0, cursorRow - visibleRows + 1));
        return;
      }
      if (combo === 'ZZ' || combo === 'ZQ') {
        onExit();
        return;
      }
      if (combo === 'yy') {
        const endRow = Math.min(lines.length - 1, cursorRow + count - 1);
        copyText(lines.slice(cursorRow, endRow + 1).join('\n'));
        const n = endRow - cursorRow + 1;
        setMessage({
          text: `${n} line${n === 1 ? '' : 's'} yanked`,
          tone: 'muted',
        });
        return;
      }
      return;
    }

    // Numeric count prefix (1-9 always, 0 if count already started)
    if (/^[1-9]$/.test(key) || (key === '0' && countStr.length > 0)) {
      setCountStr((prev) => (prev.length < 4 ? prev + key : prev));
      return;
    }

    // Start two-key prefixes
    if (key === 'g' || key === 'z' || key === 'Z') {
      setPendingKeys(key);
      return;
    }
    if (key === 'y') {
      if (mode === 'visual' || mode === 'visual-line') {
        yankSelection();
      } else {
        setPendingKeys('y');
      }
      return;
    }

    // Clear count once consumed
    setCountStr('');

    // Ex command / search entry
    if (key === ':') {
      setMode('command');
      setCmdText('');
      return;
    }
    if (key === '/') {
      setMode('search-fwd');
      setCmdText('');
      return;
    }
    if (key === '?') {
      setMode('search-bwd');
      setCmdText('');
      return;
    }

    // Visual modes
    if (key === 'v') {
      if (mode === 'visual') {
        setMode('normal');
        setVisualAnchor(null);
        setMessage({ text: '', tone: 'muted' });
      } else {
        setMode('visual');
        setVisualAnchor({ row: cursorRow, col: cursorCol });
        setMessage({ text: '-- VISUAL --', tone: 'header' });
      }
      return;
    }
    if (key === 'V') {
      if (mode === 'visual-line') {
        setMode('normal');
        setVisualAnchor(null);
        setMessage({ text: '', tone: 'muted' });
      } else {
        setMode('visual-line');
        setVisualAnchor({ row: cursorRow, col: cursorCol });
        setMessage({ text: '-- VISUAL LINE --', tone: 'header' });
      }
      return;
    }

    // Basic vertical & horizontal movement
    if (key === 'j' || key === 'ArrowDown' || key === 'Enter') {
      const nextRow = Math.min(lines.length - 1, cursorRow + count);
      setCursorRow(nextRow);
      setCursorCol(clampCol(lines, nextRow, desiredCol));
      return;
    }
    if (key === 'k' || key === 'ArrowUp') {
      const nextRow = Math.max(0, cursorRow - count);
      setCursorRow(nextRow);
      setCursorCol(clampCol(lines, nextRow, desiredCol));
      return;
    }
    if (key === 'h' || key === 'ArrowLeft' || key === 'Backspace') {
      const nextCol = clampCol(lines, cursorRow, cursorCol - count);
      setCursorCol(nextCol);
      setDesiredCol(nextCol);
      return;
    }
    if (key === 'l' || key === 'ArrowRight' || key === ' ') {
      const nextCol = clampCol(lines, cursorRow, cursorCol + count);
      setCursorCol(nextCol);
      setDesiredCol(nextCol);
      return;
    }

    // Line-edge motions
    if (key === '0' || key === 'Home') {
      setCursorCol(0);
      setDesiredCol(0);
      return;
    }
    if (key === '^') {
      const line = lines[cursorRow] || '';
      const firstNonBlank = line.search(/\S/);
      const nextCol = firstNonBlank === -1 ? 0 : firstNonBlank;
      setCursorCol(nextCol);
      setDesiredCol(nextCol);
      return;
    }
    if (key === '$' || key === 'End') {
      const lastCol = clampCol(
        lines,
        cursorRow,
        (lines[cursorRow]?.length ?? 1) - 1,
      );
      setCursorCol(lastCol);
      setDesiredCol(9999);
      return;
    }

    // Word motions
    if (key === 'w') {
      let pos = { row: cursorRow, col: cursorCol };
      for (let i = 0; i < count; i += 1) {
        pos = moveWordForward(lines, pos.row, pos.col);
      }
      setCursorRow(pos.row);
      setCursorCol(pos.col);
      setDesiredCol(pos.col);
      return;
    }
    if (key === 'b') {
      let pos = { row: cursorRow, col: cursorCol };
      for (let i = 0; i < count; i += 1) {
        pos = moveWordBackward(lines, pos.row, pos.col);
      }
      setCursorRow(pos.row);
      setCursorCol(pos.col);
      setDesiredCol(pos.col);
      return;
    }
    if (key === 'e') {
      let pos = { row: cursorRow, col: cursorCol };
      for (let i = 0; i < count; i += 1) {
        pos = moveWordEnd(lines, pos.row, pos.col);
      }
      setCursorRow(pos.row);
      setCursorCol(pos.col);
      setDesiredCol(pos.col);
      return;
    }

    // Document & viewport jumps
    if (key === 'G') {
      const targetRow = countStr
        ? Math.min(Math.max(0, count - 1), lines.length - 1)
        : lines.length - 1;
      setCursorRow(targetRow);
      setCursorCol(clampCol(lines, targetRow, desiredCol));
      return;
    }
    if (key === 'H') {
      const targetRow = Math.min(lines.length - 1, topLine);
      setCursorRow(targetRow);
      setCursorCol(clampCol(lines, targetRow, desiredCol));
      return;
    }
    if (key === 'M') {
      const mid = Math.min(
        lines.length - 1,
        topLine + Math.floor(Math.min(visibleRows, lines.length - topLine) / 2),
      );
      setCursorRow(mid);
      setCursorCol(clampCol(lines, mid, desiredCol));
      return;
    }
    if (key === 'L') {
      const targetRow = Math.min(lines.length - 1, topLine + visibleRows - 1);
      setCursorRow(targetRow);
      setCursorCol(clampCol(lines, targetRow, desiredCol));
      return;
    }
    if (key === '%') {
      const match = findMatchingBracket(lines, cursorRow, cursorCol);
      if (match) {
        setCursorRow(match.row);
        setCursorCol(match.col);
        setDesiredCol(match.col);
      }
      return;
    }

    // Search repeat & word search
    if (key === 'n' && searchQuery) {
      setHlSearch(true);
      jumpSearch(searchQuery, searchDir);
      return;
    }
    if (key === 'N' && searchQuery) {
      setHlSearch(true);
      jumpSearch(searchQuery, -searchDir);
      return;
    }
    if (key === '*') {
      const word = getWordUnderCursor(lines[cursorRow] || '', cursorCol);
      if (word) {
        setSearchQuery(word);
        setSearchDir(1);
        setHlSearch(true);
        jumpSearch(word, 1);
      }
      return;
    }

    // Read-only edit guards (authentic Vim feedback)
    if (['i', 'I', 'a', 'A', 'o', 'O', 'c', 'C', 'd', 'D', 'x', 'r', 's', 'p', 'u'].includes(key)) {
      setMessage({
        text: "W10: Warning: Changing a readonly file (use :q to exit)",
        tone: 'error',
      });
    }
  };

  const handleWheel = (e) => {
    const delta = e.deltaY > 0 ? 3 : -3;
    setTopLine((prev) =>
      Math.min(
        Math.max(0, prev + delta),
        Math.max(0, lines.length - visibleRows),
      ),
    );
  };

  // Compute scroll percentage indicator (Top / Bot / All / XX%)
  const scrollBadge = (() => {
    if (lines.length <= visibleRows) return 'All';
    if (topLine === 0) return 'Top';
    if (topLine + visibleRows >= lines.length) return 'Bot';
    const pct = Math.round((topLine / (lines.length - visibleRows)) * 100);
    return `${pct}%`;
  })();

  const modeBadge =
    mode === 'visual'
      ? 'VISUAL'
      : mode === 'visual-line'
        ? 'V-LINE'
        : mode === 'command'
          ? 'COMMAND'
          : mode === 'search-fwd' || mode === 'search-bwd'
            ? 'SEARCH'
            : 'NORMAL';

  const visualRange =
    (mode === 'visual' || mode === 'visual-line') && visualAnchor
      ? normalizeVisualRange(visualAnchor, { row: cursorRow, col: cursorCol })
      : null;

  const isCharSelected = (rowIdx, colIdx) => {
    if (!visualRange) return false;
    if (mode === 'visual-line') {
      return rowIdx >= visualRange.start.row && rowIdx <= visualRange.end.row;
    }
    if (rowIdx < visualRange.start.row || rowIdx > visualRange.end.row) {
      return false;
    }
    if (rowIdx === visualRange.start.row && colIdx < visualRange.start.col) {
      return false;
    }
    if (rowIdx === visualRange.end.row && colIdx > visualRange.end.col) {
      return false;
    }
    return true;
  };

  const isCharMatched = (rowIdx, colIdx) =>
    matches.some(
      (m) => m.row === rowIdx && colIdx >= m.start && colIdx < m.end,
    );

  const renderLineContent = (lineText, rowIdx) => {
    const isCursorLine = rowIdx === cursorRow;
    const slice = lineText.slice(leftCol, leftCol + visibleCols + 2);
    const displayLen = Math.max(
      slice.length,
      isCursorLine && cursorCol >= leftCol ? cursorCol - leftCol + 1 : 0,
    );

    const isHeaderLine =
      (buffer.kind === 'csv' && rowIdx === 0) ||
      lineText.startsWith('# ');

    const isMetaKeyLine =
      buffer.kind === 'entry' &&
      /^(Role|Org|Date|Status|Category|Tags|URL):/.test(lineText);

    const cells = [];
    for (let i = 0; i < displayLen; i += 1) {
      const actualCol = leftCol + i;
      const ch = lineText[actualCol] ?? ' ';
      const isCursor =
        isCursorLine &&
        actualCol === cursorCol &&
        mode !== 'command' &&
        mode !== 'search-fwd' &&
        mode !== 'search-bwd';
      const selected = isCharSelected(rowIdx, actualCol);
      const matched = isCharMatched(rowIdx, actualCol);

      let cls = isHeaderLine
        ? 'term-header font-semibold'
        : isMetaKeyLine && actualCol < 10
          ? 'term-accent'
          : 'term-default';

      if (isCursor) {
        cls = 'vim-cursor';
      } else if (selected) {
        cls = 'vim-visual';
      } else if (matched) {
        cls = 'vim-match';
      }

      cells.push(
        <span key={i} className={cls}>
          {ch}
        </span>,
      );
    }

    if (cells.length === 0) {
      return <span className="term-default">&nbsp;</span>;
    }
    return cells;
  };

  const rowsToRender = [];
  for (let i = 0; i < visibleRows; i += 1) {
    const lineIdx = topLine + i;
    if (lineIdx < lines.length) {
      const isActive = lineIdx === cursorRow;
      const lineNum = relativeNumbers
        ? isActive
          ? lineIdx + 1
          : Math.abs(lineIdx - cursorRow)
        : lineIdx + 1;

      rowsToRender.push(
        <div
          key={`row-${i}`}
          onClick={() => {
            setCursorRow(lineIdx);
            setCursorCol(clampCol(lines, lineIdx, cursorCol));
            containerRef.current?.focus();
          }}
          className={`flex items-center h-5 leading-5 whitespace-pre overflow-hidden ${
            isActive ? 'vim-cursorline' : ''
          }`}
        >
          {showNumbers && (
            <span
              style={{ width: `${gutterChars}ch` }}
              className={`shrink-0 text-right pr-2 select-none ${
                isActive ? 'vim-linenr-active' : 'vim-linenr'
              }`}
            >
              {lineNum}
            </span>
          )}
          <span className="flex-1 min-w-0 overflow-hidden">
            {renderLineContent(lines[lineIdx], lineIdx)}
          </span>
        </div>,
      );
    } else {
      rowsToRender.push(
        <div
          key={`tilde-${i}`}
          className="flex items-center h-5 leading-5 whitespace-pre select-none"
        >
          <span className="term-accent">~</span>
        </div>,
      );
    }
  }

  return (
    <div
      ref={containerRef}
      tabIndex={0}
      onKeyDown={handleKeyDown}
      onClick={() => {
        if (
          mode !== 'command' &&
          mode !== 'search-fwd' &&
          mode !== 'search-bwd'
        ) {
          containerRef.current?.focus();
        }
      }}
      className="flex-1 flex flex-col min-h-0 outline-none select-none cursor-default"
    >
      {/* Vim buffer viewport */}
      <div
        ref={viewportRef}
        onWheel={handleWheel}
        className="flex-1 overflow-hidden px-2 pt-1.5"
      >
        {rowsToRender}
      </div>

      {/* Classic Vim statusline */}
      <div className="vim-statusline h-5 px-3 shrink-0 flex items-center justify-between text-[12px] leading-5">
        <div className="flex items-center gap-2 min-w-0">
          <span className="vim-mode-badge font-semibold">{modeBadge}</span>
          <span className="term-default truncate">{buffer.filename}</span>
          <span className="term-muted shrink-0">[readonly]</span>
        </div>
        <div className="flex items-center gap-3 shrink-0 term-muted">
          {(countStr || pendingKeys) && (
            <span className="term-header">
              {countStr}
              {pendingKeys}
            </span>
          )}
          <span>
            {cursorRow + 1},{cursorCol + 1}
          </span>
          <span className="w-7 text-right">{scrollBadge}</span>
        </div>
      </div>

      {/* Bottom Ex command / search / message bar */}
      <div className="h-5 px-3 shrink-0 flex items-center leading-5">
        {mode === 'command' || mode === 'search-fwd' || mode === 'search-bwd' ? (
          <form
            onSubmit={handleCmdSubmit}
            className="flex items-center w-full h-5 leading-5"
          >
            <span className="term-default select-none shrink-0">
              {mode === 'command' ? ':' : mode === 'search-fwd' ? '/' : '?'}
            </span>
            <input
              ref={cmdInputRef}
              type="text"
              value={cmdText}
              onChange={(e) => setCmdText(e.target.value)}
              onKeyDown={handleCmdKeyDown}
              autoCapitalize="none"
              autoCorrect="off"
              autoComplete="off"
              spellCheck={false}
              aria-label="Vim command line"
              className="term-input block flex-1 min-w-0 appearance-none bg-transparent border-0 outline-none p-0 m-0 font-mono text-[13px] leading-5 h-5"
            />
          </form>
        ) : (
          <span
            className={`truncate text-[12px] leading-5 ${
              message.tone === 'error'
                ? 'term-error'
                : message.tone === 'header'
                  ? 'term-header font-semibold'
                  : message.tone === 'claude'
                    ? 'term-claude'
                    : 'term-muted'
            }`}
          >
            {message.text}
          </span>
        )}
      </div>
    </div>
  );
}

VimViewer.propTypes = {
  file: PropTypes.shape({
    filename: PropTypes.string.isRequired,
    path: PropTypes.string.isRequired,
    kind: PropTypes.string,
    lines: PropTypes.arrayOf(PropTypes.string).isRequired,
    byteSize: PropTypes.number.isRequired,
  }).isRequired,
  vfs: PropTypes.object.isRequired,
  cwd: PropTypes.string.isRequired,
  onExit: PropTypes.func.isRequired,
  onFileChange: PropTypes.func,
};
