#!/usr/bin/env node
/**
 * Translates data/profile.yaml into data/translations/<lang>.yaml.
 * Results are cached: a language is only re-translated when the English source
 * text actually changed (or when --force is passed).
 *
 *   OLLAMA_API_KEY=... node build/translate.mjs [--force] [--lang=ru]
 *
 * Every provider below speaks the OpenAI chat-completions shape, so switching is
 * a config change, not a code change. GitHub Models used to be the default and
 * was retired on 2026-07-30 — that is the reason for the provider layer.
 *
 *   MODELS_PROVIDER   ollama (default) | ollama-local | openrouter | openai | custom
 *   MODELS_MODEL      overrides the primary provider's default model
 *   MODELS_ENDPOINT   full chat-completions URL (required for `custom`)
 *   MODELS_TOKEN      overrides the primary provider's API-key variable
 *   OPENROUTER_MODEL  OpenRouter model (default openai/gpt-4o-mini)
 *   OPENAI_MODEL      OpenAI model (default gpt-4o-mini)
 *
 * Default CI path: try Ollama Cloud, then OpenRouter, then OpenAI. A missing
 * key, HTTP error, or network failure moves on to the next configured provider.
 */
import yaml from 'js-yaml';
import { abs, readIfExists, sha256, writeFile } from './lib/util.mjs';
import { loadSource, translationFile } from './lib/profile.mjs';

const PROVIDERS = {
  ollama: {
    label: 'Ollama Cloud',
    endpoint: 'https://ollama.com/v1/chat/completions',
    model: 'gpt-oss:120b',
    keyEnv: 'OLLAMA_API_KEY',
  },
  'ollama-local': {
    label: 'local Ollama',
    endpoint: 'http://localhost:11434/v1/chat/completions',
    model: 'gpt-oss:20b',
    keyEnv: null,
  },
  openrouter: {
    label: 'OpenRouter',
    endpoint: 'https://openrouter.ai/api/v1/chat/completions',
    model: 'openai/gpt-4o-mini',
    keyEnv: 'OPENROUTER_API_KEY',
  },
  openai: {
    label: 'OpenAI',
    endpoint: 'https://api.openai.com/v1/chat/completions',
    model: 'gpt-4o-mini',
    keyEnv: 'OPENAI_API_KEY',
  },
  custom: {
    label: 'custom endpoint',
    endpoint: null,
    model: null,
    keyEnv: 'MODELS_TOKEN',
  },
};

const envValue = (name) => {
  const value = process.env[name];
  return value && value.trim() ? value.trim() : '';
};

const PROVIDER_NAME = envValue('MODELS_PROVIDER') || 'ollama';
if (!PROVIDERS[PROVIDER_NAME]) {
  console.error(`Unknown MODELS_PROVIDER "${PROVIDER_NAME}". Use one of: ${Object.keys(PROVIDERS).join(', ')}`);
  process.exit(1);
}

const CHUNK_SIZE = 25;
const RETRY_BASE_MS = (() => {
  const raw = process.env.MODELS_RETRY_MS;
  if (raw === undefined || raw === '') return 1500;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 1500;
})();

function fallbackProvider(name) {
  const preset = PROVIDERS[name];
  const token = envValue(preset.keyEnv);
  if (!token) return null;

  if (name === 'openrouter') {
    return {
      name,
      label: preset.label,
      endpoint: envValue('OPENROUTER_ENDPOINT') || preset.endpoint,
      model: envValue('OPENROUTER_MODEL') || preset.model,
      token,
      headers: {
        'HTTP-Referer': 'https://devjcat.com',
        'X-Title': 'devjcat-site translation',
      },
    };
  }

  return {
    name,
    label: preset.label,
    endpoint: envValue('OPENAI_ENDPOINT') || preset.endpoint,
    model: envValue('OPENAI_MODEL') || preset.model,
    token,
    headers: {},
  };
}

