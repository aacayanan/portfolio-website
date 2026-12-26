import {
  formatCsvTable,
  formatEntryLines,
  getVimBufferForNode,
} from './terminalFs';

const COMMANDS = [
  'help',
  'ls',
  'cd',
  'pwd',
  'cat',
  'vim',
  'nvim',
  'vi',
  'tree',
  'grep',
  'open',
  'claude',
  'theme',
  'whoami',
  'clear',
  'exit',
];

const CLAUDE_RESPONSES = [
  {
    match: /(who|aaron|about|bio|intro)/i,
    reply:
      'Aaron Justin Cayanan — software engineer in San Diego, CA. Builds full-stack apps, AI agent loops, and occasionally gives robots emote wheels. Frequently seen attached to a terminal.',
  },
  {
    match: /(hire|job|recruiter|resume|intern|work|role)/i,
    reply:
      'Strong signal: ships end-to-end (Next.js/React, FastAPI/Python, Postgres, Docker), writes clean code, and has trained LLMs before coding agents were cool. Try `cd experience && ls` or email aaroncayanan02@gmail.com.',
  },
  {
    match: /(cat|kimber|pet)/i,
    reply:
      'Kimber is the senior supervisor. Zero lines of code shipped, 100% approval rating. Hover "cat" in the hero section for photographic evidence.',
  },
  {
    match: /(tennis|sport|wimbledon)/i,
    reply:
      'Active tennis player. Footwork is still better than most CSS grid layouts. Hover "tennis" in the hero section if you missed it.',
  },
  {
    match: /(oriyomi|read|pdf|tts)/i,
    reply:
      'oriyomi ("ori — to fold, yomi — to read") turns PDFs, DOCX, and Markdown into synchronized neural audio with sentence highlighting. Run `open oriyomi` to check it out.',
  },
  {
    match: /(ouroboros|agent|hackathon|qa)/i,
    reply:
      'Built at DiamondHacks 2026 @ UCSD: three parallel BrowserUse agents hunt visual bugs in a live app while Claude Code patches them per-route in a closed loop. Somehow nobody rebelled. Run `cat hackathons/ouroboros.txt`.',
  },
  {
    match: /(stack|tool|setup|uses|ghostty|starship|ubuntu|wsl|terminal)/i,
    reply:
      'Ghostty + Starship on macOS, Ubuntu on WSL at work, and Claude Code on speed dial. Check the `uses` tab under Skills on the main page—or run `theme ghostty` / `theme ubuntu` right here.',
  },
  {
    match: /(secret|hidden|easter|csv|archive|unlisted)/i,
    reply:
      'You found the backstage pass. Everything in this filesystem comes straight from `contributions.csv`—including side quests that never make the 1-page resume. Try `tree` or `cat contributions.csv`.',
  },
  {
    match: /(hi|hello|hey|sup|yo)/i,
    reply:
      'Ni-Howdy. I am definitely a totally real local CLI agent and not a carefully curated list of deadpan strings. Try `tree` or `claude "should we hire aaron?"`.',
  },
];

const CLAUDE_FALLBACKS = [
  'Thinking... concluded that you should probably run `tree` or `cat contributions.csv` and judge for yourself.',
  'I checked the repo and confirmed Aaron is probably in another terminal tab right now. Try `grep python` or `ls projects`.',
  'No tokens were harmed in answering this prompt. Try asking `claude "who is aaron?"`, `claude "tell me about kimber"`, or `claude "should we hire him?"`.',
  'Interesting prompt. My context window is currently 100% Aaron trivia—try `claude "oriyomi"`, `claude "stack"`, or `ls`.',
];

const CLAUDE_SLASH_COMMANDS = [
  '/help',
  '/clear',
  '/status',
  '/cost',
  '/model',
  '/exit',
];

export function getClaudeAutocomplete(input) {
  const trimmed = input.trim();
  if (!trimmed.startsWith('/')) return null;
  const matches = CLAUDE_SLASH_COMMANDS.filter((c) =>
    c.startsWith(trimmed.toLowerCase()),
  );
  return matches.length === 1 ? matches[0] : null;
}

