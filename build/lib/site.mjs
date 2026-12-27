import { GENERATED_NOTICE, dirUrl, escapeHtml, inlineHtml, relUrl } from './util.mjs';
import { langDir, langFile } from './profile.mjs';
import { metaLine } from './format.mjs';

const PAGES = { home: '', team: 'team', cv: 'cv' };

const indent = (html, pad) =>
  html
    .split('\n')
    .map((line) => (line.trim() ? pad + line : line))
    .join('\n');

function head({ profile, source, lang, dir, title, description }) {
  const asset = (p) => relUrl(dir, p);
  const page = Object.entries(PAGES).find(([, d]) => d === dir.split('/').slice(-1)[0])?.[0];
  const alternates = (source.site.languages ?? [])
    .map((code) => {
      const target = langDir(source, code, PAGES[page] ?? '');
      const href = `${source.site.base_url.replace(/\/$/, '')}/${target === '.' ? '' : `${target}/`}`;
      return `  <link rel="alternate" hreflang="${code}" href="${href}" />`;
    })
    .join('\n');

  return `<!DOCTYPE html>
<!-- ${GENERATED_NOTICE} -->
<html lang="${lang}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(title)}</title>
  <meta name="description" content="${escapeHtml(description)}" />
  <link rel="icon" href="${asset(source.site.logo)}" type="image/png" />
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600&display=swap" rel="stylesheet" />
  <link rel="stylesheet" href="${asset('assets/css/styles.css')}" />
${alternates}
</head>`;
}

function nav({ profile, source, lang, dir, active }) {
  const item = (key, label) => {
    const href = dirUrl(dir, langDir(source, lang, PAGES[key]));
    const cls = key === active ? ' class="active"' : '';
    return `        <li><a href="${href}"${cls}>${escapeHtml(label)}</a></li>`;
  };

  const langs = source.site.languages ?? [];
  const switcher =
    langs.length < 2
      ? ''
      : `
      <ul class="lang-switch">
${langs
  .map((code) => {
    const href = dirUrl(dir, langDir(source, code, PAGES[active]));
    const cls = code === lang ? ' class="active"' : '';
    const label = source.site.language_names?.[code] ?? code;
    return `        <li><a href="${href}"${cls} hreflang="${code}" title="${escapeHtml(label)}">${code.toUpperCase()}</a></li>`;
  })
  .join('\n')}
      </ul>`;

  return `    <nav>
      <ul>
${item('home', profile.ui.nav.company)}
${item('team', profile.ui.nav.team)}
${item('cv', profile.ui.nav.cv)}
      </ul>${switcher}
    </nav>`;
}

const footer = (profile, source) => `    <footer>
      <p>&copy; ${source.site.copyright_year} ${escapeHtml(source.company.name)}. ${escapeHtml(profile.ui.labels.rights)}</p>
      <p>${escapeHtml(profile.ui.labels.contact)}: <a href="mailto:${source.company.details.email}">${source.company.details.email}</a></p>
    </footer>`;

const shell = (parts, body) => `${parts.head}
<body>
  <div class="container">
${parts.nav}

${indent(body, '    ')}

${parts.footer}
  </div>
</body>
</html>
`;

