import { useState } from 'react';
import data from '../data.json';

// Frontend
import feTs from '../assets/fe-ts.svg';
import feJs from '../assets/fe-js.png';
import feReact from '../assets/fe-react.webp';
import feExpo from '../assets/fe-expo.svg';
import feVite from '../assets/fe-vite.svg';
import feTailwind from '../assets/fe-tailwind.svg';
import feNextjs from '../assets/fe-nextjs.svg';
import feFigma from '../assets/fe-figma.webp';
import feHtml from '../assets/fe-html.png';
import feCss from '../assets/fe-css.png';

// Backend
import bePython from '../assets/be-python.png';
import beFlask from '../assets/be-flask.webp';
import beFastapi from '../assets/be-fastapi.svg';
import beNodejs from '../assets/be-nodejs.svg';
import beWebsockets from '../assets/be-websockets.svg';
import beJava from '../assets/be-java.webp';
import beCpp from '../assets/be-cpp.png';

// AI / ML
import mlPytorch from '../assets/ml-pytorch.svg';
import mlOpencv from '../assets/ml-opencv.svg';
import mlMediapipe from '../assets/ml-mediapipe.svg';
import mlGemini from '../assets/ml-gemini.svg';
import mlJupyter from '../assets/ml-jupyter.svg';
import mlOllama from '../assets/ml-ollama.svg';

// Database
import dbPostgres from '../assets/db-postgres.png';
import dbSqlite from '../assets/db-sqlite.svg';
import dbRedis from '../assets/db-redis.svg';
import dbChromadb from '../assets/db-chromadb.svg';

// Tools
import tlGit from '../assets/tl-git.png';
import tlSupabase from '../assets/tl-supabase.png';
import tlDocker from '../assets/tl-docker.svg';
import tlGithub from '../assets/tl-github.png';
import tlVercel from '../assets/tl-vercel.svg';
import tlVitest from '../assets/tl-vitest.svg';
import tlJest from '../assets/tl-jest.png';

const icons = {
  TypeScript: feTs,
  JavaScript: feJs,
  React: feReact,
  'React Native': feReact,
  Expo: feExpo,
  Vite: feVite,
  Tailwind: feTailwind,
  'Next.js': feNextjs,
  Figma: feFigma,
  HTML: feHtml,
  CSS: feCss,
  Python: bePython,
  Flask: beFlask,
  FastAPI: beFastapi,
  'Node.js': beNodejs,
  WebSockets: beWebsockets,
  Java: beJava,
  'C/C++': beCpp,
  PyTorch: mlPytorch,
  OpenCV: mlOpencv,
  MediaPipe: mlMediapipe,
  'Gemini API': mlGemini,
  Jupyter: mlJupyter,
  Ollama: mlOllama,
  PostgreSQL: dbPostgres,
  SQLite: dbSqlite,
  Redis: dbRedis,
  ChromaDB: dbChromadb,
  'Git/GitHub': tlGit,
  Supabase: tlSupabase,
  Docker: tlDocker,
  'GitHub Actions': tlGithub,
  Vercel: tlVercel,
  Vitest: tlVitest,
  Jest: tlJest,
};

const tabs = [
  { name: 'skills', value: 'skills' },
  { name: 'uses', value: 'uses' },
];

const skillCategories = [
  { label: 'Frontend', items: data.technologies.frontend },
  { label: 'Backend', items: data.technologies.backend },
  { label: 'AI / ML', items: data.technologies.aiml ?? [] },
  { label: 'Database', items: data.technologies.database },
  { label: 'Tools', items: data.technologies.tools },
];

const usesCategories = [
  { label: 'Hardware', items: data.uses?.hardware ?? [] },
  { label: 'Editor & Terminal', items: data.uses?.editor ?? [] },
  { label: 'AI & Workflow', items: data.uses?.ai ?? [] },
  { label: 'Daily Apps', items: data.uses?.apps ?? [] },
  { label: 'Desk & Misc', items: data.uses?.desk ?? [] },
];

export default function Skills() {
  const [activeTab, setActiveTab] = useState('skills');

  return (
    <div>
      <h2 className="mb-8">Skills</h2>

      {/* Tab switcher — mirrors Work section */}
      <div className="flex gap-4 mb-8">
        {tabs.map((tab) => (
          <button
            key={tab.value}
            type="button"
            onClick={() => setActiveTab(tab.value)}
            className={`text-sm transition-colors ${
              activeTab === tab.value
                ? 'text-[var(--fg)] font-medium'
                : 'text-[var(--fg-muted)] hover:text-[var(--fg)]'
            }`}
          >
            {tab.name}
          </button>
        ))}
      </div>

      {activeTab === 'skills' ? (
        <div className="flex flex-col gap-8">
          {skillCategories.map((cat) => (
            <div key={cat.label}>
              <p className="text-sm text-[var(--fg-muted)] mb-3">{cat.label}</p>
              <div className="flex flex-wrap gap-3">
                {cat.items.map((tech) => (
                  <div
                    key={tech.language}
                    className="flex items-center gap-2 text-sm"
                  >
                    {icons[tech.language] && (
                      <img
                        src={icons[tech.language]}
                        alt=""
                        className="w-4 h-4"
                      />
                    )}
                    <span className="text-[var(--fg)]">{tech.language}</span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="flex flex-col gap-8">
          {usesCategories
            .filter((cat) => cat.items.length > 0)
            .map((cat) => (
              <div key={cat.label}>
                <p className="text-sm text-[var(--fg-muted)] mb-3">
                  {cat.label}
                </p>
                <div className="flex flex-col gap-2">
                  {cat.items.map((item) => (
                    <div
                      key={item.name}
                      className="flex items-baseline justify-between gap-4 text-sm"
                    >
                      {item.url ? (
                        <a
                          href={item.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[var(--fg)] underline underline-offset-4 decoration-[var(--border)] hover:decoration-[var(--fg)] transition-colors"
                        >
                          {item.name}
                        </a>
                      ) : (
                        <span className="text-[var(--fg)]">{item.name}</span>
                      )}
                      <span className="text-[var(--fg-muted)] text-right shrink-0">
                        {item.spec}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
        </div>
      )}
    </div>
  );
}