export function runClaudePrompt(rawPrompt) {
  const prompt = rawPrompt.trim();
  if (!prompt) return { lines: [] };

  const lower = prompt.toLowerCase();

  if (lower === '/exit' || lower === '/quit' || lower === 'exit' || lower === 'quit') {
    return { exitClaude: true, lines: [] };
  }

  if (lower === '/clear') {
    return { clearClaude: true, lines: [] };
  }

  if (lower === '/help') {
    return {
      lines: [
        { text: 'Claude Code commands:', tone: 'header' },
        { text: '  /help     show commands & example prompts', tone: 'muted' },
        { text: '  /status   current session & router info', tone: 'muted' },
        { text: '  /cost     token & API billing summary', tone: 'muted' },
        { text: '  /clear    clear conversation history', tone: 'muted' },
        { text: '  /exit     return to shell (or press Ctrl+C)', tone: 'muted' },
        { text: '' },
        {
          text: 'Try asking: "who is aaron?", "should we hire him?", "tell me about oriyomi", "stack", or "kimber".',
          tone: 'muted',
        },
      ],
    };
  }

  if (lower === '/cost') {
    return {
      lines: [
        {
          text: 'Total cost:            $0.00',
          tone: 'muted',
        },
        {
          text: 'Total tokens:          0 input, 0 output (100% locally artisanal deadpan strings)',
          tone: 'muted',
        },
      ],
    };
  }

  if (lower === '/status') {
    return {
      lines: [
        { text: 'Claude Code v2.1.352', tone: 'header' },
        { text: '  cwd:        ~/Code/portfolio-website', tone: 'muted' },
        { text: '  router:     openrouter/auto (high effort)', tone: 'muted' },
        { text: '  supervisor: Kimber (cat, asleep on desk)', tone: 'muted' },
      ],
    };
  }

  if (lower === '/model') {
    return {
      lines: [
        {
          text: 'Active model: Router: openrouter/auto with high effort (pinned to Aaron-trivia weights).',
          tone: 'muted',
        },
      ],
    };
  }

  const matched = CLAUDE_RESPONSES.find((item) => item.match.test(prompt));
  const answer = matched
    ? matched.reply
    : CLAUDE_FALLBACKS[prompt.length % CLAUDE_FALLBACKS.length];

  return {
    lines: [
      {
        segments: [
          { text: '⏺ ', tone: 'claude' },
          { text: answer, tone: 'default' },
        ],
      },
    ],
  };
}

function tokenize(input) {
  const tokens = [];
  let current = '';
  let quote = null;

  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    if (quote) {
      if (ch === quote) {
        quote = null;
      } else {
        current += ch;
      }
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (/\s/.test(ch)) {
      if (current) {
        tokens.push(current);
        current = '';
      }
    } else {
      current += ch;
    }
  }
  if (current) tokens.push(current);
  return tokens;
}

function runGrep(query, vfs) {
  if (!query) {
    return [{ text: 'usage: grep <query>', tone: 'error' }];
  }
  const needle = query.toLowerCase();
  const matches = vfs.entries.filter((e) =>
    [e.category, e.slug, e.title, e.role, e.org, e.date, e.tags, e.summary]
      .join(' ')
      .toLowerCase()
      .includes(needle),
  );

  if (matches.length === 0) {
    return [{ text: `grep: no matches for "${query}"`, tone: 'muted' }];
  }

  return [
    {
      text: `Found ${matches.length} match${matches.length === 1 ? '' : 'es'} for "${query}":`,
      tone: 'muted',
    },
    ...matches.map((m) => ({
      segments: [
        { text: `${m.category}/${m.slug}.txt`, tone: 'accent' },
        { text: `  —  ${m.title}`, tone: 'default' },
        ...(m.date ? [{ text: ` (${m.date})`, tone: 'muted' }] : []),
      ],
    })),
  ];
}

