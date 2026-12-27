// "File this note": which folder a note belongs in, from where the notes that
// look like it already are and where the last ones were filed. No Obsidian
// imports, so the tests run it.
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
  /** Notes from this note's folder were filed there lately. */
  before: boolean;
}

/** A note filed by hand: from one folder to another, and when. */
export interface Filed {
  from: string;
  to: string;
  at: number;
}

/** What is known of the notes besides what they say. */
export interface Surroundings {
  /** The notes it links to and those that link to it. */
  linked?: ReadonlySet<string>;
  /** When a note was created and last changed, in milliseconds. */
  times?: (path: string) => { created: number; changed: number } | undefined;
  /** The notes filed by hand, oldest first. */
  filed?: readonly Filed[];
}

/** How many of the most similar notes have a say. */
const NEIGHBOURS = 15;
/** Above 1, a very similar note counts for more than several vaguely similar ones. */
const POWER = 1.5;
/** What the notes linked to and from this one weigh, next to the similar ones together. */
const LINKED = 0.8;
/** The last notes that left a folder say where the next one goes. */
const LAST_FILED = 10;
const HOUR = 3_600_000;
/**
 * What each sign adds to a folder. Fitted on real moves from the history of
 * public vaults and checked on other vaults.
 */
const WEIGHTS = { similar: 1.8, folder: 3.1, filed: 2.6, recent: 2.5, shape: 1.1, start: 1.7, date: 2.4, titleName: 1.4, textName: 0.6, under: 2.3 };
/** From 0 to 1 each, except `date`: -1 for a folder of another year. */
type Signs = Record<keyof typeof WEIGHTS, number>;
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

function firstWord(title: string): string {
  return /[\p{L}\p{M}]{2,}/u.exec(title.toLowerCase().normalize('NFC'))?.[0] ?? '';
}

/** A year on its own, and the month when it follows: `2026`, `2026-12`, `2026.12.03`, `20261203`. */
const YEAR = /(?:^|\D)((?:19|20)\d\d)(?:[-_. /]?(0[1-9]|1[0-2]))?(?:[-_. /]?[0-3]\d)?(?!\d)/;

function yearMonth(text: string): string {
  const m = YEAR.exec(text);
  return m ? (m[2] ? `${m[1] ?? ''}-${m[2]}` : (m[1] ?? '')) : '';
}

function dateOf(note: NoteFacts): string {
  const inTitle = yearMonth(basenameOf(note.path));
  if (inTitle) return inTitle;
  for (const [key, value] of Object.entries(note.properties)) {
    if (/^(?:date|created|day|fecha|datum|日期)/i.test(key) && (typeof value === 'string' || typeof value === 'number')) {
      const date = yearMonth(String(value));
      if (date) return date;
    }
  }
  return '';
}

