import test from 'node:test';
import assert from 'node:assert/strict';

import { NoteIndex, plainText, traitsOf } from '../src/suggest.ts';
import type { NoteFacts } from '../src/suggest.ts';

const note = (path: string, over: Partial<NoteFacts> = {}): NoteFacts => ({ path, tags: [], properties: {}, headings: [], links: [], text: '', ...over });

const VAULT: NoteFacts[] = [
  note('Recipes/Lentil soup.md', { tags: ['#food'], headings: ['Ingredients', 'Steps'], text: 'Chop the onion and simmer the lentils in the pan.' }),
  note('Recipes/Tomato pasta.md', { tags: ['#food'], headings: ['Ingredients', 'Steps'], text: 'Boil the pasta, fry the garlic, add the tomato to the pan.' }),
  note('Recipes/Garlic bread.md', { headings: ['Ingredients', 'Steps'], text: 'Butter, garlic and a hot oven.' }),
  note('Meetings/2026-11-02 Design.md', { properties: { attendees: ['Ann'], type: 'meeting' }, headings: ['Decisions'], text: 'We agreed on the colour of the button.' }),
  note('Meetings/2026-11-09 Budget.md', { properties: { attendees: ['Ben'], type: 'meeting' }, headings: ['Decisions'], text: 'The budget for the next quarter.' }),
  note('Projects/Apollo.md', { properties: { type: 'project' }, text: 'Landing page and launch plan.' }),
  note('Projects/Hermes.md', { properties: { type: 'project' }, text: 'Launch plan for the mail server.' }),
  note('Loose.md', { text: 'Garlic, tomato, pasta, onion.' }),
];

function indexOf(...extra: NoteFacts[]): NoteIndex {
  const index = new NoteIndex();
  for (const n of [...VAULT, ...extra]) index.set(n, '1');
  return index;
}
const anywhere = (folder: string) => folder !== '';
const best = (n: NoteFacts, usable = anywhere) => indexOf(n).suggest(n.path, usable)[0];

test('a note goes where the notes that look like it are: by text, title shape and properties', () => {
  assert.equal(best(note('Inbox/Onion rings.md', { text: 'Fry the onion in a hot pan.' }))?.folder, 'Recipes');
  assert.equal(best(note('Inbox/2026-12-03 Lunch.md'))?.folder, 'Meetings');
  assert.equal(best(note('Inbox/Zeus.md', { properties: { type: 'project' } }))?.folder, 'Projects');
});

test('it says which notes it looked like, without folder or extension', () => {
  const s = best(note('Inbox/Pasta with garlic.md', { tags: ['#food'], text: 'Boil the pasta and fry the garlic.' }));
  assert.equal(s?.like[0], 'Tomato pasta');
});

test('the notes linked with it count', () => {
  const index = indexOf(note('Inbox/Www.md'));
  assert.equal(index.suggest('Inbox/Www.md', anywhere, new Set(['Projects/Apollo.md', 'Projects/Hermes.md']))[0]?.folder, 'Projects');
  assert.equal(index.suggest('Inbox/Www.md', anywhere, new Set(['Meetings/2026-11-02 Design.md']))[0]?.folder, 'Meetings');
});

test('a folder that must not be proposed has no say', () => {
  const n = note('Inbox/Onion rings.md', { text: 'Fry the onion in a hot pan with garlic.' });
  const got = indexOf(n).suggest(n.path, (f) => anywhere(f) && f !== 'Recipes');
  assert.ok(got.every((s) => s.folder !== 'Recipes' && s.folder !== ''));
});

test('nothing in common, an unknown note or an empty vault: no proposal', () => {
  assert.deepEqual(best(note('Inbox/ß.md', { text: 'xyzzy' }), () => true)?.folder, undefined);
  assert.deepEqual(indexOf().suggest('Nope.md', anywhere), []);
  const alone = new NoteIndex();
  alone.set(note('A.md', { text: 'garlic' }), '1');
  assert.deepEqual(alone.suggest('A.md', () => true), []);
});

test('shares add up to one and go down', () => {
  const n = note('Inbox/Onion rings.md', { text: 'Fry the onion in a hot pan; launch plan; budget.' });
  const got = indexOf(n).suggest(n.path, anywhere);
  assert.ok(Math.abs(got.reduce((a, s) => a + s.share, 0) - 1) < 1e-9);
  assert.deepEqual(got.map((s) => s.share), got.map((s) => s.share).sort((a, b) => b - a));
});

test('a note that changed is read again, and one that is gone is forgotten', () => {
  const index = indexOf();
  assert.equal(index.has('Loose.md', '1'), true);
  assert.equal(index.has('Loose.md', '2'), false);
  index.outdate('Loose.md');
  assert.equal(index.has('Loose.md', '1'), false);
  index.keep(new Set(VAULT.filter((n) => !n.path.startsWith('Recipes/')).map((n) => n.path)));
  assert.ok(index.suggest('Loose.md', anywhere).every((s) => s.folder !== 'Recipes'));
});

test('Chinese and Japanese text is compared by pairs of characters', () => {
  const zh = [note('菜谱/番茄炒蛋.md', { text: '番茄和鸡蛋下锅翻炒。' }), note('会议/预算.md', { text: '讨论明年的预算。' })];
  const n = note('收件箱/炒青菜.md', { text: '青菜下锅翻炒。' });
  const index = new NoteIndex();
  for (const x of [...zh, n]) index.set(x, '1');
  assert.equal(index.suggest(n.path, anywhere)[0]?.folder, '菜谱');
});

test('properties, code and addresses in the text are not prose', () => {
  const keys = [...traitsOf(note('A.md', { text: '---\nsecret: banana\n---\nHello\n```js\nconst cherry = 1\n```\nhttps://example.com/durian' })).keys()];
  assert.ok(keys.includes('word hello'));
  for (const w of ['banana', 'cherry', 'durian']) assert.ok(!keys.includes(`word ${w}`));
});

test('ten thousand notes answer quickly', () => {
  const index = new NoteIndex();
  const vocabulary = Array.from({ length: 4000 }, (_, i) => `w${String.fromCharCode(97 + (i % 26))}${i.toString(26).replace(/\d/g, (d) => 'qrstuvwxyz'[Number(d)] ?? 'q')}`);
  for (let i = 0; i < 10_000; i++) {
    const text = Array.from({ length: 100 }, (_, k) => vocabulary[(i * 31 + k * k * 7) % 4000]).join(' ');
    index.set(note(`F${i % 80}/Note ${i}.md`, { text }), '1');
  }
  const start = performance.now();
  index.suggest('F1/Note 1.md', anywhere);
  assert.ok(performance.now() - start < 1500);
});

test('the excerpt reads as text', () => {
  assert.equal(plainText('## Plan\n- [ ] Call **Ann** about [[Projects/Apollo|Apollo]] and [the site](https://x.com)\n> `ok`'), 'Plan Call Ann about Apollo and the site ok');
});
