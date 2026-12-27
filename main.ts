import type { SearchResult, SettingDefinitionItem } from 'obsidian';
import {
  App,
  Modal,
  Notice,
  Platform,
  Plugin,
  PluginSettingTab,
  Setting,
  SuggestModal,
  TAbstractFile,
  TFile,
  TFolder,
  getAllTags,
  moment,
  prepareFuzzySearch,
  renderResults,
} from 'obsidian';

import {
  DISABLE_PROPERTY,
  RULE_LABELS,
  folderOf,
  isExcluded,
  normalizeFolder,
  plan,
  planBatch,
  resolveDestination,
  ruleMatches,
  ruleProblem,
  skipText,
  undoSteps,
} from './src/rules.ts';
import { hasPlaceholders } from './src/template.ts';
import { t as tr } from './src/i18n.ts';
import type { Move, NoteInfo, Plan, Rule, RuleType } from './src/rules.ts';
import { NoteIndex, plainText } from './src/suggest.ts';
import type { Filed, Surroundings } from './src/suggest.ts';
import { moreDefinitions, renderMore } from './src/more-link.ts';

interface NoteMoverSettings {
  rules: Rule[];
  /** Folders whose notes are never moved, one per line in the settings tab. */
  excluded: string[];
  /** Move a note by itself when its tags, properties or name start to match a rule. */
  autoMove: boolean;
  /** Create the destination folder when it does not exist. */
  createFolders: boolean;
  /** The last notes moved by hand, oldest first: they help to propose a folder. */
  filed: Filed[];
}

const DEFAULT_SETTINGS: NoteMoverSettings = {
  rules: [],
  excluded: ['Templates'],
  autoMove: false,
  createFolders: true,
  filed: [],
};

/** How many notes moved by hand are remembered. */
const REMEMBERED = 200;

/** Moving a note rewrites links in other notes, and those edits reach the metadata cache a little later: ignore them for this long (ms) after a move. */
const SETTLE_MS = 5000;

/** How many batches the undo command can step back through. */
const HISTORY = 500;

/** After a note changes, wait this long (ms) before moving it, so a half-typed tag does not send it away. */
const AUTO_DELAY_MS = 2000;

/** Reading every note for the first time stops here (ms): the rest are compared by title, tags, properties and links, and read the next time. */
const READ_MS = 4000;

/** How many notes are read at the same time. */
const READ_AT_ONCE = 50;

/** Reading longer than this (ms) is announced. */
const PATIENCE_MS = 500;

/** How much of a note is shown when filing several, one after another. */
const EXCERPT = 160;

const RULE_TYPES: Record<RuleType, string> = RULE_LABELS;

function newRule(): Rule {
  return {
    id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    enabled: true,
    type: 'tag',
    property: '',
    value: '',
    destination: '',
    dateProperty: '',
  };
}

interface MomentValue {
  isValid(): boolean;
  format(format: string): string;
}
type MomentFn = ((input: string | number, format?: unknown, strict?: boolean) => MomentValue) & { ISO_8601: unknown };

/** The app's moment, for `{{date:…}}`. Text is read as an ISO date (2026-10-09, with or without a time); anything else is not a date. */
function formatDate(input: string | number, format: string): string | null {
  // Typed by hand: the review environment cannot resolve the `moment` package types.
  const make = moment as unknown as MomentFn;
  const m = typeof input === 'number' ? make(input) : make(input, make.ISO_8601, true);
  return m.isValid() ? m.format(format) : null;
}

function describeRule(rule: Rule): string {
  const dest = (hasPlaceholders(rule.destination) ? rule.destination.trim() : normalizeFolder(rule.destination)) || '/';
  switch (rule.type) {
    case 'tag':
      return `#${rule.value.replace(/^#/, '')} → ${dest}`;
    case 'property':
      return `${rule.property}${rule.value ? ` = ${rule.value}` : ''} → ${dest}`;
    case 'title':
      return tr('rule.describeTitle', { value: rule.value, dest });
    case 'path':
      return tr('rule.describePath', { value: rule.value, dest });
  }
}

export default class NoteMoverRulesPlugin extends Plugin {
  settings: NoteMoverSettings = { ...DEFAULT_SETTINGS };
  /** Batches that moved, newest last, for the undo command: an automatic move never hides an earlier batch. */
  history: Move[][] = [];
  /** Notes put back by undo or filed by hand this session: automatic moving leaves them where they are. */
  private settled = new Set<TFile>();
  /** Moves or undo in progress, and until when their side effects (link rewrites) count as noise. */
  private busy = 0;
  private quietUntil = 0;
  private timers = new Map<TFile, number>();
  /** Paths this plugin is moving right now, so its own rename events do not start another pass. */
  private moving = new Set<string>();
  private warned = new Set<string>();
  /** The notes as "File this note" compares them. Filled the first time it is used, and never saved. */
  private index = new NoteIndex();
  /** Whether the window that asks for a folder is open. */
  private filing = false;
  private readingRest = false;