/** 1 when a folder named after a year or a month is the note's, -1 when it is another one's, 0 when it is not named so. */
function sameDate(folder: string, date: string): number {
  const own = yearMonth(lastOf(folder)) || yearMonth(folder);
  if (!own || !date) return 0;
  return own.startsWith(date) || date.startsWith(own) ? 1 : -1;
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
  shape: string;
  /** The first word of the title. */
  start: string;
  /** `2026-12` or `2026`, from the title or a date property. */
  date: string;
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
    const title = basenameOf(note.path);
    this.notes.set(note.path, { stamp, keys, weights, shape: shapeOf(title), start: firstWord(title), date: dateOf(note) });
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
   * folders that must not be proposed: their notes have no say either.
   */
  suggest(path: string, usable: (folder: string) => boolean, around: Surroundings = {}): FolderSuggestion[] {
    const scores = this.compare(path, usable, around).map(({ signs, ...folder }) => ({
      ...folder,
      score: Object.entries(WEIGHTS).reduce((sum, [sign, weight]) => sum + weight * signs[sign as keyof Signs], 0),
    }));
    const top = scores.reduce((m, s) => Math.max(m, s.score), -Infinity);
    const all = scores.reduce((sum, s) => sum + Math.exp(s.score - top), 0);
    return scores
      .map(({ folder, like, before, score }) => ({ folder, like, before, share: Math.exp(score - top) / all }))
      .sort((a, b) => b.share - a.share || (a.folder < b.folder ? -1 : 1));
  }

  /** The signs that each folder is the one, not weighed yet. */
  private compare(path: string, usable: (folder: string) => boolean, { linked = new Set(), times, filed = [] }: Surroundings = {}): (Omit<FolderSuggestion, 'share'> & { signs: Signs })[] {
    const note = this.notes.get(path);
    if (!note) return [];
    const others: Other[] = [];
    const known = new Map<string, boolean>();
    // A trait counts for more the fewer notes have it.
    const holders = new Float64Array(this.ids.size);
    for (const [other, entry] of this.notes) {
      for (const key of entry.keys) holders[key] = (holders[key] ?? 0) + 1;
      if (other === path) continue;
      const folder = folderOf(other);
      let use = known.get(folder);
      if (use === undefined) known.set(folder, (use = usable(folder)));
      if (use) others.push({ path: other, folder, entry, near: 0, size: 1 });
    }
    if (others.length === 0) return [];
    const total = this.notes.size;
    // A trait nobody else has cannot bring two notes together: it is left out.
    const worth = holders.map((n) => (n < 2 ? 0 : Math.log(1 + total / n)));
    const mine = new Float64Array(this.ids.size);
    note.keys.forEach((key, i) => (mine[key] = (note.weights[i] ?? 0) * (worth[key] ?? 0)));
    const mySize = Math.sqrt(mine.reduce((sum, w) => sum + w * w, 0)) || 1;
    for (const o of others) {
      let dot = 0;
      let sum = 0;
      for (let i = 0; i < o.entry.keys.length; i++) {
        const key = o.entry.keys[i] ?? 0;
        const w = (o.entry.weights[i] ?? 0) * (worth[key] ?? 0);
        sum += w * w;
        dot += w * (mine[key] ?? 0);
      }
      o.size = Math.sqrt(sum) || 1;
      o.near = dot / o.size / mySize;
    }

    const folders = new Map<string, Other[]>();
    for (const o of others) {
      const list = folders.get(o.folder);
      if (list) list.push(o);
      else folders.set(o.folder, [o]);
    }
    const similar = similarity(others, linked);
    const whole = this.asOne(folders, mine, worth);
    const from = folderOf(path);
    const { left, last } = history(filed, from, folders);
    const recent = recency(folders, last, times);
    const name = nameOf(path);
    // How many folders use each word in their names: one that all of them have tells nothing.
    const names = new Map<string, number>();
    for (const folder of folders.keys()) for (const w of new Set(words(lastOf(folder)))) names.set(w, (names.get(w) ?? 0) + 1);
    const born = times?.(path)?.created;
    // Without a date of its own, the day it was created is a guess: it counts half.
    const date = note.date || (born === undefined ? '' : new Date(born).toISOString().slice(0, 7));
    const sure = note.date ? 1 : 0.5;
    return (
      [...folders]
        // Two notes with the same name do not fit in one folder.
        .filter(([, notes]) => !notes.some((n) => nameOf(n.path) === name))
        .map(([folder, notes]) => {
          const alike = notes.filter((n) => n.near > 0 || linked.has(n.path)).sort((a, b) => Number(linked.has(b.path)) - Number(linked.has(a.path)) || b.near - a.near);
          const share = (same: (e: Entry) => boolean) => notes.reduce((n, o) => n + Number(same(o.entry)), 0) / (notes.length + 1);
          return {
            folder,
            like: alike.slice(0, 2).map((n) => basenameOf(n.path)),
            before: left.has(folder),
            signs: {
              similar: similar.get(folder) ?? 0,
              folder: whole.get(folder) ?? 0,
              filed: left.get(folder) ?? 0,
              recent: recent.get(folder) ?? 0,
              shape: share((e) => e.shape === note.shape),
              start: note.start ? share((e) => e.start === note.start) : 0,
              date: sameDate(folder, date) * sure,
              titleName: inTitle(folder, path),
              textName: this.inText(folder, mine, names),
              // Out of a folder into one inside it: sorting that folder.
              under: from !== '' && folder.startsWith(`${from}/`) ? 1 : 0,
            },
          };
        })
        // A folder with nothing in common is never proposed, however recent it is.
        .filter((s) => s.like.length > 0 || s.before)
    );
  }

  /** How many of the words of the folder's name are in the note's text; the fewer folders use a word, the more it says. */
  private inText(folder: string, mine: Float64Array, names: ReadonlyMap<string, number>): number {
    const all = words(lastOf(folder));
    const has = (w: string) => [w, singular(w), `${singular(w)}s`].some((x) => (mine[this.ids.get(`word ${x}`) ?? -1] ?? 0) > 0);
    return all.reduce((sum, w) => sum + (has(w) ? 1 / (names.get(w) ?? 1) : 0), 0) / (all.length || 1);
  }

  /** How much the note looks like each folder taken as one long note, the best being 1. */
  private asOne(folders: ReadonlyMap<string, Other[]>, mine: Float64Array, worth: Float64Array): Map<string, number> {
    const sums = new Float64Array(this.ids.size);
    const near = new Map<string, number>();
    let best = 0;
    for (const [folder, notes] of folders) {
      for (const { entry, size } of notes) entry.keys.forEach((key, i) => (sums[key] = (sums[key] ?? 0) + ((entry.weights[i] ?? 0) * (worth[key] ?? 0)) / size));
      let dot = 0;
      let sum = 0;
      for (const { entry } of notes) {
        for (const key of entry.keys) {
          const w = sums[key] ?? 0;
          if (w === 0) continue;
          dot += w * (mine[key] ?? 0);
          sum += w * w;
          sums[key] = 0;
        }
      }
      const n = dot / (Math.sqrt(sum) || 1);
      near.set(folder, n);
      best = Math.max(best, n);
    }
    if (best > 0) for (const [folder, n] of near) near.set(folder, n / best);
    return near;
  }
}

