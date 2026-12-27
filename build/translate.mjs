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
 *   MODELS_PROVIDER   ollama (default) | ollama-local | openrouter | custom
 *   MODELS_MODEL      overrides the provider's default model
 *   MODELS_ENDPOINT   full chat-completions URL (required for `custom`)
 *   MODELS_TOKEN      overrides the provider's API-key variable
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
    model: 'openai/gpt-4.1-mini',
    keyEnv: 'OPENROUTER_API_KEY',
  },
  custom: {
    label: 'custom endpoint',
    endpoint: null,
    model: null,
    keyEnv: 'MODELS_TOKEN',
  },
};

const PROVIDER_NAME = process.env.MODELS_PROVIDER ?? 'ollama';
const provider = PROVIDERS[PROVIDER_NAME];
if (!provider) {
  console.error(`Unknown MODELS_PROVIDER "${PROVIDER_NAME}". Use one of: ${Object.keys(PROVIDERS).join(', ')}`);
  process.exit(1);
}

const ENDPOINT = process.env.MODELS_ENDPOINT ?? provider.endpoint;
const MODEL = process.env.MODELS_MODEL ?? provider.model;
const TOKEN = process.env.MODELS_TOKEN ?? (provider.keyEnv ? process.env[provider.keyEnv] : null);
const NEEDS_TOKEN = Boolean(provider.keyEnv);
const CHUNK_SIZE = 25;

if (!ENDPOINT) {
  console.error('MODELS_PROVIDER=custom requires MODELS_ENDPOINT (full chat-completions URL)');
  process.exit(1);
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
  'team.*.name',
  'team.*.engagement',
  'team.*.photo',
  'team.*.links',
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

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function callModel(messages, attempt = 1) {
  const response = await fetch(ENDPOINT, {
    method: 'POST',
    headers: {
      ...(TOKEN ? { Authorization: `Bearer ${TOKEN}` } : {}),
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      model: MODEL,
      temperature: 0.2,
      response_format: { type: 'json_object' },
      messages,
    }),
  });

  if (!response.ok) {
    const body = await response.text();
    if ((response.status === 429 || response.status >= 500) && attempt < 4) {
      const wait = 2 ** attempt * 1500;
      console.warn(`    HTTP ${response.status}, retrying in ${wait / 1000}s`);
      await sleep(wait);
      return callModel(messages, attempt + 1);
    }
    throw new Error(`${ENDPOINT} returned ${response.status}: ${body.slice(0, 400)}`);
  }

  const data = await response.json();
  return data.choices?.[0]?.message?.content ?? '{}';
}

const systemPrompt = (language) => `You localise a senior software engineer's CV, resume and personal website from English into ${language}.

Rules:
- Reply with a single JSON object and nothing else.
- Copy every key verbatim; translate only the values.
- Keep untranslated: technology, framework, product and company names (Python, LangGraph, MCP, RAG, Claude API, Improvado, devjcat LLC, ...), acronyms (LLM, API, SaaS, B2B, IC, PR, CI/CD, DRF), personal names, and legal engagement labels such as External Partner and Independent Contractor.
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
      if (typeof parsed[key] === 'string' && parsed[key].trim()) translated[key] = parsed[key];
      else console.warn(`    ! missing translation for ${key} — keeping English`);
    }
  }

  const document = {
    _meta: {
      language: lang,
      source_hash: hash,
      model: MODEL,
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

if (NEEDS_TOKEN && !TOKEN) {
  console.warn(
    `Skipping ${stale.join(', ')} — ${provider.keyEnv} is not set. Those languages fall back to English.`,
  );
  process.exit(0);
}

console.log(`Translating via ${provider.label}: ${MODEL}`);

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
      'Switch provider with MODELS_PROVIDER (ollama | ollama-local | openrouter | custom).',
  );
  process.exit(1);
}
