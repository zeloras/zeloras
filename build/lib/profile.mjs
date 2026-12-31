import fs from 'node:fs';
import yaml from 'js-yaml';
import { abs, readIfExists } from './util.mjs';

export const SOURCE_FILE = 'data/profile.yaml';
export const translationFile = (lang) => `data/translations/${lang}.yaml`;

export function loadSource() {
  return yaml.load(fs.readFileSync(abs(SOURCE_FILE), 'utf8'));
}

/** Deep-merges a translation overlay over the English source. */
function merge(base, overlay) {
  if (overlay === undefined || overlay === null) return base;
  if (Array.isArray(base)) {
    if (!Array.isArray(overlay)) return base;
    return base.map((item, i) => merge(item, overlay[i]));
  }
  if (base && typeof base === 'object') {
    if (typeof overlay !== 'object' || Array.isArray(overlay)) return base;
    const out = { ...base };
    for (const [key, value] of Object.entries(overlay)) {
      if (key.startsWith('_')) continue;
      out[key] = key in base ? merge(base[key], value) : value;
    }
    return out;
  }
  return typeof overlay === 'string' ? overlay : base;
}

/**
 * The profile for one language: English source, optionally overlaid with a
 * cached translation. Missing translations silently fall back to English.
 * Approved locale copy in company.i18n and i18n is applied last so it stays exact.
 */
export function loadProfile(lang) {
  const source = loadSource();
  if (lang === source.site.default_language) return { ...source, lang };
  const raw = readIfExists(abs(translationFile(lang)));
  const overlay = raw ? yaml.load(raw) : null;
  const merged = merge(source, overlay);
  const pinnedCompany = source.company?.i18n?.[lang];
  if (pinnedCompany && merged.company) {
    merged.company = merge(merged.company, pinnedCompany);
  }
  const pinned = source.i18n?.[lang];
  const localized = pinned ? merge(merged, pinned) : merged;
  return { ...localized, lang, _translated: Boolean(overlay) };
}

export const languages = (source = loadSource()) => source.site.languages ?? [source.site.default_language];

export const isDefaultLang = (source, lang) => lang === source.site.default_language;

/** "cv" -> "ru/cv" for non-default languages. */
export function langDir(source, lang, dir = '') {
  const prefix = isDefaultLang(source, lang) ? '' : lang;
  return [prefix, dir].filter(Boolean).join('/') || '.';
}

/** assets/pdf/cv.pdf -> assets/pdf/cv.ru.pdf */
export function langFile(source, lang, file) {
  if (isDefaultLang(source, lang)) return file;
  const dot = file.lastIndexOf('.');
  return `${file.slice(0, dot)}.${lang}${file.slice(dot)}`;
}

export const currentJobs = (profile) => profile.experience.filter((job) => job.end === 'present');
