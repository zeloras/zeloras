import { langFile } from './profile.mjs';

const founderPdfs = {
  resume: 'assets/pdf/resume.pdf',
  cv: 'assets/pdf/cv.pdf',
};

function pdfPaths(source, lang, stem) {
  const resume = stem ? `assets/pdf/resume.${stem}.pdf` : founderPdfs.resume;
  const cv = stem ? `assets/pdf/cv.${stem}.pdf` : founderPdfs.cv;
  return {
    resume: langFile(source, lang, resume),
    cv: langFile(source, lang, cv),
  };
}

function artifactPaths(source, lang, stem) {
  const resume = stem ? `assets/artifacts/resume.${stem}.md` : 'assets/artifacts/resume.md';
  const cv = stem ? `assets/artifacts/cv.${stem}.md` : 'assets/artifacts/cv.md';
  return {
    resume: langFile(source, lang, resume),
    cv: langFile(source, lang, cv),
  };
}

/** Founder CV — sourced from the top-level person/skills/experience blocks. */
export function founderCv(profile, source, lang = profile.lang) {
  return {
    kind: 'founder',
    slug: null,
    page: 'cv',
    name: source.person.name,
    title: profile.person.title,
    title_long: profile.person.title_long,
    location: profile.person.location,
    email: source.company?.details?.email ?? source.person.email,
    phone: null,
    photo: source.person.photo,
    links: source.person.links ?? [],
    summary: profile.person.summary,
    highlights: profile.person.highlights ?? [],
    achievements: [],
    skills: profile.skills ?? [],
    experience: profile.experience ?? [],
    education: profile.education ?? [],
    certifications: profile.certifications ?? [],
    languages: profile.languages ?? [],
    pdf: pdfPaths(source, lang, null),
    artifacts: artifactPaths(source, lang, null),
  };
}

/** Partner / extra team CV. Identity fields stay on the English source member. */
export function memberCv(localized, sourceMember, profile, source, lang = profile.lang) {
  const slug = sourceMember.slug || sourceMember.page.split('/').pop();
  return {
    kind: 'partner',
    slug,
    page: sourceMember.page,
    name: sourceMember.localized_names?.[lang] ?? localized.name ?? sourceMember.name,
    title: localized.title ?? localized.role,
    title_long: localized.title_long ?? localized.title ?? localized.role,
    location: localized.location ?? sourceMember.location,
    email: sourceMember.email,
    phone: sourceMember.phone,
    photo: sourceMember.photo,
    links: sourceMember.links ?? [],
    engagement: sourceMember.engagement,
    summary: localized.summary ?? {},
    highlights: localized.highlights ?? localized.achievements ?? [],
    achievements: localized.achievements ?? [],
    services: localized.services ?? profile.company?.services ?? null,
    skills: localized.skills ?? [],
    experience: localized.experience ?? [],
    education: localized.education ?? [],
    certifications: localized.certifications ?? [],
    languages: localized.languages ?? [],
    pdf: pdfPaths(source, lang, slug),
    artifacts: artifactPaths(source, lang, slug),
  };
}

/** Every CV the site should publish: founder first, then team members with a page. */
export function cvSubjects(profile, source, lang = profile.lang) {
  const subjects = [founderCv(profile, source, lang)];
  (source.team ?? []).forEach((member, i) => {
    if (member.from === 'person' || !member.page) return;
    subjects.push(memberCv(profile.team?.[i] ?? member, member, profile, source, lang));
  });
  return subjects;
}