function runSingleCommand(rawSegment, state, vfs) {
  const tokens = tokenize(rawSegment);
  if (tokens.length === 0) return { lines: [] };

  const [cmd, ...args] = tokens;
  const lowerCmd = cmd.toLowerCase();

  switch (lowerCmd) {
    case 'help':
      return {
        lines: [
          { text: 'Available commands:', tone: 'header' },
          { text: '  ls [path]             list directories and files' },
          { text: '  cd <dir>              change directory (cd .., cd ~)' },
          { text: '  pwd                   print working directory' },
          { text: '  cat [--raw] <file>    read file or contributions.csv table' },
          { text: '  vim <file>            open file in Vim viewer (nvim/vi also work)' },
          { text: '  tree                  show full archive tree' },
          { text: '  grep <query>          search across all contributions' },
          { text: '  open <file|slug>      open an entry URL in a new tab' },
          { text: '  claude [prompt]       open interactive AI assistant (optional prompt)' },
          { text: '  theme [ubuntu|ghostty] switch terminal color scheme' },
          { text: '  whoami                short bio' },
          { text: '  clear                 clear terminal output' },
          { text: '  exit                  close terminal window' },
        ],
      };

    case 'pwd':
      return { lines: [{ text: state.cwd }] };

    case 'whoami':
      return {
        lines: [
          {
            text: 'aaron — software engineer in San Diego, CA. cat owner, tennis player, terminal dweller.',
          },
        ],
      };

    case 'clear':
      return { clear: true, lines: [] };

    case 'exit':
      return { close: true, lines: [] };

    case 'theme': {
      const target = args[0]?.toLowerCase();
      if (!target) {
        return {
          lines: [
            {
              text: `current theme: ${state.theme}  (usage: theme ubuntu | theme ghostty)`,
              tone: 'muted',
            },
          ],
        };
      }
      if (target !== 'ubuntu' && target !== 'ghostty') {
        return {
          lines: [
            {
              text: `theme: unknown theme "${target}". choose "ubuntu" or "ghostty".`,
              tone: 'error',
            },
          ],
        };
      }
      return {
        theme: target,
        lines: [{ text: `switched theme to ${target}`, tone: 'green' }],
      };
    }

    case 'ls': {
      const flags = args.filter((a) => a.startsWith('-'));
      const pathArg = args.find((a) => !a.startsWith('-')) || '';
      const longMode = flags.some((f) => f.includes('l'));
      const resolved = vfs.resolvePath(state.cwd, pathArg);
      const node = vfs.getNode(resolved);

      if (!node) {
        return {
          lines: [
            {
              text: `ls: cannot access '${pathArg}': No such file or directory`,
              tone: 'error',
            },
          ],
        };
      }

      if (node.type === 'file') {
        return { lines: [{ text: node.path.split('/').pop() }] };
      }

      if (longMode) {
        return {
          lines: node.children.map((child) => {
            if (child.type === 'dir') {
              const count = vfs.byCategory[child.name]?.length ?? 0;
              return {
                segments: [
                  { text: 'drwxr-xr-x  ', tone: 'muted' },
                  { text: `${child.name}/`.padEnd(18), tone: 'accent' },
                  { text: `${count} entries`, tone: 'muted' },
                ],
              };
            }
            const meta = child.entry
              ? `${child.entry.date || ''}  ${child.entry.title}`
              : child.name === 'contributions.csv'
                ? `${vfs.entries.length} rows`
                : 'archive guide';
            return {
              segments: [
                { text: '-rw-r--r--  ', tone: 'muted' },
                { text: child.name.padEnd(24), tone: 'default' },
                { text: meta, tone: 'muted' },
              ],
            };
          }),
        };
      }

      const segments = [];
      node.children.forEach((child, idx) => {
        if (idx > 0) segments.push({ text: '   ' });
        segments.push({
          text: child.type === 'dir' ? `${child.name}/` : child.name,
          tone: child.type === 'dir' ? 'accent' : 'default',
        });
      });
      return { lines: [{ segments }] };
    }

    case 'cd': {
      const target = args[0] || '~';
      const resolved = vfs.resolvePath(state.cwd, target);
      const node = vfs.getNode(resolved);

      if (!node) {
        return {
          lines: [
            {
              text: `cd: ${target}: No such file or directory`,
              tone: 'error',
            },
          ],
        };
      }
      if (node.type !== 'dir') {
        return {
          lines: [{ text: `cd: ${target}: Not a directory`, tone: 'error' }],
        };
      }
      return { cwd: resolved, lines: [] };
    }

    case 'cat': {
      const rawFlag = args.includes('--raw') || args.includes('-r');
      const fileArg = args.find((a) => !a.startsWith('-'));
      if (!fileArg) {
        return { lines: [{ text: 'usage: cat [--raw] <file>', tone: 'error' }] };
      }

      const resolved = vfs.resolvePath(state.cwd, fileArg);
      const node = vfs.getNode(resolved);

      if (!node) {
        return {
          lines: [
            {
              text: `cat: ${fileArg}: No such file or directory`,
              tone: 'error',
            },
          ],
        };
      }
      if (node.type === 'dir') {
        return {
          lines: [{ text: `cat: ${fileArg}: Is a directory`, tone: 'error' }],
        };
      }

      if (node.kind === 'readme') {
        return {
          lines: node.lines.map((line, i) => ({
            text: line,
            tone: i === 0 ? 'header' : 'default',
          })),
        };
      }

      if (node.kind === 'csv') {
        if (rawFlag) {
          return {
            lines: node.raw.split('\n').map((line) => ({ text: line })),
          };
        }
        const tableLines = formatCsvTable(node.entries);
        return {
          lines: [
            ...tableLines.map((line, idx) => ({
              text: line,
              tone: idx === 0 ? 'header' : idx === 1 ? 'muted' : 'default',
            })),
            { text: '' },
            {
              text: `${node.entries.length} entries total · tip: run "cat <category>/<slug>.txt" or "cat --raw contributions.csv"`,
              tone: 'muted',
            },
          ],
        };
      }

      return { lines: formatEntryLines(node.entry) };
    }

    case 'vim':
    case 'nvim':
    case 'vi': {
      const fileArg = args.find((a) => !a.startsWith('-'));
      if (!fileArg) {
        return {
          launchVim: {
            filename: '[No Name]',
            path: state.cwd,
            kind: 'splash',
            lines: [
              '',
              '',
              '              VIM - Vi IMproved',
              '',
              '         archive viewer (read-only mode)',
              '',
              '   type  :e README.md<Enter>     to open README',
              '   type  :e contributions.csv    to inspect the CSV',
              '   type  :help<Enter>            for keybindings',
              '   type  :q<Enter>               to exit to shell',
              '',
            ],
            byteSize: 0,
          },
          lines: [],
        };
      }

      const resolved = vfs.resolvePath(state.cwd, fileArg);
      const node = vfs.getNode(resolved);

      if (!node) {
        return {
          lines: [
            {
              text: `${lowerCmd}: ${fileArg}: No such file or directory`,
              tone: 'error',
            },
          ],
        };
      }
      if (node.type === 'dir') {
        return {
          lines: [
            {
              text: `${lowerCmd}: ${fileArg}: Is a directory (try "cd ${fileArg}" and open a file)`,
              tone: 'error',
            },
          ],
        };
      }

      return {
        launchVim: getVimBufferForNode(node),
        lines: [],
      };
    }

    case 'tree': {
      const lines = [
        { text: '~/portfolio', tone: 'header' },
        { text: '├── README.md' },
        { text: '├── contributions.csv' },
      ];

      vfs.categories.forEach((cat, catIdx) => {
        const isLastCat = catIdx === vfs.categories.length - 1;
        const branch = isLastCat ? '└── ' : '├── ';
        const childPrefix = isLastCat ? '    ' : '│   ';
        lines.push({
          segments: [
            { text: branch, tone: 'muted' },
            { text: `${cat}/`, tone: 'accent' },
          ],
        });

        const items = vfs.byCategory[cat];
        items.forEach((entry, itemIdx) => {
          const isLastItem = itemIdx === items.length - 1;
          const itemBranch = isLastItem ? '└── ' : '├── ';
          lines.push({
            segments: [
              { text: `${childPrefix}${itemBranch}`, tone: 'muted' },
              { text: `${entry.slug}.txt`, tone: 'default' },
            ],
          });
        });
      });

      return { lines };
    }

    case 'grep':
      return { lines: runGrep(args.join(' '), vfs) };

    case 'open': {
      const target = args[0];
      if (!target) {
        return {
          lines: [{ text: 'usage: open <slug|path>', tone: 'error' }],
        };
      }
      const resolved = vfs.resolvePath(state.cwd, target);
      const node = vfs.getNode(resolved);
      let entry = node?.entry;

      if (!entry) {
        const cleanSlug = target.replace(/\.txt$/, '').toLowerCase();
        entry = vfs.entries.find((e) => e.slug.toLowerCase() === cleanSlug);
      }

      if (!entry) {
        return {
          lines: [{ text: `open: "${target}" not found`, tone: 'error' }],
        };
      }
      if (!entry.url) {
        return {
          lines: [
            {
              text: `open: ${entry.title} does not have a public link yet.`,
              tone: 'muted',
            },
          ],
        };
      }
      return {
        openUrl: entry.url,
        lines: [
          {
            segments: [
              { text: `opening `, tone: 'muted' },
              { text: entry.url, tone: 'accent', href: entry.url },
              { text: ' …', tone: 'muted' },
            ],
          },
        ],
      };
    }

    case 'claude': {
      if (args[0] === '-p' || args[0] === '--print') {
        const oneShot = args.slice(1).join(' ').trim();
        if (!oneShot) {
          return {
            lines: [{ text: 'usage: claude -p "<prompt>"', tone: 'error' }],
          };
        }
        return runClaudePrompt(oneShot);
      }

      return {
        launchClaude: true,
        initialPrompt: args.join(' ').trim(),
        lines: [],
      };
    }

    default:
      return {
        lines: [
          {
            text: `${cmd}: command not found — type "help" to see available commands`,
            tone: 'error',
          },
        ],
      };
  }
}