  async onload() {
    await this.loadSettings();
    this.addSettingTab(new NoteMoverSettingTab(this.app, this));

    this.addCommand({
      id: 'file-note',
      name: tr('command.fileNote'),
      icon: 'folder-search',
      checkCallback: (checking) => {
        const file = this.app.workspace.getActiveFile();
        if (!file || file.extension !== 'md') return false;
        if (!checking) void this.fileNotes([file]);
        return true;
      },
    });
    this.addCommand({
      id: 'file-folder',
      name: tr('command.fileFolder'),
      icon: 'folder-sync',
      checkCallback: (checking) => {
        const folder = this.app.workspace.getActiveFile()?.parent;
        if (!folder) return false;
        if (!checking) void this.fileFolder(folder);
        return true;
      },
    });
    this.addCommand({
      id: 'move-active',
      name: tr('command.moveActive'),
      icon: 'folder-input',
      checkCallback: (checking) => {
        const file = this.app.workspace.getActiveFile();
        if (!file || file.extension !== 'md') return false;
        if (!checking) void this.moveNotes([file], true);
        return true;
      },
    });
    this.addCommand({
      id: 'move-folder',
      name: tr('command.previewFolder'),
      icon: 'folder-tree',
      checkCallback: (checking) => {
        const folder = this.app.workspace.getActiveFile()?.parent;
        if (!folder) return false;
        if (!checking) this.preview(folder);
        return true;
      },
    });
    this.addCommand({
      id: 'move-all',
      name: tr('command.previewAll'),
      icon: 'folders',
      callback: () => this.preview(this.app.vault.getRoot()),
    });
    this.addCommand({
      id: 'undo',
      name: tr('command.undo'),
      icon: 'undo-2',
      checkCallback: (checking) => {
        if (!this.history.length) return false;
        if (!checking) void this.undo();
        return true;
      },
    });

    this.registerEvent(
      this.app.workspace.on('file-menu', (menu, file) => {
        if (file instanceof TFile && file.extension === 'md') {
          menu.addItem((item) => item.setTitle(tr('menu.fileNote')).setIcon('folder-search').onClick(() => void this.fileNotes([file])));
        }
        if (!(file instanceof TFolder)) return;
        menu.addItem((item) => item.setTitle(tr('menu.fileFolder')).setIcon('folder-sync').onClick(() => void this.fileFolder(file)));
        menu.addItem((item) => item.setTitle(tr('menu.moveFolder')).setIcon('folder-input').onClick(() => this.preview(file)));
      }),
    );

    // Vault events for every file arrive while the vault loads; register once the layout is ready.
    this.app.workspace.onLayoutReady(() => {
      this.registerEvent(
        this.app.metadataCache.on('changed', (file) => {
          this.index.outdate(file.path);
          this.schedule(file);
        }),
      );
      this.registerEvent(
        this.app.vault.on('rename', (file, oldPath) => {
          if (!(file instanceof TFile) || this.moving.has(file.path)) return;
          // Dragged to another folder. A folder that is gone was itself renamed or moved: its notes were not filed.
          const from = folderOf(oldPath);
          if (file.extension === 'md' && from !== folderOf(file.path) && this.app.vault.getAbstractFileByPath(from || '/')) this.remember(from, folderOf(file.path));
          this.schedule(file);
        }),
      );
    });
  }

  onunload() {
    this.cancelTimers();
  }

  private cancelTimers() {
    for (const t of this.timers.values()) window.clearTimeout(t);
    this.timers.clear();
  }

  /** Edits caused by a move (links rewritten in other notes) must not start moves of their own. */
  private async quiet<T>(work: () => Promise<T>): Promise<T> {
    this.busy++;
    this.cancelTimers();
    try {
      return await work();
    } finally {
      this.busy--;
      this.quietUntil = Date.now() + SETTLE_MS;
      this.cancelTimers();
    }
  }

  async loadSettings() {
    const data = (await this.loadData()) as Partial<NoteMoverSettings> | null;
    this.settings = { ...DEFAULT_SETTINGS, ...(data ?? {}) };
    if (!Array.isArray(this.settings.rules)) this.settings.rules = [];
    if (!Array.isArray(this.settings.excluded)) this.settings.excluded = [];
    if (!Array.isArray(this.settings.filed)) this.settings.filed = [];
  }

  async saveSettings() {
    await this.saveData(this.settings);
  }

  noteInfo(file: TFile): NoteInfo {
    const cache = this.app.metadataCache.getFileCache(file);
    const properties = (cache?.frontmatter ?? {}) as Record<string, unknown>;
    return { path: file.path, tags: (cache ? getAllTags(cache) : null) ?? [], properties, ctime: file.stat.ctime };
  }

  /** For the settings: what this rule's destination comes to for the note that is open. `null`: no placeholders or no note. */
  exampleFor(rule: Rule): string | null {
    const file = this.app.workspace.getActiveFile();
    if (!file || file.extension !== 'md' || !hasPlaceholders(rule.destination)) return null;
    const note = this.noteInfo(file);
    const r = resolveDestination(note, rule, formatDate);
    const out = 'folder' in r ? r.folder || '/' : 'empty' in r ? tr('skip.emptyNamed', { name: r.empty }) : r.invalid;
    return tr('example.line', { name: file.basename, result: out, note: ruleMatches(note, rule) ? '' : tr('example.mismatch') });
  }

  /** Every path in the vault, lowercased: a move onto `a.md` also collides with `A.md` on case-insensitive file systems. */
  private pathSet(): Set<string> {
    return new Set(this.app.vault.getAllLoadedFiles().map((f) => f.path.toLowerCase()));
  }

