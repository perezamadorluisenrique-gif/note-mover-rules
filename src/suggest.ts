// "File this note": which folder a note belongs in, from where the notes that
// look like it already are. Nothing is learnt or stored: the notes, as they are
// filed now, are the whole answer. No Obsidian imports, so the tests run it.
import { basenameOf, folderOf } from './rules.ts';

export interface NoteFacts {
  path: string;
  tags: string[];
  properties: Record<string, unknown>;
  headings: string[];
  /** Vault paths of the notes it links to. */
  links: string[];
  /** The note's text, or '' when it was not read: tags, properties, title and links still count. */
  text: string;
}

export interface FolderSuggestion {
  folder: string;
  /** From 0 to 1, among all the folders. */
  share: number;
  /** The notes in that folder that look most like this one, best first. */
  like: string[];
}

/** How many of the most similar notes have a say. */
const NEIGHBOURS = 15;
/** Above 1, a very similar note counts for more than several vaguely similar ones. */
const POWER = 1.5;
/** What the notes linked to and from this one weigh, next to the similar ones together. */
const LINKED = 0.8;
const MAX_WORDS = 150;
const MAX_TEXT = 40_000;

/** Words of three letters or more; Chinese and Japanese, which do not put spaces between words, in pairs of characters. */
function words(text: string): string[] {
  const out: string[] = [];
  for (const run of text.toLowerCase().normalize('NFC').match(/[\p{L}\p{M}]+/gu) ?? []) {
    if (/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(run)) {
      const chars = Array.from(run);
      for (let i = 0; i + 1 < chars.length; i++) out.push(`${chars[i]}${chars[i + 1]}`);
    } else if (run.length >= 3) out.push(run);
  }
  return out;
}

/** What a title looks like, whatever it says: `2026-12-03 Call with Ann` and `2026-11-20 Lunch` are both `####-##-## w`. */
function shapeOf(title: string): string {
  return title
    .replace(/\p{L}+/gu, (w) => (w.length > 3 ? 'w' : w.toLowerCase()))
    .replace(/\d/g, '#')
    .replace(/(?:w )+w/g, 'w');
}

/** The text without properties, code and addresses, which say little about where a note goes. */
function prose(text: string): string {
  return text
    .slice(0, MAX_TEXT)
    .replace(/^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/, '')
    .replace(/```[\s\S]*?(?:```|$)/g, ' ')
    .replace(/https?:\/\/\S+/g, ' ');
}