/**
 * Executes a shell command line, including simple `&&` chaining and `| grep <query>` pipes.
 */
export function executeCommand(rawInput, state, vfs) {
  const trimmed = rawInput.trim();
  if (!trimmed) return { lines: [] };

  // Handle simple `| grep <query>` pipe (e.g. `cat contributions.csv | grep python`)
  if (trimmed.includes('|')) {
    const [left, right] = trimmed.split('|').map((s) => s.trim());
    const rightTokens = tokenize(right || '');
    if (rightTokens[0]?.toLowerCase() === 'grep') {
      const query = rightTokens.slice(1).join(' ');
      if (left.includes('contributions.csv')) {
        return { lines: runGrep(query, vfs) };
      }
      const leftResult = runSingleCommand(left, state, vfs);
      const needle = query.toLowerCase();
      const filtered = (leftResult.lines || []).filter((line) => {
        const text = line.segments
          ? line.segments.map((s) => s.text).join('')
          : line.text || '';
        return text.toLowerCase().includes(needle);
      });
      return {
        ...leftResult,
        lines:
          filtered.length > 0
            ? filtered
            : [{ text: `grep: no matches for "${query}"`, tone: 'muted' }],
      };
    }
  }

  // Handle simple `&&` chains (e.g. `cd projects && ls`)
  const parts = trimmed.split('&&').map((s) => s.trim()).filter(Boolean);
  let nextState = { ...state };
  let allLines = [];
  let clear = false;
  let close = false;
  let openUrl = null;
  let launchClaude = false;
  let initialPrompt = '';
  let launchVim = null;

  for (const part of parts) {
    const res = runSingleCommand(part, nextState, vfs);
    if (res.cwd) nextState.cwd = res.cwd;
    if (res.theme) nextState.theme = res.theme;
    if (res.clear) {
      clear = true;
      allLines = [];
    }
    if (res.close) close = true;
    if (res.openUrl) openUrl = res.openUrl;
    if (res.launchClaude) {
      launchClaude = true;
      initialPrompt = res.initialPrompt || '';
    }
    if (res.launchVim) {
      launchVim = res.launchVim;
    }
    if (res.lines?.length) allLines.push(...res.lines);
  }

  return {
    lines: allLines,
    cwd: nextState.cwd,
    theme: nextState.theme,
    clear,
    close,
    openUrl,
    launchClaude,
    initialPrompt,
    launchVim,
  };
}