  private planFor(files: TFile[]): Plan[] {
    const taken = this.pathSet();
    return planBatch(
      files.map((f) => this.noteInfo(f)),
      this.settings.rules,
      { excluded: this.settings.excluded, exists: (p) => taken.has(p.toLowerCase()), formatDate },
    );
  }

  private notesIn(folder: TFolder): TFile[] {
    return this.app.vault.getMarkdownFiles().filter((f) => (folder.isRoot() ? true : f.path.startsWith(folder.path + '/')));
  }

  /** Opens the preview for every note in the folder. */
  preview(folder: TFolder) {
    if (!this.settings.rules.length) {
      new Notice(tr('notice.addRule'));
      return;
    }
    const plans = this.planFor(this.notesIn(folder));
    const moves = plans.filter((p): p is Extract<Plan, { status: 'move' }> => p.status === 'move');
    const conflicts = plans.filter((p): p is Extract<Plan, { status: 'skip' }> => p.status === 'skip' && (p.reason === 'conflict' || p.reason === 'unstable' || p.reason === 'empty' || p.reason === 'invalid'));
    if (!moves.length && !conflicts.length) {
      new Notice(tr('notice.nothingToMove'));
      return;
    }
    new PreviewModal(this.app, moves, conflicts, this.settings.createFolders, (chosen) => void this.run(chosen)).open();
  }

  /** Moves the given notes now, with a notice. `explain` also reports why a note stays. */
  async moveNotes(files: TFile[], explain: boolean) {
    const [p] = this.planFor(files);
    if (!p) return;
    if (p.status === 'move') {
      await this.run([p]);
    } else if (explain) {
      new Notice(tr('notice.stays', { name: files[0]?.basename ?? '', reason: skipText(p.reason, p.detail) }));
    }
  }

  /** The notes right in the folder, one after another. Those in its subfolders are filed already. */
  private async fileFolder(folder: TFolder) {
    const files = folder.children.filter((f): f is TFile => f instanceof TFile && f.extension === 'md');
    if (!files.length) {
      new Notice(tr('notice.nothingToFile'));
      return;
    }
    files.sort((a, b) => a.basename.localeCompare(b.basename, undefined, { numeric: true }));
    await this.fileNotes(files, true);
  }

  /** Asks where each note goes, proposing the folders where similar notes are, and moves it there. */
  private async fileNotes(files: TFile[], oneByOne = false) {
    if (this.filing) return;
    this.filing = true;
    try {
      let filed = 0;
      for (let i = 0; i < files.length; ) {
        const file = files[i];
        // Moved or deleted while the window was open.
        if (!file || !this.app.vault.getFileByPath(file.path)) {
          i++;
          continue;
        }
        await this.readNotes(file, i === 0 ? READ_MS : 0);
        const { proposals, home } = this.proposalsFor(file);
        const here = folderOf(file.path);
        const answer = await askFolder(this.app, {
          name: file.basename,
          detail: oneByOne ? await this.excerpt(file) : home ? tr('file.alreadyHere', { folder: here }) : '',
          proposals,
          here,
          folders: this.app.vault.getAllFolders(true).map((f) => (f.isRoot() ? '' : f.path)),
          newFolder: this.settings.createFolders ? (typed) => normalizeFolder(typed) : null,
          progress: oneByOne ? { number: i + 1, count: files.length } : null,
        });
        if (answer === null) break;
        if (answer !== 'skip') {
          const to = answer.folder ? `${answer.folder}/${file.name}` : file.name;
          const done = await this.quiet(() => this.runMoves([{ from: file.path, to }]));
          // It could not go there, and a notice says why: ask again.
          if (!done.length) continue;
          // The user said where it goes: a rule does not take it away.
          this.settled.add(file);
          this.remember(here, answer.folder);
          filed++;
        }
        i++;
      }
      if (oneByOne && filed) new Notice(filed === 1 ? tr('notice.filedOne', { count: filed }) : tr('notice.filedMany', { count: filed, command: tr('command.undo') }));
    } finally {
      this.filing = false;
    }
  }

  private remember(from: string, to: string) {
    if (to === '') return;
    this.settings.filed = [...this.settings.filed, { from, to, at: Date.now() }].slice(-REMEMBERED);
    void this.saveData(this.settings);
  }

  /** The note went back: it is not where notes from that folder go. */
  private forget(from: string, to: string) {
    const last = this.settings.filed.map((f) => f.from === from && f.to === to).lastIndexOf(true);
    if (last < 0) return;
    this.settings.filed = this.settings.filed.filter((_, i) => i !== last);
    void this.saveData(this.settings);
  }

  /** Up to three folders: the one a rule sends it to, then those where similar notes are. `home`: it is already with its kind. */
  private proposalsFor(file: TFile): { proposals: Proposal[]; home: boolean } {
    const here = folderOf(file.path);
    const inbox = this.newNotesFolder();
    const usable = (folder: string) => folder !== '' && folder !== inbox && !isExcluded(`${folder}/${file.name}`, this.settings.excluded);
    const around: Surroundings = {
      linked: this.linkedWith(file),
      times: (path) => {
        const stat = this.app.vault.getFileByPath(path)?.stat;
        return stat && { created: stat.ctime, changed: stat.mtime };
      },
      filed: this.settings.filed,
    };
    const proposals: Proposal[] = [];
    const [ruled] = this.planFor([file]);
    if (ruled?.status === 'move') proposals.push({ folder: folderOf(ruled.to), why: tr('file.byRule') });
    for (const s of this.index.suggest(file.path, (folder) => folder !== here && usable(folder), around)) {
      if (proposals.length >= PROPOSED) break;
      if (proposals.some((p) => p.folder === s.folder)) continue;
      const [a, b] = s.like;
      // Nothing in common with the notes there: it is proposed because of what was filed before.
      const why = a === undefined ? tr('file.likeBefore', { folder: here.slice(here.lastIndexOf('/') + 1) }) : b === undefined ? tr('file.likeOne', { a }) : tr('file.likeTwo', { a, b });
      proposals.push({ folder: s.folder, why });
    }
    return { proposals, home: usable(here) && this.index.suggest(file.path, usable, around)[0]?.folder === here };
  }

