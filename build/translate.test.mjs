import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TRANSLATE = path.join(ROOT, 'build/translate.mjs');
const TRANSLATION_FILES = ['ru', 'de', 'es'].map((lang) =>
  path.join(ROOT, 'data/translations', `${lang}.yaml`),
);

const backups = new Map();

before(() => {
  for (const file of TRANSLATION_FILES) {
    backups.set(file, fs.readFileSync(file, 'utf8'));
  }
});

after(() => {
  restoreTranslations();
});

function restoreTranslations() {
  for (const [file, content] of backups) fs.writeFileSync(file, content);
}

function listen(handler) {
  const server = http.createServer(handler);
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({
        server,
        url: `http://127.0.0.1:${port}/v1/chat/completions`,
        close: () => new Promise((done) => server.close(done)),
      });
    });
  });
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function translationHandler({ status = 200, prefix = 'TR', requests }) {
  return async (req, res) => {
    const raw = await readBody(req);
    const body = raw ? JSON.parse(raw) : {};
    requests.push({
      url: req.url,
      auth: req.headers.authorization ?? '',
      model: body.model,
      body,
    });

    if (status !== 200) {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: { message: 'Unauthorized' } }));
      return;
    }

    const user = body.messages?.find((message) => message.role === 'user')?.content ?? '{}';
    const chunk = JSON.parse(user);
    const translated = Object.fromEntries(
      Object.entries(chunk).map(([key, value]) => [key, `${prefix}:${value}`]),
    );
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(translated) } }] }));
  };
}