export function renderCompany({ profile, source, lang }) {
  const dir = langDir(source, lang, PAGES.home);
  const asset = (p) => relUrl(dir, p);
  const d = source.company.details;
  const label = profile.ui.labels;

  const body = `<div class="site-header">
  <img class="logo" src="${asset(source.site.logo)}" alt="${escapeHtml(source.company.name)} logo" />
  <h1>${escapeHtml(source.company.name)}</h1>
</div>
<p class="company-name">${escapeHtml(profile.company.subtitle)}</p>
<p class="tagline">${escapeHtml(profile.company.tagline)}</p>

<div class="section">
  <h2>${escapeHtml(profile.ui.sections.overview)}</h2>
${profile.company.overview.map((p) => `  <p>${inlineHtml(p)}</p>`).join('\n')}
</div>

<div class="section specialties">
  <h2>${escapeHtml(profile.ui.sections.specialties)}</h2>
  <ul class="specialty-list">
${profile.company.specialties.map((s) => `    <li>${inlineHtml(s)}</li>`).join('\n')}
  </ul>
</div>

<div class="section">
  <h2>${escapeHtml(profile.ui.sections.company_details)}</h2>
  <div class="meta-grid">
    <div class="meta-item"><strong>${escapeHtml(label.company)}:</strong> ${escapeHtml(source.company.name)}</div>
    <div class="meta-item"><strong>${escapeHtml(label.founder)}:</strong> ${escapeHtml(d.founder)}</div>
    <div class="meta-item"><strong>${escapeHtml(label.website)}:</strong> <a href="${d.website}" target="_blank">${escapeHtml(d.website_label)}</a></div>
    <div class="meta-item"><strong>${escapeHtml(label.email)}:</strong> <a href="mailto:${d.email}">${d.email}</a></div>
    <div class="meta-item"><strong>${escapeHtml(label.industry)}:</strong> ${escapeHtml(profile.company.details.industry)}</div>
    <div class="meta-item"><strong>${escapeHtml(label.company_size)}:</strong> ${escapeHtml(profile.company.details.size)}</div>
    <div class="meta-item"><strong>${escapeHtml(label.address)}:</strong> ${escapeHtml(profile.company.details.address)}</div>
    <div class="meta-item"><strong>${escapeHtml(label.founded)}:</strong> ${escapeHtml(d.founded)}</div>
  </div>
</div>`;

  return shell(
    {
      head: head({
        profile,
        source,
        lang,
        dir,
        title: `${source.company.name} — ${profile.company.subtitle}`,
        description: profile.company.tagline,
      }),
      nav: nav({ profile, source, lang, dir, active: 'home' }),
      footer: footer(profile, source),
    },
    body,
  );
}

function teamMembers(source) {
  return source.team?.length ? source.team : [{ id: 'person', from: 'person', page: 'cv' }];
}

function renderTeamCard({ member, localized, profile, source, lang, dir }) {
  const asset = (p) => relUrl(dir, p);

  if (member.from === 'person') {
    const href = dirUrl(dir, langDir(source, lang, member.page || PAGES.cv));
    return `  <a href="${href}" class="team-card">
    <img class="team-avatar" src="${asset(source.person.photo)}" alt="${escapeHtml(source.person.name)}" />
    <p class="team-name">${escapeHtml(source.person.name)}</p>
    <p class="team-role">${escapeHtml(profile.person.title)}</p>
    <p class="team-location">${escapeHtml(profile.person.location)}</p>
    <span class="download">${escapeHtml(profile.ui.labels.view_cv)}</span>
  </a>`;
  }

  const role = [localized.role, member.engagement].filter(Boolean).join(' · ');
  const links = member.links ?? [];
  const cvLink = links.find((link) => link.id === 'cv');
  const profileLinks = links.filter((link) => link.id !== 'cv');
  const linksHtml = profileLinks.length
    ? `    <p class="team-links">
${profileLinks
  .map((link) => `      <a href="${escapeHtml(link.url)}" target="_blank">${escapeHtml(link.name)}</a>`)
  .join('\n')}
    </p>
`
    : '';
  const cta = cvLink
    ? `    <a href="${escapeHtml(cvLink.url)}" class="download" target="_blank">${escapeHtml(profile.ui.labels.view_cv)}</a>`
    : '';

  return `  <div class="team-card">
    <img class="team-avatar" src="${asset(member.photo)}" alt="${escapeHtml(member.name)}" />
    <p class="team-name">${escapeHtml(member.name)}</p>
    <p class="team-role">${escapeHtml(role)}</p>
    <p class="team-location">${escapeHtml(localized.location ?? member.location)}</p>
${linksHtml}${cta}
  </div>`;
}

export function renderTeam({ profile, source, lang }) {
  const dir = langDir(source, lang, PAGES.team);
  const asset = (p) => relUrl(dir, p);
  const cards = teamMembers(source)
    .map((member, i) =>
      renderTeamCard({
        member,
        localized: profile.team?.[i] ?? member,
        profile,
        source,
        lang,
        dir,
      }),
    )
    .join('\n');

  const body = `<div class="site-header">
  <img class="logo" src="${asset(source.site.logo)}" alt="${escapeHtml(source.company.name)} logo" />
  <h1>${escapeHtml(profile.ui.sections.our_team)}</h1>
</div>
<p class="tagline">${escapeHtml(profile.company.team_tagline)}</p>

<div class="team-grid">
${cards}
</div>`;

  return shell(
    {
      head: head({
        profile,
        source,
        lang,
        dir,
        title: `${profile.ui.nav.team} | ${source.company.name}`,
        description: profile.company.team_tagline,
      }),
      nav: nav({ profile, source, lang, dir, active: 'team' }),
      footer: footer(profile, source),
    },
    body,
  );
}

