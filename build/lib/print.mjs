import { GENERATED_NOTICE, escapeHtml, inlineHtml } from './util.mjs';
import { docHeadline, metaLine } from './format.mjs';

/**
 * Print-ready HTML for the PDF documents. Deliberately self-contained: no web
 * fonts, no external CSS, so Chrome renders it identically offline in CI.
 */
const CSS = `
  @page { size: A4; margin: 14mm 15mm; }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    font-family: "Helvetica Neue", Helvetica, Arial, "Liberation Sans", "DejaVu Sans", sans-serif;
    font-size: 10.2pt;
    line-height: 1.45;
    color: #23272f;
  }
  h1 { font-size: 20pt; margin: 0 0 2pt; letter-spacing: .01em; }
  .title { font-size: 11pt; font-weight: 600; color: #0077cc; margin: 0 0 6pt; }
  .contact { font-size: 9pt; color: #55606e; margin: 0 0 14pt; }
  .contact a { color: #55606e; text-decoration: none; }
  h2 {
    font-size: 10.5pt;
    text-transform: uppercase;
    letter-spacing: .08em;
    color: #0077cc;
    border-bottom: .8pt solid #d8dee6;
    padding-bottom: 3pt;
    margin: 16pt 0 8pt;
  }
  p { margin: 0 0 7pt; }
  ul { margin: 0 0 8pt; padding-left: 14pt; }
  li { margin-bottom: 3pt; }
  .job { margin-bottom: 11pt; page-break-inside: avoid; }
  .job-head { display: flex; justify-content: space-between; gap: 10pt; align-items: baseline; }
  .job-role { font-weight: 700; }
  .job-when { font-size: 8.8pt; color: #55606e; white-space: nowrap; }
  .job-where { font-size: 9pt; color: #55606e; font-style: italic; margin-bottom: 4pt; }
  .job-intro { margin-bottom: 4pt; }
  .tech { font-size: 9pt; color: #3c4654; }
  .muted { color: #55606e; }
  .avoid-break { page-break-inside: avoid; }
`;

const section = (title, inner) => `  <section class="avoid-break">
    <h2>${escapeHtml(title)}</h2>
${inner}
  </section>`;

function header(profile, source) {
  const links = source.person.links.map(
    (l) => `<a href="${l.url}">${escapeHtml(l.label)}</a>`,
  );
  const contact = [profile.person.location, source.person.phone, source.person.email, ...links].join(
    ' &nbsp;·&nbsp; ',
  );
  return `  <h1>${escapeHtml(source.person.name)}</h1>
  <p class="title">${escapeHtml(profile.person.title_long)}</p>
  <p class="contact">${contact}</p>`;
}

function jobBlock(profile, job, { detailed }) {
  const bullets = job.bullets
    .map((b) =>
      detailed
        ? `      <li><strong>${escapeHtml(b.lead)}:</strong> ${inlineHtml(b.text)}</li>`
        : `      <li>${inlineHtml(b.text)}</li>`,
    )
    .join('\n');
  const intro = detailed && job.summary ? `    <p class="job-intro muted">${inlineHtml(job.summary)}</p>\n` : '';
  const tech =
    detailed && job.tech?.length
      ? `    <p class="tech"><strong>${escapeHtml(profile.ui.labels.tech_stack_label)}:</strong> ${escapeHtml(job.tech.join(', '))}</p>\n`
      : '';
  const where = [job.company, job.location, job.remote ? `(${profile.ui.labels.remote})` : '']
    .filter(Boolean)
    .join(', ');

  return `  <div class="job">
    <div class="job-head">
      <span class="job-role">${escapeHtml(job.role)}</span>
      <span class="job-when">${escapeHtml(metaLine(profile, job).split(' · ')[0])}</span>
    </div>
    <div class="job-where">${escapeHtml(where)}</div>
${intro}    <ul>
${bullets}
    </ul>
${tech}  </div>`;
}

export function renderPrintHtml({ profile, source, variant }) {
  const detailed = variant === 'cv';
  const s = profile.ui.sections;
  const l = profile.ui.labels;

  const summary = detailed
    ? profile.person.summary.cv.map((p) => `    <p>${inlineHtml(p)}</p>`).join('\n')
    : [
        `    <p>${inlineHtml(profile.person.summary.resume)}</p>`,
        '    <ul>',
        ...profile.person.highlights.map(
          (h) => `      <li><strong>${escapeHtml(h.lead)}:</strong> ${inlineHtml(h.text)}</li>`,
        ),
        '    </ul>',
      ].join('\n');

  const skills = `    <ul>
${profile.skills
  .map((g) => `      <li><strong>${escapeHtml(g.label)}:</strong> ${escapeHtml(g.items.join(', '))}</li>`)
  .join('\n')}
    </ul>`;

  const experience = profile.experience.map((job) => jobBlock(profile, job, { detailed })).join('\n');

  const certifications = `    <ul>
${profile.certifications
  .map(
    (c) =>
      `      <li><strong>${escapeHtml(c.issuer)} (${escapeHtml(c.year)}):</strong> ${escapeHtml(c.items.join(' · '))}</li>`,
  )
  .join('\n')}
    </ul>`;

  const education = profile.education
    .map((e) => `    <p><strong>${escapeHtml(e.school)}</strong><br /><span class="muted">${escapeHtml(e.focus)}</span></p>`)
    .join('\n');

  const languages = `    <p>${profile.languages
    .map((x) => `<strong>${escapeHtml(x.name)}:</strong> ${escapeHtml(x.level)}`)
    .join(' &nbsp;·&nbsp; ')}</p>`;

  return `<!DOCTYPE html>
<!-- ${GENERATED_NOTICE} -->
<html lang="${profile.lang}">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(source.person.name)} — ${escapeHtml(variant.toUpperCase())}</title>
  <style>${CSS}</style>
</head>
<body>
${header(profile, source)}
${section(s.summary, summary)}
${section(detailed ? l.core_skills : l.skills, skills)}
${section(detailed ? l.professional_experience : l.work_experience, experience)}
${section(s.certifications, certifications)}
${section(s.education, education)}
${section(s.languages, languages)}
</body>
</html>
`;
}

export { docHeadline };