function primaryProvider(name) {
  const preset = PROVIDERS[name];
  const endpoint =
    envValue('MODELS_ENDPOINT') ||
    (name === 'ollama' ? envValue('OLLAMA_ENDPOINT') : '') ||
    (name === 'openrouter' ? envValue('OPENROUTER_ENDPOINT') : '') ||
    (name === 'openai' ? envValue('OPENAI_ENDPOINT') : '') ||
    preset.endpoint;
  const model =
    envValue('MODELS_MODEL') ||
    (name === 'openrouter' ? envValue('OPENROUTER_MODEL') : '') ||
    (name === 'openai' ? envValue('OPENAI_MODEL') : '') ||
    preset.model;
  const token = envValue('MODELS_TOKEN') || (preset.keyEnv ? envValue(preset.keyEnv) : '');

  if (!endpoint) {
    console.error('MODELS_PROVIDER=custom requires MODELS_ENDPOINT (full chat-completions URL)');
    process.exit(1);
  }
  if (preset.keyEnv && !token) return null;

  return {
    name,
    label: preset.label,
    endpoint,
    model,
    token,
    headers:
      name === 'openrouter'
        ? {
            'HTTP-Referer': 'https://devjcat.com',
            'X-Title': 'devjcat-site translation',
          }
        : {},
  };
}

function resolveChain() {
  if (PROVIDER_NAME === 'ollama-local' || PROVIDER_NAME === 'custom') {
    const only = primaryProvider(PROVIDER_NAME);
    return only ? [only] : [];
  }

  if (PROVIDER_NAME === 'openrouter' || PROVIDER_NAME === 'openai') {
    const only = primaryProvider(PROVIDER_NAME);
    return only ? [only] : [];
  }

  const chain = [];
  const ollama = primaryProvider('ollama');
  if (ollama) chain.push(ollama);
  else console.warn('Ollama Cloud skipped — OLLAMA_API_KEY is not set');

  const openrouter = fallbackProvider('openrouter');
  if (openrouter) chain.push(openrouter);

  const openai = fallbackProvider('openai');
  if (openai) chain.push(openai);

  return chain;
}

const argv = process.argv.slice(2);
const FORCE = argv.includes('--force');
const ONLY = argv.find((a) => a.startsWith('--lang='))?.split('=')[1];

/** Paths that must stay in English (subtree match, "*" = any array index/key). */
const SKIP = [
  'site',
  'person.name',
  'person.email',
  'person.phone',
  'person.photo',
  'person.links',
  'team.*.id',
  'team.*.from',
  'team.*.page',
  'team.*.slug',
  'team.*.name',
  'team.*.localized_names',
  'company.services.groups.*.id',
  'company.i18n',
  'i18n',
  'team.*.services.groups.*.id',
  'team.*.email',
  'team.*.engagement',
  'team.*.photo',
  'team.*.links',
  'team.*.skills.*.id',
  'team.*.skills.*.items',
  'team.*.experience.*.company',
  'team.*.experience.*.start',
  'team.*.experience.*.end',
  'team.*.experience.*.remote',
  'team.*.experience.*.tech',
  'team.*.education.*.start',
  'team.*.education.*.end',
  'company.name',
  'company.details.founder',
  'company.details.website',
  'company.details.website_label',
  'company.details.email',
  'company.details.founded',
  'skills.*.id',
  'skills.*.items',
  'experience.*.company',
  'experience.*.start',
  'experience.*.end',
  'experience.*.remote',
  'experience.*.tech',
  'certifications.*.issuer',
  'certifications.*.year',
  'readme.tech_stack.*.items',
  'readme.find_me',
];

const LOOKS_TECHNICAL = /^(https?:\/\/|mailto:|[\w.+-]+@[\w-]+\.[\w.]+$|[\d\s.+-]+$)/;

const skipped = (path) =>
  SKIP.some((pattern) => {
    const p = pattern.split('.');
    const parts = path.split('.');
    if (parts.length < p.length) return false;
    return p.every((seg, i) => seg === '*' || seg === parts[i]);
  });

/** Flattens the profile into {path: englishText} for every translatable string. */
function collect(node, path = '', out = {}) {
  if (typeof node === 'string') {
    if (!skipped(path) && node.trim() && !LOOKS_TECHNICAL.test(node.trim())) out[path] = node;
    return out;
  }
  if (Array.isArray(node)) {
    node.forEach((item, i) => collect(item, path ? `${path}.${i}` : String(i), out));
    return out;
  }
  if (node && typeof node === 'object') {
    for (const [key, value] of Object.entries(node)) collect(value, path ? `${path}.${key}` : key, out);
  }
  return out;
}

