import contributionsRaw from '../data/contributions.csv?raw';

/**
 * RFC-4180 compliant CSV parser (handles quoted values, embedded commas, escaped quotes).
 */
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(field.trim());
      rows.push(row);
      row = [];
      field = '';
      i += 1;
    } else if (ch === '\n' || ch === '\r') {
      row.push(field.trim());
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    rows.push(row);
  }

  if (rows.length < 2) return [];

  const headers = rows[0];
  return rows
    .slice(1)
    .filter((r) => r.some((cell) => cell.length > 0))
    .map((r) => {
      const obj = {};
      headers.forEach((h, idx) => {
        obj[h] = r[idx] ?? '';
      });
      return obj;
    });
}

function buildVfs() {
  const entries = parseCsv(contributionsRaw);
  const byCategory = {};

  for (const entry of entries) {
    const cat = (entry.category || 'misc').toLowerCase();
    if (!byCategory[cat]) byCategory[cat] = [];
    byCategory[cat].push(entry);
  }

  const categories = Object.keys(byCategory);

  const readmeLines = [
    '# aaron@ubuntu:~/portfolio',
    '',
    'Full archive of work, projects, hackathons, and unlisted side quests.',
    'Everything here is generated directly from contributions.csv.',
    '',
    'Quick start:',
    '  ls                       list folders & files',
    '  tree                     view the whole archive at once',
    '  cd projects && ls        browse a folder',
    '  cat projects/oriyomi.txt inspect an entry',
    '  cat contributions.csv    view the master table',
    '  grep python              search across every entry',
    '  claude "who is aaron?"   ask the interactive assistant a question',
    '  theme ghostty            switch terminal theme (ubuntu | ghostty)',
  ];

  function resolvePath(cwd, target = '') {
    const cleaned = target.trim();
    if (!cleaned) return cwd || '~';
    if (cleaned === '~' || cleaned === '/') return '~';

    let parts;
    if (cleaned.startsWith('~/')) {
      parts = cleaned.slice(2).split('/');
    } else if (cleaned.startsWith('/')) {
      parts = cleaned.slice(1).split('/');
    } else {
      const base = cwd === '~' ? [] : cwd.slice(2).split('/');
      parts = [...base, ...cleaned.split('/')];
    }

    const stack = [];
    for (const part of parts) {
      if (!part || part === '.') continue;
      if (part === '..') {
        stack.pop();
      } else {
        stack.push(part);
      }
    }

    return stack.length === 0 ? '~' : `~/${stack.join('/')}`;
  }

  function getNode(path) {
    if (path === '~') {
      return {
        type: 'dir',
        path: '~',
        children: [
          { name: 'README.md', type: 'file' },
          { name: 'contributions.csv', type: 'file' },
          ...categories.map((cat) => ({ name: cat, type: 'dir' })),
        ],
      };
    }

    const rel = path.startsWith('~/') ? path.slice(2) : path;
    const segments = rel.split('/').filter(Boolean);

    if (segments.length === 1) {
      const name = segments[0];
      if (name === 'README.md') {
        return { type: 'file', path, kind: 'readme', lines: readmeLines };
      }
      if (name === 'contributions.csv') {
        return {
          type: 'file',
          path,
          kind: 'csv',
          entries,
          raw: contributionsRaw.trim(),
        };
      }
      if (byCategory[name]) {
        return {
          type: 'dir',
          path: `~/${name}`,
          children: byCategory[name].map((entry) => ({
            name: `${entry.slug}.txt`,
            type: 'file',
            entry,
          })),
        };
      }
      return null;
    }

    if (segments.length === 2) {
      const [cat, filename] = segments;
      if (!byCategory[cat]) return null;
      const slug = filename.endsWith('.txt')
        ? filename.slice(0, -4)
        : filename;
      const match = byCategory[cat].find((e) => e.slug === slug);
      if (match) {
        return {
          type: 'file',
          path: `~/${cat}/${match.slug}.txt`,
          kind: 'entry',
          entry: match,
        };
      }
    }

    return null;
  }

  return {
    entries,
    categories,
    byCategory,
    rawCsv: contributionsRaw.trim(),
    resolvePath,
    getNode,
  };
}

export const vfs = buildVfs();

function truncate(str, max) {
  if (!str) return '';
  return str.length > max ? `${str.slice(0, max - 1)}…` : str;
}

export function formatCsvTable(entries) {
  const cols = [
    { key: 'category', label: 'CATEGORY', width: 12 },
    { key: 'slug', label: 'SLUG', width: 20 },
    { key: 'title', label: 'TITLE', width: 24 },
    { key: 'date', label: 'DATE', width: 14 },
    { key: 'status', label: 'STATUS', width: 11 },
  ];

  const header = cols.map((c) => c.label.padEnd(c.width)).join('  ');
  const divider = cols.map((c) => '─'.repeat(c.width)).join('  ');
  const rows = entries.map((e) =>
    cols
      .map((c) => truncate(e[c.key] || '—', c.width).padEnd(c.width))
      .join('  '),
  );

  return [header, divider, ...rows];
}

export function formatEntryLines(entry) {
  const lines = [
    {
      segments: [
        { text: entry.title, tone: 'header' },
        ...(entry.status
          ? [{ text: `  [${entry.status}]`, tone: 'green' }]
          : []),
      ],
    },
    {
      text: `${entry.role || 'Contributor'}${entry.org ? ` @ ${entry.org}` : ''}  ·  ${entry.date || 'n/a'}`,
      tone: 'muted',
    },
  ];

  if (entry.tags) {
    const formattedTags = entry.tags
      .split(';')
      .map((t) => t.trim())
      .filter(Boolean)
      .join(' · ');
    lines.push({ text: `tags: ${formattedTags}`, tone: 'accent' });
  }

  if (entry.url) {
    lines.push({
      segments: [
        { text: 'link: ', tone: 'muted' },
        { text: entry.url, tone: 'accent', href: entry.url },
      ],
    });
  }

  if (entry.summary) {
    lines.push({ text: '' });
    lines.push({ text: entry.summary, tone: 'default' });
  }

  return lines;
}

/**
 * Returns plain text lines + metadata for opening any VFS file node inside VimViewer.
 */
export function getVimBufferForNode(node) {
  if (!node || node.type !== 'file') return null;

  const filename = node.path.split('/').pop() || node.path;
  let lines;

  if (node.kind === 'readme') {
    lines = [...node.lines];
  } else if (node.kind === 'csv') {
    lines = node.raw.split('\n');
  } else if (node.kind === 'entry' && node.entry) {
    const e = node.entry;
    lines = [
      `# ${e.title}`,
      '',
      `Role:     ${e.role || 'Contributor'}`,
      `Org:      ${e.org || '—'}`,
      `Date:     ${e.date || '—'}`,
      `Status:   ${e.status || '—'}`,
      `Category: ${e.category || '—'}`,
    ];
    if (e.tags) {
      lines.push(
        `Tags:     ${e.tags
          .split(';')
          .map((t) => t.trim())
          .filter(Boolean)
          .join(', ')}`,
      );
    }
    if (e.url) {
      lines.push(`URL:      ${e.url}`);
    }
    if (e.summary) {
      lines.push('', '---', '', e.summary);
    }
  } else {
    lines = [''];
  }

  const byteSize = new TextEncoder().encode(lines.join('\n')).length;
  return {
    filename,
    path: node.path,
    kind: node.kind,
    lines,
    byteSize,
  };
}
