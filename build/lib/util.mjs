import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

export const GENERATED_NOTICE =
  'DO NOT EDIT — generated from data/profile.yaml by `npm run build`. Edit the YAML instead.';

export const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

export const abs = (...p) => path.join(ROOT, ...p);

export function ensureDir(file) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
}

export function readIfExists(file) {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    return null;
  }
}

/** Writes only when the content actually changed. Returns true when it wrote. */
export function writeFile(relPath, content) {
  const file = abs(relPath);
  if (readIfExists(file) === content) return false;
  ensureDir(file);
  fs.writeFileSync(file, content);
  return true;
}

export const escapeHtml = (s = '') =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * Markdown emphasis (**bold**) inside a value has to survive into HTML.
 * Everything else is escaped.
 */
export function inlineHtml(s = '') {
  return escapeHtml(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
}

/** Relative URL from a site directory ("cv", "ru/cv", ".") to a site file path. */
export function relUrl(fromDir, toPath) {
  const rel = path.posix.relative(fromDir === '' ? '.' : fromDir, toPath);
  return rel === '' ? './' : rel;
}

/** Relative URL from one site directory to another, always ending in "/". */
export function dirUrl(fromDir, toDir) {
  const rel = relUrl(fromDir, toDir);
  return rel === './' ? './' : `${rel}/`;
}

export function fill(template = '', vars = {}) {
  return template.replace(/\{(\w+)\}/g, (m, key) => (key in vars ? vars[key] : m));
}

export const listSentence = (items, andWord = 'and') =>
  items.length <= 1
    ? items.join('')
    : `${items.slice(0, -1).join(', ')} ${andWord} ${items[items.length - 1]}`;