/** Rebuilds a nested object (arrays where the source had arrays) from flat paths. */
function nest(flat, source) {
  const root = Array.isArray(source) ? [] : {};
  for (const [path, value] of Object.entries(flat)) {
    const keys = path.split('.');
    let cursor = root;
    let sourceCursor = source;
    keys.forEach((key, i) => {
      sourceCursor = sourceCursor?.[key];
      if (i === keys.length - 1) {
        cursor[key] = value;
        return;
      }
      if (cursor[key] === undefined) cursor[key] = Array.isArray(sourceCursor) ? [] : {};
      cursor = cursor[key];
    });
  }
  return root;
}

const LEGAL_LABELS = ['External Partner', 'Independent Contractor'];
const LEGAL_LABEL_TRANSLATIONS = [
  /Externer Partner/gi,
  /Внешн(?:ий|его|ему|им|ем) партн[её]р(?:а|у|ом|е)?/gi,
  /Socio [Ee]xterno/g,
  /Independent Contractor/gi,
];

function keepLegalLabels(english, translated) {
  let out = translated;
  for (const label of LEGAL_LABELS) {
    if (!english.includes(label) || out.includes(label)) continue;
    for (const pattern of LEGAL_LABEL_TRANSLATIONS) out = out.replace(pattern, label);
  }
  return out;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function callProvider(provider, messages, attempt = 1) {
  let response;
  try {
    response = await fetch(provider.endpoint, {
      method: 'POST',
      headers: {
        ...(provider.token ? { Authorization: `Bearer ${provider.token}` } : {}),
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...provider.headers,
      },
      body: JSON.stringify({
        model: provider.model,
        temperature: 0.2,
        response_format: { type: 'json_object' },
        messages,
      }),
    });
  } catch (error) {
    if (attempt < 4) {
      const wait = RETRY_BASE_MS === 0 ? 0 : 2 ** attempt * RETRY_BASE_MS;
      console.warn(`    ${provider.label} network error, retrying in ${wait / 1000}s`);
      if (wait) await sleep(wait);
      return callProvider(provider, messages, attempt + 1);
    }
    throw new Error(`${provider.endpoint} network error: ${error.message}`);
  }

  if (!response.ok) {
    const body = await response.text();
    const retryable = response.status === 429 || response.status >= 500;
    if (retryable && attempt < 4) {
      const wait = RETRY_BASE_MS === 0 ? 0 : 2 ** attempt * RETRY_BASE_MS;
      console.warn(`    HTTP ${response.status}, retrying in ${wait / 1000}s`);
      if (wait) await sleep(wait);
      return callProvider(provider, messages, attempt + 1);
    }
    throw new Error(`${provider.endpoint} returned ${response.status}: ${body.slice(0, 400)}`);
  }

  const data = await response.json();
  return data.choices?.[0]?.message?.content ?? '{}';
}

let chain = [];
let activeIndex = 0;
let activeModel = null;

async function callModel(messages) {
  let lastError;
  for (let i = activeIndex; i < chain.length; i++) {
    const provider = chain[i];
    try {
      const content = await callProvider(provider, messages);
      if (i !== activeIndex) {
        console.warn(`Falling back to ${provider.label}: ${provider.model}`);
      }
      activeIndex = i;
      activeModel = provider.model;
      return content;
    } catch (error) {
      lastError = error;
      const next = chain[i + 1];
      if (next) {
        console.warn(`${provider.label} unavailable (${error.message}); falling back to ${next.label}`);
      }
    }
  }
  throw lastError ?? new Error('No translation provider is configured');
}

const systemPrompt = (language) => `You localise a senior software engineer's CV, resume and personal website from English into ${language}.

Rules:
- Reply with a single JSON object and nothing else.
- Copy every key verbatim; translate only the values.
- Keep untranslated: technology, framework, product and company names (Python, LangGraph, MCP, RAG, Claude API, Improvado, devjcat LLC, ...), acronyms (LLM, API, SaaS, B2B, IC, PR, CI/CD, DRF), personal names unless a locale overlay already supplies a natural transliteration, and legal engagement labels such as External Partner and Independent Contractor.
- Preserve Markdown emphasis (**bold**), punctuation, and placeholders in curly braces such as {company}, {location}, {roles} exactly as they appear.
- Keep the professional, concise register of a CV. Do not add, drop or reorder information.
- Month names must be the natural ${language} month names.`;

async function translateLanguage(source, lang) {
  const language = source.site.language_names?.[lang] ?? lang;
  const flat = collect(source);
  const hash = sha256(JSON.stringify(flat));
  const file = translationFile(lang);

  const entries = Object.entries(flat);
  const translated = {};
  for (let i = 0; i < entries.length; i += CHUNK_SIZE) {
    const chunk = Object.fromEntries(entries.slice(i, i + CHUNK_SIZE));
    console.log(`  ${lang}: ${Math.min(i + CHUNK_SIZE, entries.length)}/${entries.length}`);
    const raw = await callModel([
      { role: 'system', content: systemPrompt(language) },
      { role: 'user', content: JSON.stringify(chunk, null, 1) },
    ]);
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw new Error(`${lang}: model returned invalid JSON: ${raw.slice(0, 200)}`);
    }
    for (const key of Object.keys(chunk)) {
      if (typeof parsed[key] === 'string' && parsed[key].trim()) {
        translated[key] = keepLegalLabels(chunk[key], parsed[key]);
      } else console.warn(`    ! missing translation for ${key} — keeping English`);
    }
  }

  const document = {
    _meta: {
      language: lang,
      source_hash: hash,
      model: activeModel,
      generated_at: new Date().toISOString(),
      note: 'Generated by build/translate.mjs — edit data/profile.yaml, not this file.',
    },
    ...nest(translated, source),
  };

  writeFile(file, yaml.dump(document, { lineWidth: 100, noRefs: true }));
  console.log(`  ${lang}: wrote ${file}`);
  return true;
}