const nameOf = (path: string) => path.slice(path.lastIndexOf('/') + 1).toLowerCase();

const lastOf = (folder: string) => folder.slice(folder.lastIndexOf('/') + 1);
const squash = (text: string) => text.toLowerCase().normalize('NFC').replace(/[^\p{L}\p{M}]+/gu, '');
const singular = (word: string) => (word.length > 3 ? word.replace(/s$/, '') : word);

/** 1 when the title has the folder's name in it, half when it has one of its words. */
function inTitle(folder: string, path: string): number {
  const title = squash(basenameOf(path));
  const name = singular(squash(lastOf(folder)));
  if (name.length >= 3 && title.includes(name)) return 1;
  return words(lastOf(folder)).some((w) => title.includes(singular(w))) ? 0.5 : 0;
}

interface Other {
  path: string;
  folder: string;
  entry: Entry;
  /** How much it looks like the note being filed, from 0 to 1. */
  near: number;
  size: number;
}

/** The share of the most similar notes, and of the linked ones, that are in each folder. */
function similarity(others: Other[], linked: ReadonlySet<string>): Map<string, number> {
  const votes = new Map<string, number>();
  const vote = (folder: string, weight: number) => votes.set(folder, (votes.get(folder) ?? 0) + weight);
  const nearest = others
    .filter((o) => o.near > 0)
    .sort((a, b) => b.near - a.near)
    .slice(0, NEIGHBOURS);
  const sum = nearest.reduce((s, n) => s + n.near ** POWER, 0);
  for (const n of nearest) vote(n.folder, n.near ** POWER / sum);
  const friends = others.filter((o) => linked.has(o.path));
  for (const o of friends) vote(o.folder, LINKED / Math.max(3, friends.length));
  const all = [...votes.values()].reduce((a, b) => a + b, 0) || 1;
  return new Map([...votes].map(([folder, v]) => [folder, v / all]));
}

/** Where the last notes that left `from` went, in shares, and when each folder last got one. */
function history(filed: readonly Filed[], from: string, folders: ReadonlyMap<string, unknown>): { left: Map<string, number>; last: Map<string, number> } {
  const left = new Map<string, number>();
  const last = new Map<string, number>();
  for (const f of filed) last.set(f.to, Math.max(last.get(f.to) ?? 0, f.at));
  const same = from === '' ? [] : filed.filter((f) => f.from === from).slice(-LAST_FILED);
  for (const f of same) if (folders.has(f.to)) left.set(f.to, (left.get(f.to) ?? 0) + 1 / same.length);
  return { left, last };
}

/** 1 for the folder last worked in, 1/2 for the next, and so on: notes changed there or filed there. */
function recency(folders: ReadonlyMap<string, Other[]>, last: ReadonlyMap<string, number>, times: Surroundings['times']): Map<string, number> {
  const latest = [...folders].map(([folder, notes]) => {
    const at = notes.reduce((m, n) => Math.max(m, times?.(n.path)?.changed ?? 0), last.get(folder) ?? 0);
    return { folder, hour: Math.floor(at / HOUR) };
  });
  const hours = latest.map((l) => l.hour).sort((a, b) => b - a);
  if (hours[0] === hours[hours.length - 1]) return new Map();
  return new Map(latest.map(({ folder, hour }) => [folder, 1 / (1 + hours.indexOf(hour))]));
}
