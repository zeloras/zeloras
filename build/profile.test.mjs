import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadProfile, loadSource } from './lib/profile.mjs';
import { founderCv } from './lib/cv.mjs';

test('approved CV locale copy stays pinned over cached translations', () => {
  const source = loadSource();
  for (const lang of ['ru', 'de', 'es']) {
    const profile = loadProfile(lang);
    const pinned = source.i18n[lang];
    assert.equal(profile.person.summary.site, pinned.person.summary.site);
    assert.equal(profile.person.summary.cv[1], pinned.person.summary.cv[1]);
    assert.equal(profile.experience[1].summary, pinned.experience[1].summary);
  }

  const ru = loadProfile('ru');
  assert.match(ru.person.summary.cv[1], /мультиагентные системы/);
  assert.doesNotMatch(ru.person.summary.cv[1], /многопользовательск/);
  assert.match(ru.person.highlights[0].text, /мультиагентных систем/);
  assert.match(ru.experience[1].bullets[2].text, /мультиагентных систем/);
  assert.doesNotMatch(JSON.stringify(ru), /Поняч/);
  assert.match(ru.person.summary.site, /Ник Понич/);
});

test('founder CV publishes the company email and omits the personal phone', () => {
  const source = loadSource();
  const cv = founderCv(loadProfile('en'), source, 'en');
  assert.equal(cv.email, 'business@devjcat.com');
  assert.equal(cv.phone, null);
});