/** The start of a note as one line to read: without the marks of headings, lists, links and emphasis. */
export function plainText(markdown: string): string {
  return markdown
    .replace(/^\s*(?:#{1,6}\s+|>\s?|[-*+]\s+(?:\[.\]\s+)?)/gm, '')
    .replace(/!?\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\*\*|__|==|~~|`/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Everything a note can have in common with another, and how much each thing weighs. */
export function traitsOf(note: NoteFacts): Map<string, number> {
  const traits = new Map<string, number>();
  const add = (key: string, weight: number) => traits.set(key, (traits.get(key) ?? 0) + weight);
  const title = basenameOf(note.path);
  for (const w of new Set(words(title))) add(`title ${w}`, 2);
  const shape = shapeOf(title);
  add(`shape ${shape}`, shape.includes('#') ? 2 : 0.3);
  for (const raw of new Set(note.tags.map((t) => t.replace(/^#/, '').toLowerCase()))) {
    add(`tag ${raw}`, 3);
    if (raw.includes('/')) add(`tag ${raw.slice(0, raw.indexOf('/'))}`, 1.5);
  }
  for (const [key, value] of Object.entries(note.properties)) {
    if (key === 'position') continue;
    add(`property ${key}`, 1);
    if (key === 'tags' || key === 'tag') continue;
    for (const v of Array.isArray(value) ? (value as unknown[]) : [value]) {
      if ((typeof v === 'string' || typeof v === 'number') && String(v).length < 60) add(`value ${key}=${String(v).toLowerCase()}`, 2);
    }
  }
  for (const link of note.links) add(`link ${link.toLowerCase()}`, 1.5);
  for (const heading of note.headings.slice(0, 40)) {
    add(`heading ${heading.toLowerCase().replace(/\d/g, '#').slice(0, 60)}`, 1.5);
    for (const w of new Set(words(heading))) add(`word ${w}`, 0.7);
  }
  const counts = new Map<string, number>();
  for (const w of words(prose(note.text))) counts.set(w, (counts.get(w) ?? 0) + 1);
  const frequent = [...counts].sort((a, b) => b[1] - a[1]).slice(0, MAX_WORDS);
  for (const [w] of frequent) add(`word ${w}`, 0.7);
  return traits;
}

interface Entry {
  /** What the note looked like when it was read; another value reads it again. */
  stamp: string;
  keys: Int32Array;
  weights: Float32Array;
}

/** The vault's notes in a form that compares ten thousand of them in a blink. Kept in memory only. */
export class NoteIndex {
  private ids = new Map<string, number>();
  private notes = new Map<string, Entry>();

  has(path: string, stamp: string): boolean {
    return this.notes.get(path)?.stamp === stamp;
  }

  /** Whether it was ever read, however long ago. */
  knows(path: string): boolean {
    return this.notes.has(path);
  }

  set(note: NoteFacts, stamp: string): void {
    const traits = traitsOf(note);
    const keys = new Int32Array(traits.size);
    const weights = new Float32Array(traits.size);
    let i = 0;
    for (const [trait, weight] of traits) {
      let id = this.ids.get(trait);
      if (id === undefined) this.ids.set(trait, (id = this.ids.size));
      keys[i] = id;
      weights[i++] = weight;
    }
    this.notes.set(note.path, { stamp, keys, weights });
  }

  /** The note changed: what is known of it no longer counts as read. */
  outdate(path: string): void {
    const entry = this.notes.get(path);
    if (entry) entry.stamp = '';
  }

  /** Forgets the notes that are no longer in the vault. */
  keep(paths: ReadonlySet<string>): void {
    for (const path of this.notes.keys()) if (!paths.has(path)) this.notes.delete(path);
  }

  /**
   * The folders for the note at `path`, best first. `usable` leaves out the
   * folders that must not be proposed: their notes have no say either. `linked`
   * are the paths of the notes it links to and of those that link to it.
   */
  suggest(path: string, usable: (folder: string) => boolean, linked: ReadonlySet<string> = new Set()): FolderSuggestion[] {
    const note = this.notes.get(path);
    if (!note) return [];
    const others: { path: string; folder: string; entry: Entry }[] = [];
    const known = new Map<string, boolean>();
    // A trait counts for more the fewer notes have it.
    const holders = new Float64Array(this.ids.size);
    for (const [other, entry] of this.notes) {
      for (const key of entry.keys) holders[key] = (holders[key] ?? 0) + 1;
      if (other === path) continue;
      const folder = folderOf(other);
      let use = known.get(folder);
      if (use === undefined) known.set(folder, (use = usable(folder)));
      if (use) others.push({ path: other, folder, entry });
    }
    if (others.length === 0) return [];
    const total = this.notes.size;
    // A trait nobody else has cannot bring two notes together: it is left out.
    const worth = holders.map((n) => (n < 2 ? 0 : Math.log(1 + total / n)));
    const mine = new Float64Array(this.ids.size);
    const size = (e: Entry): number => {
      let sum = 0;
      for (let i = 0; i < e.keys.length; i++) sum += ((e.weights[i] ?? 0) * (worth[e.keys[i] ?? 0] ?? 0)) ** 2;
      return Math.sqrt(sum) || 1;
    };
    const mySize = size(note);
    note.keys.forEach((key, i) => (mine[key] = ((note.weights[i] ?? 0) * (worth[key] ?? 0)) / mySize));

    const similar: { path: string; folder: string; near: number }[] = [];
    for (const { path: other, folder, entry } of others) {
      let dot = 0;
      for (let i = 0; i < entry.keys.length; i++) {
        const key = entry.keys[i] ?? 0;
        const m = mine[key] ?? 0;
        if (m !== 0) dot += m * (entry.weights[i] ?? 0) * (worth[key] ?? 0);
      }
      if (dot > 0) similar.push({ path: other, folder, near: dot / size(entry) });
    }
    similar.sort((a, b) => b.near - a.near);

    const votes = new Map<string, number>();
    const like = new Map<string, string[]>();
    const vote = (folder: string, weight: number, from: string) => {
      votes.set(folder, (votes.get(folder) ?? 0) + weight);
      const names = like.get(folder) ?? [];
      if (!names.includes(from)) names.push(from);
      like.set(folder, names);
    };
    const nearest = similar.slice(0, NEIGHBOURS);
    const sum = nearest.reduce((s, n) => s + n.near ** POWER, 0);
    for (const n of nearest) vote(n.folder, n.near ** POWER / sum, n.path);
    const friends = others.filter((o) => linked.has(o.path));
    for (const o of friends) vote(o.folder, LINKED / Math.max(3, friends.length), o.path);

    const all = [...votes.values()].reduce((a, b) => a + b, 0);
    return [...votes]
      .map(([folder, v]) => ({ folder, share: v / all, like: (like.get(folder) ?? []).map(basenameOf) }))
      .sort((a, b) => b.share - a.share || (a.folder < b.folder ? -1 : 1));
  }
}
