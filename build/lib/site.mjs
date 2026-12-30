import { GENERATED_NOTICE, dirUrl, escapeHtml, inlineHtml, relUrl } from './util.mjs';
import { langDir } from './profile.mjs';
import { educationLines, metaLine } from './format.mjs';
import { cvSubjects, founderCv } from './cv.mjs';

const PAGES = { home: '', team: 'team', cv: 'cv' };

const indent = (html, pad) =>
  html
    .split('\n')
    .map((line) => (line.trim() ? pad + line : line))
    .join('\n');

function head({ profile, source, lang, dir, pagePath, title, description }) {
  const asset = (p) => relUrl(dir, p);
  const alternates = (source.site.languages ?? [])
    .map((code) => {
      const target = langDir(source, code, pagePath);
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

function nav({ profile, source, lang, dir, active, pagePath }) {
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
    const href = dirUrl(dir, langDir(source, code, pagePath));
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
<p class="company-name">${escapeHtml(profile.company.headline ?? profile.company.subtitle)}</p>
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
${renderServices(profile.company.services, profile.ui.sections.services)}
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
        pagePath: PAGES.home,
        title: `${source.company.name} | ${profile.company.subtitle}`,
        description: profile.company.subtitle,
      }),
      nav: nav({ profile, source, lang, dir, active: 'home', pagePath: PAGES.home }),
      footer: footer(profile, source),
    },
    body,
  );
}

