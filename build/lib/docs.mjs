import { GENERATED_NOTICE, fill, listSentence } from './util.mjs';
import { currentJobs, langFile } from './profile.mjs';
import { docHeadline, period } from './format.mjs';

const notice = `<!-- ${GENERATED_NOTICE} -->`;
const HARD_BREAK = '  ';

const badge = ({ name, slug, color, logo, logo_color: logoColor }) => {
  const text = (slug ?? name).replace(/ /g, '%20').replace(/-/g, '--');
  const query = ['style=flat', logo && `logo=${logo}`, logoColor && `logoColor=${logoColor}`]
    .filter(Boolean)
    .join('&');
  return `![${name}](https://img.shields.io/badge/-${text}-${color}?${query})`;
};

const stackLine = (group) => {
  const badges = group.items.filter((i) => i.color).map(badge);
  const plain = group.items.filter((i) => !i.color).map((i) => (i.emoji ? `${i.emoji} ${i.name}` : i.name));
  return [badges.join('  '), plain.join(', ')].filter(Boolean).join('  ');
};

/** GitHub profile README — default language only. */
export function renderReadme({ profile, source }) {
  const roles = currentJobs(profile).map((job) => `**${job.role} at ${job.company}**`);
  const intro = fill(profile.readme.location_line, {
    location: profile.person.location,
    roles: listSentence(roles, profile.ui.labels.and ?? 'and'),
  });

  const currentWork = currentJobs(profile)
    .map((job) => {
      const heading = fill(profile.ui.labels.readme_at_company, { company: job.company });
      const bullets = job.bullets.map((b) => `- **${b.lead}:** ${b.text}`).join('\n');
      return `${heading}\n${bullets}`;
    })
    .join('\n\n');

  const findMe = profile.readme.find_me
    .map((link) => `[${badge(link)}](${link.url})${HARD_BREAK}`)
    .join('\n');

  return `${notice}
# ${profile.readme.greeting}
${profile.person.summary.readme}

${intro}

---

## 🛠️ ${profile.ui.sections.tech_stack}

${profile.readme.tech_stack.map((g) => `**${g.label}:**${HARD_BREAK}\n${stackLine(g)}`).join('\n\n')}

---

## 💼 ${profile.ui.sections.current_work}

${currentWork}

---

## 📌 ${profile.ui.sections.interests}
${profile.interests.map((i) => `- ${i}`).join('\n')}

---

## 📫 ${profile.ui.sections.find_me}
${findMe}

---

> *"${profile.readme.quote}"*
`;
}

const contactBlock = (profile, source) => {
  const links = source.person.links.map((l) => `[${l.name ?? l.id}](${l.url})`);
  return `# ${source.person.name.toUpperCase()}
**${profile.person.title_long}**${HARD_BREAK}
${profile.person.location} | ${source.person.phone}${HARD_BREAK}
${source.person.email} | ${links.join(' | ')}`;
};

/** Compact, one-page-ish resume. */
export function renderResumeMd({ profile, source }) {
  const s = profile.ui.sections;
  const l = profile.ui.labels;

  const jobs = profile.experience
    .map(
      (job) => `**${job.role}**${HARD_BREAK}
${docHeadline(profile, job)}
${job.bullets.map((b) => `- ${b.text}`).join('\n')}`,
    )
    .join('\n\n');

  return `${notice}
${contactBlock(profile, source)}

## ${s.summary.toUpperCase()}
${profile.person.summary.resume}

${profile.person.highlights.map((h) => `- **${h.lead}:** ${h.text}`).join('\n')}

## ${l.skills.toUpperCase()}
${profile.skills.map((g) => `- **${g.label}:** ${g.items.join(', ')}`).join('\n')}

## ${l.work_experience.toUpperCase()}

${jobs}

## ${s.certifications.toUpperCase()}
${profile.certifications.map((c) => `- **${c.issuer} (${c.year}):** ${c.items.join(', ')}`).join('\n')}

## ${s.education.toUpperCase()}
${profile.education.map((e) => `**${e.school}**${HARD_BREAK}\n*${e.focus}*`).join('\n\n')}

## ${s.languages.toUpperCase()}
${profile.languages.map((x) => `- **${x.name}:** ${x.level}`).join('\n')}
`;
}

/** Long-form CV with per-bullet leads and tech stacks. */
export function renderCvMd({ profile, source }) {
  const s = profile.ui.sections;
  const l = profile.ui.labels;

  const jobs = profile.experience
    .map((job) => {
      const head = `**${job.role}**${HARD_BREAK}\n${docHeadline(profile, job)}${HARD_BREAK}`;
      const intro = job.summary ? `\n${job.summary}\n\n` : '\n';
      const bullets = job.bullets.map((b) => `* **${b.lead}:** ${b.text}`).join('\n');
      const tech = job.tech?.length ? `\n* **${l.tech_stack_label}:** ${job.tech.join(', ')}.` : '';
      return `${head}${intro}${bullets}${tech}`;
    })
    .join('\n\n');

  return `${notice}
${contactBlock(profile, source)}

## ${s.summary.toUpperCase()}
${profile.person.summary.cv.join('\n\n')}

## ${l.core_skills.toUpperCase()}
${profile.skills.map((g) => `- **${g.label}:** ${g.items.join(', ')}`).join('\n')}

---

## ${l.professional_experience.toUpperCase()}

${jobs}

---

## ${s.certifications.toUpperCase()}
${profile.certifications.map((c) => `* **${c.issuer} (${c.year}):** ${c.items.join(' | ')}`).join('\n')}

## ${s.education.toUpperCase()}
${profile.education.map((e) => `**${e.school}**${HARD_BREAK}\n*${e.focus}*`).join('\n\n')}

## ${s.languages.toUpperCase()}
${profile.languages.map((x) => `**${x.name}:** ${x.level}`).join(' | ')}
`;
}

export const docFiles = ({ profile, source, lang }) => [
  { path: langFile(source, lang, 'assets/artifacts/resume.md'), text: renderResumeMd({ profile, source }) },
  { path: langFile(source, lang, 'assets/artifacts/cv.md'), text: renderCvMd({ profile, source }) },
];

export { period };