  /** The notes this one links to and those that link to it, as they are now: moving a note changes its path in all of them. */
  private linkedWith(file: TFile): Set<string> {
    const links = this.app.metadataCache.resolvedLinks;
    const linked = new Set(Object.keys(links[file.path] ?? {}));
    for (const [from, to] of Object.entries(links)) if (file.path in to) linked.add(from);
    return linked;
  }

  /** Where Obsidian puts new notes, when that is one folder: notes wait there to be filed, so it is never the answer. */
  private newNotesFolder(): string | null {
    const get = (key: string) => (this.app.vault as unknown as { getConfig?: (key: string) => unknown }).getConfig?.(key);
    const folder = get('newFileLocation') === 'folder' ? get('newFileFolderPath') : null;
    return typeof folder === 'string' ? normalizeFolder(folder) : null;
  }

  /** The notes whose text has not been read since they changed, the latest first. */
  private unread(): TFile[] {
    return this.app.vault
      .getMarkdownFiles()
      .filter((f) => !this.index.has(f.path, `${f.stat.mtime}`))
      .sort((a, b) => b.stat.mtime - a.stat.mtime);
  }

  /**
   * Brings the index up to date with the vault. The first time it reads every
   * note, for `budget` milliseconds at most; later, only what changed. What is
   * left is compared without its text, and read while the window is open.
   */
  private async readNotes(first: TFile, budget: number) {
    this.index.keep(new Set(this.app.vault.getMarkdownFiles().map((f) => f.path)));
    const unread = this.unread().filter((f) => f !== first);
    const start = Date.now();
    let notice: Notice | null = null;
    await this.indexNote(first, true);
    for (let i = 0; i < unread.length; i += READ_AT_ONCE) {
      const spent = Date.now() - start;
      if (spent > PATIENCE_MS) notice ??= new Notice(tr('notice.reading'), 0);
      await Promise.all(unread.slice(i, i + READ_AT_ONCE).map((file) => this.indexNote(file, spent < budget)));
    }
    notice?.hide();
    void this.readRest();
  }

  /** Reads what is left, a few at a time, as long as notes are being filed. */
  private async readRest() {
    if (this.readingRest) return;
    this.readingRest = true;
    try {
      for (const file of this.unread()) {
        if (!this.filing) return;
        await this.indexNote(file, true);
      }
    } finally {
      this.readingRest = false;
    }
  }

  private async indexNote(file: TFile, read: boolean) {
    // Without its text it says less than what is known of it from before.
    if (!read && this.index.knows(file.path)) return;
    const { path } = file;
    const mtime = file.stat.mtime;
    const text = read ? await this.app.vault.cachedRead(file).catch(() => '') : '';
    const cache = this.app.metadataCache.getFileCache(file);
    const { tags, properties } = this.noteInfo(file);
    this.index.set(
      {
        path,
        tags,
        properties,
        headings: (cache?.headings ?? []).map((h) => h.heading),
        links: Object.keys(this.app.metadataCache.resolvedLinks[path] ?? {}),
        text,
      },
      // Obsidian has not looked at it yet: read it again the next time.
      read && cache ? `${mtime}` : '',
    );
  }

  /** How the note starts, to tell what it is without opening it. */
  private async excerpt(file: TFile): Promise<string> {
    const text = await this.app.vault.cachedRead(file).catch(() => '');
    const body = plainText(text.slice(this.app.metadataCache.getFileCache(file)?.frontmatterPosition?.end.offset ?? 0));
    return body.length > EXCERPT ? `${body.slice(0, EXCERPT).trim()}…` : body;
  }

  /** Moves each planned note with `renameFile`, so links to it update, and remembers the batch. */
  async run(plans: Plan[]): Promise<Move[]> {
    return this.quiet(() => this.runMoves(plans.filter((p) => p.status === 'move')));
  }

  private async runMoves(plans: Move[]): Promise<Move[]> {
    const done: Move[] = [];
    const problems: string[] = [];
    for (const p of plans) {
      const file = this.app.vault.getFileByPath(p.from);
      if (!file) continue;
      if (this.app.vault.getAbstractFileByPath(p.to)) {
        problems.push(tr('problem.conflict', { name: file.basename, folder: folderOf(p.to) || tr('place.root') }));
        continue;
      }
      try {
        if (!(await this.ensureFolder(folderOf(p.to)))) {
          problems.push(tr('problem.folderMissing', { name: file.basename, folder: folderOf(p.to) }));
          continue;
        }
        this.moving.add(p.to);
        await this.app.fileManager.renameFile(file, p.to);
        done.push({ from: p.from, to: p.to });
      } catch (e) {
        problems.push(tr('problem.error', { name: file.basename, message: e instanceof Error ? e.message : String(e) }));
      } finally {
        this.moving.delete(p.to);
      }
    }
    if (done.length) {
      this.history.push(done);
      if (this.history.length > HISTORY) this.history.shift();
    }
    this.report(done, problems);
    return done;
  }

