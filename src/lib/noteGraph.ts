import { posix } from 'node:path';
import { mapOutsideCode } from './vaultMarkdown';

export interface GraphNote {
  slug: string;
  title: string;
  links: string[];
}

/** Collect targets from prose only. Link labels, sections and code are not nodes. */
export function extractLinks(body: string, source: string) {
  const targets = new Set<string>();
  mapOutsideCode(body, prose => {
    for (const [, target] of prose.matchAll(/(?<!\\)\[\[([^\]\n]+)\]\]/g)) {
      const slug = target.split(/[|#]/)[0].trim().replace(/\.md$/i, '');
      if (slug) targets.add(slug);
    }
    for (const [, href] of prose.matchAll(/(?<!!)\[[^\]\n]+\]\(<?((?:[^()<>\n]|\([^()\n]*\))+?\.md)(?:#[^)>\n]*)?>?\)/gi)) {
      let path = href;
      try { path = decodeURIComponent(href); } catch { /* literal percent */ }
      if (/^(?:[a-z][\w+.-]*:|\/\/)/i.test(path)) continue;
      const slug = posix.resolve('/', posix.dirname(source), path).slice(1, -3);
      targets.add(slug);
    }
    return '';
  });
  return [...targets];
}

/** Only send edges between readable, indexed notes. Match the reader's basename fallback. */
export function resolveLinks(notes: GraphNote[]): GraphNote[] {
  const exact = new Map<string, string>();
  const names = new Map<string, string>();
  for (const { slug } of notes) {
    exact.set(slug.toLowerCase(), slug);
    const name = posix.basename(slug).toLowerCase();
    if (!names.has(name)) names.set(name, slug);
  }
  return notes.map(({ slug, title, links }) => {
    const resolved = new Set<string>();
    for (const link of links) {
      if (link.split('/').some(part => /^[._]/.test(part))) continue;
      const target = exact.get(link.toLowerCase()) ?? names.get(posix.basename(link).toLowerCase());
      if (target && target !== slug) resolved.add(target);
    }
    return { slug, title, links: [...resolved] };
  });
}