export function getAutocomplete(input, cwd, vfs) {
  const hasTrailingSpace = /\s$/.test(input);
  const parts = input.trimStart().split(/\s+/);

  if (parts.length <= 1 && !hasTrailingSpace) {
    const prefix = parts[0] || '';
    const matches = COMMANDS.filter((c) => c.startsWith(prefix.toLowerCase()));
    if (matches.length === 1) return `${matches[0]} `;
    return null;
  }

  const cmd = parts[0].toLowerCase();
  const arg = hasTrailingSpace ? '' : parts[parts.length - 1];
  const prefixParts = hasTrailingSpace ? parts : parts.slice(0, -1);

  if (cmd === 'theme') {
    const options = ['ubuntu', 'ghostty'].filter((t) => t.startsWith(arg));
    if (options.length === 1) return `${prefixParts.join(' ')} ${options[0]}`;
    return null;
  }

  if (cmd === 'open') {
    const slugs = vfs.entries
      .map((e) => e.slug)
      .filter((s) => s.startsWith(arg));
    if (slugs.length === 1) return `${prefixParts.join(' ')} ${slugs[0]}`;
  }

  // Path completion inside cwd or nested subdir (e.g. `cat projects/or`)
  const lastSlash = arg.lastIndexOf('/');
  const dirPart = lastSlash >= 0 ? arg.slice(0, lastSlash + 1) : '';
  const namePart = lastSlash >= 0 ? arg.slice(lastSlash + 1) : arg;

  const lookupDir = dirPart ? vfs.resolvePath(cwd, dirPart) : cwd;
  const node = vfs.getNode(lookupDir);
  if (!node || node.type !== 'dir') return null;

  const candidates = node.children
    .filter((child) => (cmd === 'cd' ? child.type === 'dir' : true))
    .map((child) => (child.type === 'dir' ? `${child.name}/` : child.name))
    .filter((name) => name.toLowerCase().startsWith(namePart.toLowerCase()));

  if (candidates.length === 1) {
    return `${prefixParts.join(' ')} ${dirPart}${candidates[0]}`;
  }

  return null;
}