  private report(done: Move[], problems: string[]) {
    const parts: string[] = [];
    if (done.length === 1 && done[0]) parts.push(tr('notice.movedOne', { name: done[0].to.slice(done[0].to.lastIndexOf('/') + 1), folder: folderOf(done[0].to) || tr('place.root') }));
    else if (done.length) parts.push(tr('notice.movedMany', { count: done.length, command: tr('command.undo') }));
    if (problems.length) parts.push(`${tr('notice.notMoved', { count: problems.length })}\n${problems.slice(0, 5).join('\n')}${problems.length > 5 ? '\n…' : ''}`);
    if (parts.length) new Notice(parts.join('\n'), problems.length ? 8000 : 5000);
  }

  private async ensureFolder(folder: string): Promise<boolean> {
    if (!folder) return true;
    if (this.app.vault.getFolderByPath(folder)) return true;
    if (!this.settings.createFolders) return false;
    try {
      await this.app.vault.createFolder(folder);
    } catch {
      // Created meanwhile, or the name is taken by a file.
    }
    return Boolean(this.app.vault.getFolderByPath(folder));
  }

  async undo() {
    await this.quiet(() => this.undoLast());
  }

  private async undoLast() {
    const batch = this.history.pop() ?? [];
    const paths = this.pathSet();
    const steps = undoSteps(batch, (p) => paths.has(p.toLowerCase()));
    let back = 0;
    let stayed = 0;
    for (const s of steps) {
      const file = s.status === 'back' ? this.app.vault.getFileByPath(s.to) : null;
      if (!file || !(await this.ensureFolder(folderOf(s.from)))) {
        stayed++;
        continue;
      }
      this.moving.add(s.from);
      try {
        await this.app.fileManager.renameFile(file, s.from);
        this.settled.add(file);
        this.forget(folderOf(s.from), folderOf(s.to));
        back++;
      } catch {
        stayed++;
      } finally {
        this.moving.delete(s.from);
      }
    }
    new Notice(`${tr(back === 1 ? 'notice.putBackOne' : 'notice.putBackMany', { count: back })}${stayed ? ` ${tr('notice.couldNotGoBack', { count: stayed })}` : ''}`);
  }

  /** Waits for the note to settle, then moves it if a rule says so. */
  private schedule(file: TAbstractFile) {
    if (!this.settings.autoMove || !(file instanceof TFile) || file.extension !== 'md') return;
    if (this.moving.has(file.path) || this.busy > 0 || Date.now() < this.quietUntil) return;
    const old = this.timers.get(file);
    if (old !== undefined) window.clearTimeout(old);
    this.timers.set(
      file,
      window.setTimeout(() => {
        this.timers.delete(file);
        void this.auto(file);
      }, AUTO_DELAY_MS),
    );
  }

  private async auto(file: TFile) {
    if (!this.settings.autoMove || this.settled.has(file) || !this.app.vault.getFileByPath(file.path)) return;
    const taken = this.pathSet();
    const p = plan(this.noteInfo(file), this.settings.rules, { excluded: this.settings.excluded, exists: (x) => taken.has(x.toLowerCase()), formatDate });
    if (p.status === 'move') {
      await this.run([p]);
    } else if (p.reason === 'conflict' && p.to) {
      const key = `${p.from}|${p.to}`;
      if (!this.warned.has(key)) {
        this.warned.add(key);
        new Notice(tr('notice.conflictAuto', { name: file.basename, folder: folderOf(p.to) || tr('place.root') }));
      }
    }
  }
}

/** How many folders are proposed: as many as can be read at a glance. */
const PROPOSED = 3;

interface Proposal {
  folder: string;
  /** Why it is proposed. */
  why: string;
}

interface Question {
  /** The note's name. */
  name: string;
  /** Under the name: how the note starts, or that it is already with its kind. */
  detail: string;
  proposals: Proposal[];
  /** The folder it is in, which the search leaves out. */
  here: string;
  /** Every folder of the vault. */
  folders: string[];
  /** Whether a folder that does not exist can be typed. Gives its path, or null when it is not valid. */
  newFolder: ((typed: string) => string | null) | null;
  /** When filing several: which one this is. The note can then be left where it is. */
  progress: { number: number; count: number } | null;
}

/** The folder chosen, `skip` to leave the note, or null when the window was closed. */
type Answer = { folder: string } | 'skip' | null;

interface Row {
  kind: 'proposal' | 'folder' | 'new' | 'skip';
  folder: string;
  why?: string;
  key?: string;
  match?: SearchResult;
}

class FileModal extends SuggestModal<Row> {
  private answer: Answer = null;
  /** Whether a key alone files the note. Not where folders are called `1 Projects`: there a digit may be the start of a search, and Enter is needed. */
  private atOnce: boolean;

