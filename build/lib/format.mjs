/** Date + period formatting shared by every renderer. */

export function formatDate(profile, value) {
  const raw = String(value ?? '').trim();
  if (!raw) return '';
  if (raw === 'present') return profile.ui.labels.present;
  const [year, month] = raw.split('-');
  if (!month) return year;
  const name = profile.ui.months[Number(month) - 1] ?? month;
  return `${name} ${year}`;
}

export const period = (profile, job) =>
  `${formatDate(profile, job.start)} – ${formatDate(profile, job.end)}`;

export function place(profile, job) {
  const parts = [];
  if (job.location) parts.push(job.location);
  if (job.remote) parts.push(`(${profile.ui.labels.remote})`);
  return parts.join(' ');
}

/** "July 2026 – Present · San Diego, CA (Remote)" */
export function metaLine(profile, job) {
  const where = place(profile, job);
  return where ? `${period(profile, job)} · ${where}` : period(profile, job);
}

/** "*Improvado, San Diego, CA (Remote)* | July 2026 – Present" for markdown docs */
export function docHeadline(profile, job) {
  const where = [job.company, place(profile, job)].filter(Boolean).join(', ');
  return `*${where}* | ${period(profile, job)}`;
}

export const skillLine = (group) => `${group.label}: ${group.items.join(', ')}`;

/** Education line: school, focus, and optional dates. */
export function educationLines(profile, entry) {
  const lines = [entry.school, entry.focus].filter(Boolean);
  if (entry.start || entry.end) lines.push(period(profile, entry));
  return lines;
}
