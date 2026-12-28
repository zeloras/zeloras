import { GENERATED_NOTICE, fill, listSentence } from './util.mjs';
import { currentJobs } from './profile.mjs';
import { cvSubjects, founderCv } from './cv.mjs';
import { docHeadline, educationLines, period } from './format.mjs';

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

const contactBlock = (subject) => {
  const links = (subject.links ?? []).map((l) => `[${l.name ?? l.id}](${l.url})`);
  const identity = [subject.location, subject.phone].filter(Boolean).join(' | ');
  const reach = [subject.email, ...links].filter(Boolean).join(' | ');
  return `# ${subject.name.toUpperCase()}
**${subject.title_long}**${HARD_BREAK}
${identity}${HARD_BREAK}
${reach}`;
};

const highlightLines = (subject) => {
  if (subject.highlights?.length && subject.highlights[0]?.lead) {
    return subject.highlights.map((h) => `- **${h.lead}:** ${h.text}`).join('\n');
  }
  const items = subject.achievements?.length ? subject.achievements : subject.highlights ?? [];
  return items.map((item) => `- ${typeof item === 'string' ? item : item.text}`).join('\n');
};

const servicesMd = (subject, sections) => {
  if (!subject.services?.groups?.length) return '';
  const groups = subject.services.groups
    .map((group) => `**${group.label}**\n${group.items.map((item) => `- ${item}`).join('\n')}`)
    .join('\n\n');
  const notes = [subject.services.engagement, subject.services.authorization].filter(Boolean).join('\n\n');
  return `\n## ${(sections.services ?? 'Services').toUpperCase()}\n${groups}${notes ? `\n\n${notes}` : ''}\n`;
};

const educationMd = (profile, education, { italicFocus = true } = {}) =>
  education
    .map((e) => {
      const extra = educationLines(profile, e).slice(1);
      const focus = italicFocus ? extra.map((line, i) => (i === 0 ? `*${line}*` : line)).join(HARD_BREAK + '\n') : extra.join(HARD_BREAK + '\n');
      return `**${e.school}**${HARD_BREAK}\n${focus}`;
    })
    .join('\n\n');

/** Compact, one-page-ish resume. */
export function renderResumeMd({ profile, source, subject = founderCv(profile, source) }) {
  const s = profile.ui.sections;
  const l = profile.ui.labels;

  const jobs = subject.experience
    .map((job) => {
      const bullets = (job.bullets ?? []).map((b) => `- ${b.text}`).join('\n');
      return `**${job.role}**${HARD_BREAK}
${docHeadline(profile, job)}${bullets ? `\n${bullets}` : ''}`;
    })
    .join('\n\n');

  const highlights = highlightLines(subject);
  const services = servicesMd(subject, s);
  const certifications = subject.certifications?.length
    ? `\n## ${s.certifications.toUpperCase()}\n${subject.certifications.map((c) => `- **${c.issuer} (${c.year}):** ${c.items.join(', ')}`).join('\n')}\n`
    : '';

  return `${notice}
${contactBlock(subject)}

## ${s.summary.toUpperCase()}
${subject.summary.resume ?? subject.summary.site}
${highlights ? `\n${highlights}\n` : '\n'}${services}
## ${l.skills.toUpperCase()}
${subject.skills.map((g) => `- **${g.label}:** ${g.items.join(', ')}`).join('\n')}

## ${l.work_experience.toUpperCase()}

${jobs}
${certifications}
## ${s.education.toUpperCase()}
${educationMd(profile, subject.education)}

## ${s.languages.toUpperCase()}
${subject.languages.map((x) => `- **${x.name}:** ${x.level}`).join('\n')}
`;
}

/** Long-form CV with per-bullet leads and tech stacks. */
export function renderCvMd({ profile, source, subject = founderCv(profile, source) }) {
  const s = profile.ui.sections;
  const l = profile.ui.labels;

  const jobs = subject.experience
    .map((job) => {
      const head = `**${job.role}**${HARD_BREAK}\n${docHeadline(profile, job)}${HARD_BREAK}`;
      const intro = job.summary ? `\n${job.summary}\n\n` : '\n';
      const bullets = (job.bullets ?? []).map((b) => `* **${b.lead}:** ${b.text}`).join('\n');
      const tech = job.tech?.length ? `\n* **${l.tech_stack_label}:** ${job.tech.join(', ')}.` : '';
      return `${head}${intro}${bullets}${tech}`.replace(/\n+$/, '');
    })
    .join('\n\n');

  const summary = Array.isArray(subject.summary.cv)
    ? subject.summary.cv.join('\n\n')
    : (subject.summary.cv ?? subject.summary.site ?? '');

  const achievements = subject.achievements?.length
    ? `\n## ${(s.achievements ?? 'Key Achievements').toUpperCase()}\n${subject.achievements.map((item) => `- ${typeof item === 'string' ? item : item.text}`).join('\n')}\n`
    : '';

  const certifications = subject.certifications?.length
    ? `\n## ${s.certifications.toUpperCase()}\n${subject.certifications.map((c) => `* **${c.issuer} (${c.year}):** ${c.items.join(' | ')}`).join('\n')}\n`
    : '';

  return `${notice}
${contactBlock(subject)}

## ${s.summary.toUpperCase()}
${summary}
${achievements}${servicesMd(subject, s)}
## ${l.core_skills.toUpperCase()}
${subject.skills.map((g) => `- **${g.label}:** ${g.items.join(', ')}`).join('\n')}

---

## ${l.professional_experience.toUpperCase()}

${jobs}

---
${certifications}
## ${s.education.toUpperCase()}
${educationMd(profile, subject.education)}

## ${s.languages.toUpperCase()}
${subject.languages.map((x) => `**${x.name}:** ${x.level}`).join(' | ')}
`;
}

export const docFiles = ({ profile, source, lang }) =>
  cvSubjects(profile, source, lang).flatMap((subject) => [
    { path: subject.artifacts.resume, text: renderResumeMd({ profile, source, subject }) },
    { path: subject.artifacts.cv, text: renderCvMd({ profile, source, subject }) },
  ]);

export { period };