  constructor(
    app: App,
    private question: Question,
    private done: (answer: Answer) => void,
  ) {
    super(app);
    const { name, detail, proposals, progress } = question;
    this.limit = 50;
    this.modalEl.addClass('note-mover-rules-file');
    this.atOnce = !question.folders.some((f) => /(?:^|\/)[0-3]/.test(f));
    const keys = proposals.map((_, i) => i + 1).join(', ');
    this.setPlaceholder(
      proposals.length === 0
        ? tr('file.placeholderNone')
        : Platform.isMobile
          ? tr('file.placeholderTap')
          : tr(this.atOnce ? 'file.placeholder' : 'file.placeholderEnter', { keys }),
    );
    this.emptyStateText = tr('file.noFolder');

    const head = createDiv({ cls: 'note-mover-rules-file-head' });
    const title = head.createDiv({ cls: 'note-mover-rules-file-title' });
    title.createSpan({ text: name, cls: 'note-mover-rules-file-name' });
    if (progress) title.createSpan({ text: tr('file.progress', progress), cls: 'note-mover-rules-file-progress' });
    if (detail) head.createDiv({ text: detail, cls: 'note-mover-rules-file-detail' });
    this.modalEl.prepend(head);

    this.inputEl.addEventListener('keydown', (evt) => {
      // With something typed, a digit is part of a folder's name; a key held down is not a second answer.
      if (!this.atOnce || evt.repeat || this.inputEl.value !== '' || evt.isComposing || evt.ctrlKey || evt.metaKey || evt.altKey) return;
      const row = this.rows().find((r) => r.key === evt.key);
      if (!row) return;
      evt.preventDefault();
      this.selectSuggestion(row, evt);
    });
  }

  private rows(): Row[] {
    const rows: Row[] = this.question.proposals.map((p, i) => ({ kind: 'proposal', folder: p.folder, why: p.why, key: String(i + 1) }));
    if (this.question.progress) rows.push({ kind: 'skip', folder: '', key: '0' });
    return rows;
  }

  getSuggestions(query: string): Row[] {
    const typed = query.trim();
    if (typed === '') return this.rows();
    const search = prepareFuzzySearch(typed);
    const found: Row[] = [];
    const { folders, here } = this.question;
    for (const folder of folders) {
      if (folder === here) continue;
      const match = search(folder || tr('place.rootShort'));
      if (match) found.push({ kind: 'folder', folder, match });
    }
    found.sort((a, b) => (b.match?.score ?? 0) - (a.match?.score ?? 0));
    const fresh = this.question.newFolder?.(typed);
    const taken = (folder: string) => folders.some((f) => f.toLowerCase() === folder.toLowerCase());
    if (fresh && !taken(fresh)) found.splice(this.limit - 1, Infinity, { kind: 'new', folder: fresh });
    // `1` and Enter, where a digit alone does not file.
    return [...this.rows().filter((r) => r.key === typed), ...found];
  }

  renderSuggestion(row: Row, el: HTMLElement): void {
    el.addClass('note-mover-rules-file-row');
    if (row.key) el.createEl('kbd', { text: row.key, cls: 'note-mover-rules-file-key' });
    const text = el.createDiv({ cls: 'note-mover-rules-file-text' });
    const main = text.createDiv({ cls: 'note-mover-rules-file-folder' });
    const folder = row.folder || tr('place.rootShort');
    if (row.kind === 'skip') main.setText(tr('file.skip'));
    else if (row.kind === 'new') main.setText(tr('file.create', { folder }));
    else if (row.match) renderResults(main, folder, row.match);
    else main.setText(folder);
    if (row.why) text.createDiv({ text: row.why, cls: 'note-mover-rules-file-why' });
  }

  onChooseSuggestion(row: Row): void {
    this.answer = row.kind === 'skip' ? 'skip' : { folder: row.folder };
  }

  onClose(): void {
    super.onClose();
    // Obsidian closes the window first and says what was chosen afterwards.
    window.setTimeout(() => this.done(this.answer), 0);
  }
}

function askFolder(app: App, question: Question): Promise<Answer> {
  return new Promise((resolve) => new FileModal(app, question, resolve).open());
}

/** The moves about to happen, each with a checkbox. Nothing moves until the button is pressed. */
class PreviewModal extends Modal {
  private chosen: Set<string>;

  constructor(
    app: App,
    private moves: Extract<Plan, { status: 'move' }>[],
    private conflicts: Extract<Plan, { status: 'skip' }>[],
    private createFolders: boolean,
    private onConfirm: (chosen: Plan[]) => void,
  ) {
    super(app);
    this.chosen = new Set(moves.map((m) => m.from));
  }

  onOpen() {
    this.modalEl.addClass('note-mover-rules-modal');
    this.setTitle(tr('preview.title'));
    this.draw();
  }