export function renderCv({ profile, source, lang }) {
  const dir = langDir(source, lang, PAGES.cv);
  const asset = (p) => relUrl(dir, p);
  const label = profile.ui.labels;

  const contacts = [
    `<a href="mailto:${source.person.email}">${source.person.email}</a>`,
    ...source.person.links.map((l) => `<a href="${l.url}" target="_blank">${escapeHtml(l.label)}</a>`),
  ].join(' | ');

  const job = (entry) => {
    const bullets = entry.bullets.map((b) => `      <li>${inlineHtml(b.text)}</li>`);
    if (entry.tech?.length) {
      bullets.push(
        `      <li><strong>${escapeHtml(label.technologies)}:</strong> ${escapeHtml(entry.tech.join(', '))}</li>`,
      );
    }
    return `  <div class="subsection">
    <p class="job-title">${escapeHtml(entry.role)} — ${escapeHtml(entry.company)}</p>
    <p class="job-meta">${escapeHtml(metaLine(profile, entry))}</p>
    <ul>
${bullets.join('\n')}
    </ul>
  </div>`;
  };

  const body = `<div class="site-header">
  <img class="logo" src="${asset(source.site.logo)}" alt="${escapeHtml(source.person.name)} logo" />
  <h1>${escapeHtml(source.person.name)}</h1>
</div>
<img class="profile-photo" src="${asset(source.person.photo)}" alt="${escapeHtml(source.person.name)}" />
<p><strong>${escapeHtml(profile.person.title)}</strong></p>
<p class="small">${escapeHtml(profile.person.location)} | ${contacts}</p>
<a href="${asset(langFile(source, lang, 'assets/pdf/resume.pdf'))}" class="download">${escapeHtml(label.download_resume)}</a> | <a href="${asset(langFile(source, lang, 'assets/pdf/cv.pdf'))}" class="download">${escapeHtml(label.download_cv)}</a>

<div class="section">
  <h2>${escapeHtml(profile.ui.sections.summary)}</h2>
  <p>${inlineHtml(profile.person.summary.site)}</p>
</div>

<div class="section">
  <h2>${escapeHtml(profile.ui.sections.skills)}</h2>
  <ul>
${profile.skills
  .map((g) => `    <li><strong>${escapeHtml(g.label)}:</strong> ${escapeHtml(g.items.join(', '))}</li>`)
  .join('\n')}
  </ul>
</div>

<div class="section">
  <h2>${escapeHtml(profile.ui.sections.experience)}</h2>

${profile.experience.map(job).join('\n\n')}
</div>

<div class="section">
  <h2>${escapeHtml(profile.ui.sections.education)}</h2>
${profile.education
  .map((e) => `  <p>${escapeHtml(e.school)}<br />${escapeHtml(e.focus)}</p>`)
  .join('\n')}
</div>

<div class="section">
  <h2>${escapeHtml(profile.ui.sections.certifications)}</h2>
  <ul>
${profile.certifications
  .map(
    (c) =>
      `    <li><strong>${escapeHtml(c.issuer)} (${escapeHtml(c.year)}):</strong> ${escapeHtml(c.items.join(', '))}</li>`,
  )
  .join('\n')}
  </ul>
</div>

<div class="section">
  <h2>${escapeHtml(profile.ui.sections.languages)}</h2>
  <ul>
${profile.languages.map((l) => `    <li><strong>${escapeHtml(l.name)}:</strong> ${escapeHtml(l.level)}</li>`).join('\n')}
  </ul>
</div>`;

  return shell(
    {
      head: head({
        profile,
        source,
        lang,
        dir,
        title: `${source.person.name} - ${profile.person.title} - CV`,
        description: profile.person.summary.resume,
      }),
      nav: nav({ profile, source, lang, dir, active: 'cv' }),
      footer: footer(profile, source),
    },
    body,
  );
}

export const sitePages = ({ profile, source, lang }) => [
  { path: `${langDir(source, lang, PAGES.home)}/index.html`.replace(/^\.\//, ''), html: renderCompany({ profile, source, lang }) },
  { path: `${langDir(source, lang, PAGES.team)}/index.html`, html: renderTeam({ profile, source, lang }) },
  { path: `${langDir(source, lang, PAGES.cv)}/index.html`, html: renderCv({ profile, source, lang }) },
];