function runTranslate(env, args = ['--lang=ru']) {
  return new Promise((resolve) => {
    const childEnv = { ...process.env };
    for (const key of [
      'OLLAMA_API_KEY',
      'OPENROUTER_API_KEY',
      'OPENAI_API_KEY',
      'MODELS_PROVIDER',
      'MODELS_TOKEN',
      'MODELS_ENDPOINT',
      'MODELS_MODEL',
      'OPENROUTER_MODEL',
      'OPENAI_MODEL',
      'OPENROUTER_ENDPOINT',
      'OPENAI_ENDPOINT',
      'OLLAMA_ENDPOINT',
    ]) {
      delete childEnv[key];
    }
    Object.assign(childEnv, { MODELS_RETRY_MS: '0', ...env });

    const child = spawn(process.execPath, [TRANSLATE, ...args], {
      cwd: ROOT,
      env: childEnv,
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => {
      stdout += chunk;
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk;
    });
    child.on('close', (code) => resolve({ code, stdout, stderr, output: `${stdout}${stderr}` }));
  });
}

test('falls back to OpenRouter when Ollama Cloud returns 401', async () => {
  restoreTranslations();
  const ollamaRequests = [];
  const openrouterRequests = [];
  const ollama = await listen(translationHandler({ status: 401, requests: ollamaRequests }));
  const openrouter = await listen(
    translationHandler({ prefix: 'OR', requests: openrouterRequests }),
  );

  try {
    const result = await runTranslate({
      OLLAMA_API_KEY: 'ollama-test-key',
      OPENROUTER_API_KEY: 'openrouter-test-key',
      MODELS_ENDPOINT: ollama.url,
      OPENROUTER_ENDPOINT: openrouter.url,
      MODELS_MODEL: 'glm-5.2',
    }, ['--lang=ru', '--force']);

    assert.equal(result.code, 0, result.output);
    assert.match(result.output, /falling back to OpenRouter/i);
    assert.ok(ollamaRequests.length >= 1, 'Ollama should be tried first');
    assert.ok(openrouterRequests.length >= 1, 'OpenRouter should be used after Ollama fails');
    assert.equal(openrouterRequests[0].auth, 'Bearer openrouter-test-key');
    assert.equal(openrouterRequests[0].model, 'openai/gpt-4o-mini');

    const translated = yaml.load(fs.readFileSync(path.join(ROOT, 'data/translations/ru.yaml'), 'utf8'));
    assert.equal(translated._meta.language, 'ru');
    assert.equal(translated._meta.model, 'openai/gpt-4o-mini');
    assert.match(translated.team[1].role, /^OR:/);
    assert.match(translated.team[1].location, /^OR:/);
    assert.equal(translated.team[1].name, undefined);
  } finally {
    await ollama.close();
    await openrouter.close();
    restoreTranslations();
  }
});

test('uses OpenRouter when OLLAMA_API_KEY is missing', async () => {
  restoreTranslations();
  const openrouterRequests = [];
  const openrouter = await listen(
    translationHandler({ prefix: 'OR', requests: openrouterRequests }),
  );

  try {
    const result = await runTranslate({
      OPENROUTER_API_KEY: 'openrouter-test-key',
      OPENROUTER_ENDPOINT: openrouter.url,
      OPENROUTER_MODEL: 'google/gemini-2.5-flash',
    }, ['--lang=ru', '--force']);

    assert.equal(result.code, 0, result.output);
    assert.ok(openrouterRequests.length >= 1);
    assert.equal(openrouterRequests[0].model, 'google/gemini-2.5-flash');

    const translated = yaml.load(fs.readFileSync(path.join(ROOT, 'data/translations/ru.yaml'), 'utf8'));
    assert.equal(translated._meta.model, 'google/gemini-2.5-flash');
    assert.match(translated.person.location, /^OR:/);
  } finally {
    await openrouter.close();
    restoreTranslations();
  }
});

test('keeps using Ollama Cloud when it succeeds', async () => {
  restoreTranslations();
  const ollamaRequests = [];
  const openrouterRequests = [];
  const ollama = await listen(translationHandler({ prefix: 'OL', requests: ollamaRequests }));
  const openrouter = await listen(
    translationHandler({ prefix: 'OR', requests: openrouterRequests }),
  );

  try {
    const result = await runTranslate({
      OLLAMA_API_KEY: 'ollama-test-key',
      OPENROUTER_API_KEY: 'openrouter-test-key',
      MODELS_ENDPOINT: ollama.url,
      OPENROUTER_ENDPOINT: openrouter.url,
      MODELS_MODEL: 'glm-5.2',
    }, ['--lang=ru', '--force']);

    assert.equal(result.code, 0, result.output);
    assert.ok(ollamaRequests.length >= 1);
    assert.equal(openrouterRequests.length, 0);
    assert.equal(ollamaRequests[0].model, 'glm-5.2');

    const translated = yaml.load(fs.readFileSync(path.join(ROOT, 'data/translations/ru.yaml'), 'utf8'));
    assert.equal(translated._meta.model, 'glm-5.2');
    assert.match(translated.person.location, /^OL:/);
  } finally {
    await ollama.close();
    await openrouter.close();
    restoreTranslations();
  }
});

test('falls back to OpenAI when OpenRouter also fails', async () => {
  restoreTranslations();
  const ollamaRequests = [];
  const openrouterRequests = [];
  const openaiRequests = [];
  const ollama = await listen(translationHandler({ status: 401, requests: ollamaRequests }));
  const openrouter = await listen(translationHandler({ status: 403, requests: openrouterRequests }));
  const openai = await listen(translationHandler({ prefix: 'OA', requests: openaiRequests }));

  try {
    const result = await runTranslate({
      OLLAMA_API_KEY: 'ollama-test-key',
      OPENROUTER_API_KEY: 'openrouter-test-key',
      OPENAI_API_KEY: 'openai-test-key',
      MODELS_ENDPOINT: ollama.url,
      OPENROUTER_ENDPOINT: openrouter.url,
      OPENAI_ENDPOINT: openai.url,
    }, ['--lang=ru', '--force']);

    assert.equal(result.code, 0, result.output);
    assert.match(result.output, /falling back to OpenAI/i);
    assert.ok(openaiRequests.length >= 1);
    assert.equal(openaiRequests[0].model, 'gpt-4o-mini');

    const translated = yaml.load(fs.readFileSync(path.join(ROOT, 'data/translations/ru.yaml'), 'utf8'));
    assert.equal(translated._meta.model, 'gpt-4o-mini');
    assert.match(translated.person.location, /^OA:/);
  } finally {
    await ollama.close();
    await openrouter.close();
    await openai.close();
    restoreTranslations();
  }
});

test('leaves cached translations in place when every provider fails', async () => {
  restoreTranslations();
  const before = fs.readFileSync(path.join(ROOT, 'data/translations/ru.yaml'), 'utf8');
  const ollama = await listen(translationHandler({ status: 401, requests: [] }));
  const openrouter = await listen(translationHandler({ status: 500, requests: [] }));

  try {
    const result = await runTranslate({
      OLLAMA_API_KEY: 'ollama-test-key',
      OPENROUTER_API_KEY: 'openrouter-test-key',
      MODELS_ENDPOINT: ollama.url,
      OPENROUTER_ENDPOINT: openrouter.url,
    }, ['--lang=ru', '--force']);

    assert.equal(result.code, 1, result.output);
    assert.match(result.output, /Translation failed/);
    assert.equal(fs.readFileSync(path.join(ROOT, 'data/translations/ru.yaml'), 'utf8'), before);
  } finally {
    await ollama.close();
    await openrouter.close();
    restoreTranslations();
  }
});

test('skips translation when no provider keys are set', async () => {
  restoreTranslations();
  const before = fs.readFileSync(path.join(ROOT, 'data/translations/ru.yaml'), 'utf8');
  const result = await runTranslate({}, ['--lang=ru', '--force']);
  assert.equal(result.code, 0, result.output);
  assert.match(result.output, /Skipping ru/);
  assert.equal(fs.readFileSync(path.join(ROOT, 'data/translations/ru.yaml'), 'utf8'), before);
});

test('syntax of translate.mjs is valid', async () => {
  const result = await new Promise((resolve) => {
    const child = spawn(process.execPath, ['--check', TRANSLATE], { cwd: ROOT });
    let stderr = '';
    child.stderr.on('data', (chunk) => {
      stderr += chunk;
    });
    child.on('close', (code) => resolve({ code, stderr }));
  });
  assert.equal(result.code, 0, result.stderr);
});

test('does not rewrite a language whose source hash is current', async () => {
  restoreTranslations();
  const ollamaRequests = [];
  const ollama = await listen(translationHandler({ prefix: 'OL', requests: ollamaRequests }));

  try {
    const first = await runTranslate({
      OLLAMA_API_KEY: 'ollama-test-key',
      MODELS_ENDPOINT: ollama.url,
    }, ['--lang=ru', '--force']);
    assert.equal(first.code, 0, first.output);
    const callsAfterFirst = ollamaRequests.length;
    assert.ok(callsAfterFirst >= 1);

    const second = await runTranslate({
      OLLAMA_API_KEY: 'ollama-test-key',
      MODELS_ENDPOINT: ollama.url,
    });
    assert.equal(second.code, 0, second.output);
    assert.match(second.output, /ru: up to date/);
    assert.equal(ollamaRequests.length, callsAfterFirst);
  } finally {
    await ollama.close();
    restoreTranslations();
  }
});