function renderServices(services, heading) {
  if (!services?.groups?.length) return '';
  const groups = services.groups
    .map(
      (group) => `  <div class="subsection service-group">
    <p class="job-title">${escapeHtml(group.label)}</p>
    <ul>
${group.items.map((item) => `      <li>${inlineHtml(item)}</li>`).join('\n')}
    </ul>
  </div>`,
    )
    .join('\n');
  const notes = [services.engagement, services.authorization]
    .filter(Boolean)
    .map((note) => `  <p>${inlineHtml(note)}</p>`)
    .join('\n');
  return `<div class="section services">
  <h2>${escapeHtml(heading)}</h2>
${groups}
${notes}
</div>
`;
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
  const displayName = member.localized_names?.[lang] ?? localized.name ?? member.name;
  const links = member.links ?? [];
  const internalCv = member.page ? dirUrl(dir, langDir(source, lang, member.page)) : '';
  const externalCv = links.find((link) => link.id === 'cv');
  const profileLinks = links.filter((link) => link.id !== 'cv' && link.id !== 'website');
  const linksHtml = profileLinks.length
    ? `    <p class="team-links">
${profileLinks
  .map((link) => `      <a href="${escapeHtml(link.url)}" target="_blank">${escapeHtml(link.name)}</a>`)
  .join('\n')}
    </p>
`
    : '';
  const cvHref = internalCv || externalCv?.url || '';
  const cvExternal = !internalCv && Boolean(externalCv);
  const nameHtml = cvHref
    ? `<a href="${escapeHtml(cvHref)}"${cvExternal ? ' target="_blank"' : ''}>${escapeHtml(displayName)}</a>`
    : escapeHtml(displayName);
  const cta = cvHref
    ? `    <a href="${escapeHtml(cvHref)}" class="download"${cvExternal ? ' target="_blank"' : ''}>${escapeHtml(profile.ui.labels.view_cv)}</a>`
    : '';

  return `  <div class="team-card">
    <img class="team-avatar" src="${asset(member.photo)}" alt="${escapeHtml(displayName)}" />
    <p class="team-name">${nameHtml}</p>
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
        pagePath: PAGES.team,
        title: `${profile.ui.nav.team} | ${source.company.name}`,
        description: profile.company.team_tagline,
      }),
      nav: nav({ profile, source, lang, dir, active: 'team', pagePath: PAGES.team }),
      footer: footer(profile, source),
    },
    body,
  );
}

export function renderCv({ profile, source, lang, subject = founderCv(profile, source, lang) }) {
  const dir = langDir(source, lang, subject.page);
  const asset = (p) => relUrl(dir, p);
  const label = profile.ui.labels;

  const contacts = [
    subject.email ? `<a href="mailto:${subject.email}">${subject.email}</a>` : '',
    ...subject.links.map((l) => `<a href="${l.url}" target="_blank">${escapeHtml(l.label)}</a>`),
  ]
    .filter(Boolean)
    .join(' | ');

  const job = (entry) => {
    const bullets = (entry.bullets ?? []).map((b) => `      <li>${inlineHtml(b.text)}</li>`);
    if (entry.tech?.length) {
      bullets.push(
        `      <li><strong>${escapeHtml(label.technologies)}:</strong> ${escapeHtml(entry.tech.join(', '))}</li>`,
      );
    }
    const list = bullets.length
      ? `    <ul>
${bullets.join('\n')}
    </ul>`
      : '';
    return `  <div class="subsection">
    <p class="job-title">${escapeHtml(entry.role)} — ${escapeHtml(entry.company)}</p>
    <p class="job-meta">${escapeHtml(metaLine(profile, entry))}</p>${list ? `\n${list}` : ''}
  </div>`;
  };

  const downloads = [
    subject.pdf?.resume
      ? `<a href="${asset(subject.pdf.resume)}" class="download">${escapeHtml(label.download_resume)}</a>`
      : '',
    subject.pdf?.cv
      ? `<a href="${asset(subject.pdf.cv)}" class="download">${escapeHtml(label.download_cv)}</a>`
      : '',
  ]
    .filter(Boolean)
    .join(' | ');

  const achievements = subject.achievements?.length
    ? `
<div class="section">
  <h2>${escapeHtml(profile.ui.sections.achievements)}</h2>
  <ul>
${subject.achievements.map((item) => `    <li>${inlineHtml(typeof item === 'string' ? item : item.text)}</li>`).join('\n')}
  </ul>
</div>`
    : '';

  const certifications = subject.certifications?.length
    ? `<div class="section">
  <h2>${escapeHtml(profile.ui.sections.certifications)}</h2>
  <ul>
${subject.certifications
  .map(
    (c) =>
      `    <li><strong>${escapeHtml(c.issuer)} (${escapeHtml(c.year)}):</strong> ${escapeHtml(c.items.join(', '))}</li>`,
  )
  .join('\n')}
  </ul>
</div>`
    : '';

  const body = `<div class="site-header">
  <img class="logo" src="${asset(source.site.logo)}" alt="${escapeHtml(subject.name)} logo" />
  <h1>${escapeHtml(subject.name)}</h1>
</div>
<img class="profile-photo" src="${asset(subject.photo)}" alt="${escapeHtml(subject.name)}" />
<p><strong>${escapeHtml(subject.title)}</strong></p>
<p class="small">${escapeHtml(subject.location)} | ${contacts}</p>
${downloads}

<div class="section">
  <h2>${escapeHtml(profile.ui.sections.summary)}</h2>
  <p>${inlineHtml(subject.summary.site)}</p>
</div>
${achievements ? `${achievements}\n` : ''}
${subject.services?.groups?.length ? `${renderServices(subject.services, profile.ui.sections.services)}\n` : ''}<div class="section">
  <h2>${escapeHtml(profile.ui.sections.skills)}</h2>
  <ul>
${subject.skills
  .map((g) => `    <li><strong>${escapeHtml(g.label)}:</strong> ${escapeHtml(g.items.join(', '))}</li>`)
  .join('\n')}
  </ul>
</div>

<div class="section">
  <h2>${escapeHtml(profile.ui.sections.experience)}</h2>

${subject.experience.map(job).join('\n\n')}
</div>

<div class="section">
  <h2>${escapeHtml(profile.ui.sections.education)}</h2>
${subject.education
  .map((e) => `  <p>${educationLines(profile, e).map(escapeHtml).join('<br />')}</p>`)
  .join('\n')}
</div>
${certifications ? `\n${certifications}\n\n` : '\n'}<div class="section">
  <h2>${escapeHtml(profile.ui.sections.languages)}</h2>
  <ul>
${subject.languages.map((l) => `    <li><strong>${escapeHtml(l.name)}:</strong> ${escapeHtml(l.level)}</li>`).join('\n')}
  </ul>
</div>`;

  return shell(
    {
      head: head({
        profile,
        source,
        lang,
        dir,
        pagePath: subject.page,
        title: `${subject.name} - ${subject.title} - CV`,
        description: subject.summary.resume ?? subject.summary.site,
      }),
      nav: nav({
        profile,
        source,
        lang,
        dir,
        active: subject.kind === 'founder' ? 'cv' : '',
        pagePath: subject.page,
      }),
      footer: footer(profile, source),
    },
    body,
  );
}

export const sitePages = ({ profile, source, lang }) => [
  { path: `${langDir(source, lang, PAGES.home)}/index.html`.replace(/^\.\//, ''), html: renderCompany({ profile, source, lang }) },
  { path: `${langDir(source, lang, PAGES.team)}/index.html`, html: renderTeam({ profile, source, lang }) },
  ...cvSubjects(profile, source, lang).map((subject) => ({
    path: `${langDir(source, lang, subject.page)}/index.html`,
    html: renderCv({ profile, source, lang, subject }),
  })),
];