  private draw() {
    const { contentEl } = this;
    contentEl.empty();
    const known = new Set(this.app.vault.getAllFolders(true).map((f) => f.path));
    const list = contentEl.createDiv({ cls: 'note-mover-rules-list' });
    for (const m of this.moves) {
      const row = list.createEl('label', { cls: 'note-mover-rules-row' });
      const box = row.createEl('input', { type: 'checkbox' });
      box.checked = this.chosen.has(m.from);
      box.addEventListener('change', () => {
        if (box.checked) this.chosen.add(m.from);
        else this.chosen.delete(m.from);
        this.refresh();
      });
      const text = row.createDiv({ cls: 'note-mover-rules-text' });
      text.createDiv({ text: m.from, cls: 'note-mover-rules-from' });
      const folder = folderOf(m.to);
      const isNew = folder !== '' && !known.has(folder);
      text.createDiv({ text: `→ ${folder || tr('place.rootShort')}${isNew ? (this.createFolders ? tr('preview.newFolder') : tr('preview.folderMissing')) : ''}`, cls: 'note-mover-rules-to' });
    }
    if (this.conflicts.length) {
      contentEl.createEl('h4', { text: tr('preview.willStay', { count: this.conflicts.length }) });
      const stay = contentEl.createEl('ul', { cls: 'note-mover-rules-stay' });
      for (const c of this.conflicts) stay.createEl('li', { text: `${c.from}${c.to ? ` → ${c.to}` : ''}: ${skipText(c.reason, c.detail)}` });
    }
    const always = (this.app.vault as unknown as { getConfig?: (key: string) => unknown }).getConfig?.('alwaysUpdateLinks') === true;
    contentEl.createEl('p', {
      text: always
        ? tr('preview.linksUpdated')
        : tr('preview.linksAsk'),
      cls: always ? 'setting-item-description' : 'note-mover-rules-problem',
    });
    const footer = contentEl.createDiv({ cls: 'modal-button-container' });
    const all = footer.createEl('button', { text: tr('preview.selectAll') });
    all.addEventListener('click', () => {
      this.chosen = new Set(this.moves.map((m) => m.from));
      this.draw();
    });
    const none = footer.createEl('button', { text: tr('preview.selectNone') });
    none.addEventListener('click', () => {
      this.chosen.clear();
      this.draw();
    });
    this.go = footer.createEl('button', { cls: 'mod-cta' });
    this.go.addEventListener('click', () => {
      const chosen = this.moves.filter((m) => this.chosen.has(m.from));
      this.close();
      if (chosen.length) this.onConfirm(chosen);
    });
    footer.createEl('button', { text: tr('preview.cancel') }).addEventListener('click', () => this.close());
    this.refresh();
  }

  private go: HTMLButtonElement | null = null;

  private refresh() {
    if (!this.go) return;
    const n = this.chosen.size;
    this.go.setText(tr(n === 1 ? 'preview.moveOne' : 'preview.moveMany', { count: n }));
    this.go.disabled = n === 0;
  }

  onClose() {
    this.contentEl.empty();
  }
}

const TEXT = {
  autoMove: { name: tr('setting.autoMove.name'), desc: tr('setting.autoMove.desc') },
  createFolders: { name: tr('setting.createFolders.name'), desc: tr('setting.createFolders.desc') },
  excluded: { name: tr('setting.excluded.name'), desc: tr('setting.excluded.desc') },
  rules: { name: tr('setting.rules.name'), desc: tr('setting.rules.desc', { setting: `${DISABLE_PROPERTY}: disable` }) },
};

class NoteMoverSettingTab extends PluginSettingTab {
  private legacy = false;

  constructor(
    app: App,
    private plugin: NoteMoverRulesPlugin,
  ) {
    super(app, plugin);
  }

  /** The settings, described rather than drawn: Obsidian 1.13 and later renders and searches them. Older versions call `display()`. */
  getSettingDefinitions(): SettingDefinitionItem[] {
    const s = this.plugin.settings;
    const d = DEFAULT_SETTINGS;
    return [
      {
        type: 'list',
        heading: TEXT.rules.name,
        emptyState: tr('setting.rules.empty'),
        items: s.rules.map((rule, i) => ({
          name: tr('setting.rule', { number: i + 1 }),
          render: (setting: Setting) => this.drawRule(setting, rule, i),
        })),
        addItem: { name: tr('setting.addRule'), action: () => void this.addRule() },
        onDelete: (i: number) => void this.removeRule(i),
        onReorder: (from: number, to: number) => void this.reorder(from, to),
      },
      {
        type: 'group',
        heading: tr('setting.heading.moving'),
        items: [
          { ...TEXT.autoMove, control: { type: 'toggle', key: 'autoMove', defaultValue: d.autoMove } },
          { ...TEXT.createFolders, control: { type: 'toggle', key: 'createFolders', defaultValue: d.createFolders } },
          { ...TEXT.excluded, control: { type: 'textarea', key: 'excluded', rows: 3, placeholder: 'Templates', defaultValue: '' } },
        ],
      },
      ...(moreDefinitions() as SettingDefinitionItem[]),
    ];
  }

  /** The excluded folders are stored as an array but edited as text. */
  getControlValue(key: string): unknown {
    const s = this.plugin.settings;
    if (key === 'excluded') return s.excluded.join('\n');
    return (s as unknown as Record<string, unknown>)[key];
  }

