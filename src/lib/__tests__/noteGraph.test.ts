// @vitest-environment node
import { expect, it } from 'vitest';
import { extractLinks, resolveLinks } from '../noteGraph';

it('indexes prose, relative links, aliased headings and embeds without indexing code', () => {
  const prose = [
    '[[One#Summary|First]] [[One]] ![[Two]] [three](../Courses/A%20note.md#Part)',
    '[external](https://example.com/Four.md) [[#Section]] `[[Five]]`',
    '~~~md', '[[Six]]', '~~~',
  ].join('\n');
  expect(extractLinks(prose, 'Wiki/Home')).toEqual(['One', 'Two', 'Courses/A note']);
});

it('keeps canonical links, deduplicates references and omits unknown and hidden targets', () => {
  const notes = ['Wiki/Home', 'A/One', 'B/One', 'Wiki/Two'].map(slug => ({ slug, title: slug, links: [] as string[] }));
  notes[0].links = ['B/One', 'two', 'Wiki/Two', 'Home', 'Unknown', '_hidden/One'];
  expect(resolveLinks(notes)[0].links).toEqual(['B/One', 'Wiki/Two']);
});