const source = loadSource();
const sourceHash = sha256(JSON.stringify(collect(source)));

const targets = (source.site.languages ?? [])
  .filter((lang) => lang !== source.site.default_language)
  .filter((lang) => !ONLY || lang === ONLY);

const stale = targets.filter((lang) => {
  if (FORCE) return true;
  const cached = yaml.load(readIfExists(abs(translationFile(lang))) ?? '{}');
  if (cached?._meta?.source_hash === sourceHash) {
    console.log(`  ${lang}: up to date`);
    return false;
  }
  return true;
});

if (!stale.length) {
  console.log('All translations up to date');
  process.exit(0);
}

chain = resolveChain();
activeModel = chain[0]?.model ?? null;

if (!chain.length) {
  const needed =
    PROVIDER_NAME === 'ollama'
      ? 'OLLAMA_API_KEY, OPENROUTER_API_KEY, or OPENAI_API_KEY'
      : PROVIDERS[PROVIDER_NAME].keyEnv;
  console.warn(
    `Skipping ${stale.join(', ')} — ${needed} is not set. Those languages fall back to English.`,
  );
  process.exit(0);
}

console.log(`Translating via ${chain[0].label}: ${chain[0].model}`);
if (chain.length > 1) {
  console.log(`Fallback providers: ${chain.slice(1).map((provider) => provider.label).join(', ')}`);
}

try {
  for (const lang of stale) {
    await translateLanguage(source, lang);
  }
  console.log('Translations updated — run npm run build');
} catch (error) {
  // A dead or rate-limited provider must not look like a bug in the pipeline:
  // report it plainly and leave the cached translations in place.
  console.error(`Translation failed: ${error.message}`);
  console.error(
    'The previously cached translations (or English) stay in place. ' +
      'Configure OLLAMA_API_KEY, OPENROUTER_API_KEY, or OPENAI_API_KEY, ' +
      'or switch provider with MODELS_PROVIDER (ollama | ollama-local | openrouter | openai | custom).',
  );
  process.exit(1);
}