  async setControlValue(key: string, value: unknown): Promise<void> {
    const s = this.plugin.settings;
    if (key === 'excluded') {
      s.excluded = String(value)
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean);
    } else Object.assign(s, { [key]: value });
    await this.plugin.saveSettings();
  }

  /** Redraws after rules were added, removed or reordered. */
  private redraw() {
    if (this.legacy) {
      this.display();
      return;
    }
    // Obsidian 1.13's re-render of the declarative definitions, looked up because older versions lack it.
    (this as unknown as { update?: () => void }).update?.();
  }

  private async addRule() {
    this.plugin.settings.rules.push(newRule());
    await this.plugin.saveSettings();
    this.redraw();
  }

  private async removeRule(index: number) {
    this.plugin.settings.rules.splice(index, 1);
    await this.plugin.saveSettings();
    this.redraw();
  }

  private async reorder(from: number, to: number) {
    const rules = this.plugin.settings.rules;
    const [moved] = rules.splice(from, 1);
    if (moved) rules.splice(to, 0, moved);
    await this.plugin.saveSettings();
    this.redraw();
  }

  /** The pre-1.13 rendering. Obsidian skips it once `getSettingDefinitions()` returns anything. */
  display(): void {
    this.legacy = true;
    const { containerEl } = this;
    const s = this.plugin.settings;
    containerEl.empty();

    new Setting(containerEl).setName(TEXT.rules.name).setDesc(TEXT.rules.desc).setHeading();
    s.rules.forEach((rule, i) => {
      const setting = new Setting(containerEl);
      this.drawRule(setting, rule, i);
      this.legacyButtons(setting, i);
    });
    new Setting(containerEl).addButton((b) => b.setButtonText(tr('setting.addRule')).setCta().onClick(() => void this.addRule()));

    new Setting(containerEl).setName(tr('setting.heading.moving')).setHeading();
    new Setting(containerEl)
      .setName(TEXT.autoMove.name)
      .setDesc(TEXT.autoMove.desc)
      .addToggle((t) => t.setValue(s.autoMove).onChange((v) => this.setControlValue('autoMove', v)));
    new Setting(containerEl)
      .setName(TEXT.createFolders.name)
      .setDesc(TEXT.createFolders.desc)
      .addToggle((t) => t.setValue(s.createFolders).onChange((v) => this.setControlValue('createFolders', v)));
    new Setting(containerEl)
      .setName(TEXT.excluded.name)
      .setDesc(TEXT.excluded.desc)
      .addTextArea((t) => {
        t.setPlaceholder('Templates')
          .setValue(String(this.getControlValue('excluded')))
          .onChange((v) => this.setControlValue('excluded', v));
        t.inputEl.rows = 3;
      });
    renderMore(this.containerEl, (el) => new Setting(el));
  }

  /** Up, down and delete, which the declarative list draws itself. */
  private legacyButtons(setting: Setting, index: number) {
    const last = this.plugin.settings.rules.length - 1;
    setting.addExtraButton((b) =>
      b
        .setIcon('arrow-up')
        .setTooltip(tr('setting.moveUp'))
        .setDisabled(index === 0)
        .onClick(() => void this.reorder(index, index - 1)),
    );
    setting.addExtraButton((b) =>
      b
        .setIcon('arrow-down')
        .setTooltip(tr('setting.moveDown'))
        .setDisabled(index === last)
        .onClick(() => void this.reorder(index, index + 1)),
    );
    setting.addExtraButton((b) =>
      b
        .setIcon('trash')
        .setTooltip(tr('setting.deleteRule'))
        .onClick(() => void this.removeRule(index)),
    );
  }

  private drawRule(setting: Setting, rule: Rule, index: number) {
    const save = () => this.plugin.saveSettings();
    setting.setName(tr('setting.rule', { number: index + 1 }));
    setting.settingEl.addClass('note-mover-rules-rule');
    const show = () => {
      const problem = ruleProblem(rule);
      setting.setDesc(problem ?? describeRule(rule));
      setting.descEl.toggleClass('note-mover-rules-problem', Boolean(problem));
      const example = problem ? null : this.plugin.exampleFor(rule);
      if (example) setting.descEl.createDiv({ text: example, cls: 'note-mover-rules-example' });
    };
    setting.addToggle((t) =>
      t.setValue(rule.enabled).onChange(async (v) => {
        rule.enabled = v;
        await save();
      }),
    );
    setting.addDropdown((d) =>
      d
        .addOptions(RULE_TYPES)
        .setValue(rule.type)
        .onChange(async (v) => {
          rule.type = v as RuleType;
          await save();
          this.redraw();
        }),
    );
    if (rule.type === 'property') {
      setting.addText((t) => {
        t.setPlaceholder(tr('setting.placeholder.property'))
          .setValue(rule.property)
          .onChange(async (v) => {
            rule.property = v;
            show();
            await save();
          });
        t.inputEl.addClass('note-mover-rules-input');
      });
    }
    setting.addText((t) => {
      t.setPlaceholder(rule.type === 'tag' ? '#project' : rule.type === 'property' ? tr('setting.placeholder.value') : '^\\d{4}-\\d{2}-\\d{2}')
        .setValue(rule.value)
        .onChange(async (v) => {
          rule.value = v;
          show();
          await save();
        });
      t.inputEl.addClass('note-mover-rules-input');
    });
    setting.addText((t) => {
      t.setPlaceholder(tr('setting.placeholder.folder'))
        .setValue(rule.destination)
        .onChange(async (v) => {
          rule.destination = v;
          syncDate();
          show();
          await save();
        });
      t.inputEl.addClass('note-mover-rules-input');
    });
    let dateInput: HTMLInputElement | null = null;
    const syncDate = () => dateInput?.toggleClass('note-mover-rules-hidden', !rule.destination.includes('{{date'));
    setting.addText((t) => {
      t.setPlaceholder(tr('setting.placeholder.dateProperty'))
        .setValue(rule.dateProperty ?? '')
        .onChange(async (v) => {
          rule.dateProperty = v;
          show();
          await save();
        });
      t.inputEl.addClass('note-mover-rules-input');
      dateInput = t.inputEl;
    });
    syncDate();
    show();
  }
}
