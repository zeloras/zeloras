#!/usr/bin/env node
/**
 * Generates every published artifact from data/profile.yaml:
 *   - site pages   index.html, team/, cv/, cv/<partner>/  (+ /<lang>/ for each extra language)
 *   - markdown     README.md, assets/artifacts/{resume,cv}[.<partner>][.<lang>].md
 *   - PDFs         assets/pdf/{resume,cv}[.<partner>][.<lang>].pdf            (--pdf)
 *
 *   node build/build.mjs            write everything except PDFs
 *   node build/build.mjs --pdf      also (re)generate PDFs that changed
 *   node build/build.mjs --check    write nothing, fail on drift (used in CI)
 */
import fs from 'node:fs';
import { abs, readIfExists, sha256, writeFile } from './lib/util.mjs';
import { isDefaultLang, languages, loadProfile, loadSource } from './lib/profile.mjs';
import { sitePages } from './lib/site.mjs';
import { docFiles, renderReadme } from './lib/docs.mjs';
import { cvSubjects } from './lib/cv.mjs';
import { renderPrintHtml } from './lib/print.mjs';
import { findChrome, printToPdf } from './lib/pdf.mjs';

const args = new Set(process.argv.slice(2));
const CHECK = args.has('--check');
const WITH_PDF = args.has('--pdf');
const MANIFEST = 'assets/pdf/.manifest.json';

const rawSource = loadSource();

/**
 * A language is only published once it has a cached translation — an English
 * page served under /ru/ with lang="ru" is worse than no page at all. The
 * language switcher and hreflang links are built from this same list.
 */
const langs = languages(rawSource).filter((lang) => {
  if (isDefaultLang(rawSource, lang)) return true;
  if (loadProfile(lang)._translated) return true;
  console.warn(`  ! ${lang}: not published yet — no translation cached (run npm run translate)`);
  return false;
});

const source = { ...rawSource, site: { ...rawSource.site, languages: langs } };

/** [{path, text}] for every text artifact. */
function textArtifacts() {
  const files = [];
  for (const lang of langs) {
    const profile = loadProfile(lang);
    for (const page of sitePages({ profile, source, lang })) files.push({ path: page.path, text: page.html });
    for (const doc of docFiles({ profile, source, lang })) files.push(doc);
    if (isDefaultLang(source, lang)) files.push({ path: 'README.md', text: renderReadme({ profile, source }) });
  }
  return files;
}

async function buildPdfs() {
  const manifest = JSON.parse(readIfExists(abs(MANIFEST)) ?? '{}');
  const next = {};
  const jobs = [];

  for (const lang of langs) {
    const profile = loadProfile(lang);
    for (const subject of cvSubjects(profile, source, lang)) {
      for (const variant of ['resume', 'cv']) {
        const html = renderPrintHtml({ profile, source, variant, subject });
        const pdfPath = subject.pdf[variant];
        const stem = subject.slug ? `${variant}.${subject.slug}` : variant;
        const htmlPath = `build/.tmp/${stem}.${lang}.html`;
        next[pdfPath] = sha256(html);
        const unchanged = manifest[pdfPath] === next[pdfPath] && fs.existsSync(abs(pdfPath));
        jobs.push({ pdfPath, htmlPath, html, unchanged });
      }
    }
  }

  const stale = jobs.filter((j) => !j.unchanged);
  if (!stale.length) {
    console.log('  PDFs already up to date');
    return false;
  }

  const chrome = findChrome();
  if (!chrome) {
    throw new Error(
      'Chrome/Chromium not found. Set CHROME_PATH, or install Google Chrome, to regenerate PDFs.',
    );
  }

  for (const job of stale) {
    writeFile(job.htmlPath, job.html);
    await printToPdf({ chrome, htmlFile: job.htmlPath, pdfFile: job.pdfPath });
    console.log(`  pdf  ${job.pdfPath}`);
  }
  writeFile(MANIFEST, `${JSON.stringify(next, null, 2)}\n`);
  return true;
}

const files = textArtifacts();

if (CHECK) {
  const drifted = files.filter((f) => readIfExists(abs(f.path)) !== f.text);
  if (drifted.length) {
    console.error('Generated files are out of sync with data/profile.yaml:');
    for (const f of drifted) console.error(`  - ${f.path}`);
    console.error('\nRun `npm run build` (and `npm run build:pdf`) and commit the result.');
    process.exit(1);
  }
  console.log(`All ${files.length} generated files match data/profile.yaml`);
  process.exit(0);
}

let written = 0;
for (const file of files) {
  if (writeFile(file.path, file.text)) {
    written += 1;
    console.log(`  wrote ${file.path}`);
  }
}
console.log(`${written} of ${files.length} text artifacts updated (${langs.join(', ')})`);

if (WITH_PDF) await buildPdfs();
