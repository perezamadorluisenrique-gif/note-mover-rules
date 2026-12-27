# Note Mover Rules

File notes into the right folder: one key, from where similar notes already are, or by rules on tags, properties, titles and paths.

![The preview: four notes from the inbox ready to move to Recipes, Journal and Archive, one note that stays because a note with that name is already there](https://raw.githubusercontent.com/perezamadorluisenrique-gif/note-mover-rules/main/docs/preview.png)

Nothing moves until you ask (or turn on automatic moving), a bulk move shows you every move first, and every move can be undone.

**Interface languages:** English, 简体中文, 日本語, 한국어, Español, Deutsch, Français, Português (Brasil) and Русский, following Obsidian's language setting. A translation that reads wrong? [Open an issue](https://github.com/perezamadorluisenrique-gif/note-mover-rules/issues/new/choose) with the text and what it should say.

## File a note with one key, without rules

Run **File this note where similar notes are**. The plugin compares the note with the rest of your vault and proposes up to three folders, each with the notes that made it think so. Press **1**, **2** or **3**. (If your folders start with a number, such as `1 Projects`, the key waits for **Enter**, so that you can also type it to search.)

![A note called Garlic soup and three proposed folders: Cook, because it is like Garlic bread and Lentil soup, then two more](https://raw.githubusercontent.com/perezamadorluisenrique-gif/note-mover-rules/main/docs/file-note.png)

- None of them is right? Type to search every folder, or to create one.
- An inbox to empty? **File the notes in this folder one by one** goes through it: each note with how it starts and its folders. **0** leaves a note where it is, and Escape stops.
- It looks at titles (and their shape: `2026-12-03 Call` resembles other dated notes), tags, properties, headings, links and text. Notes in your excluded folders have no say, and the folder where Obsidian puts new notes is never proposed.
- If one of your rules matches the note, its folder comes first.
- Every move can be undone, and a note you filed by hand is not moved by a rule until you restart Obsidian.

It also learns from what you do: where you filed the last notes from the same folder, with this command or by dragging them, which folders you are working in, folders named after a year or a month (`Journal/2026`), and folder names that appear in the note's title. A folder that already has a note with the same name is not proposed.

How good is it? It was measured on 176 moves that people had really made in 12 public collections of notes, none of them used to build it: the right folder came first almost 8 times out of 10 (4 or 5 before version 0.5.0) and was among the three more than 9 times out of 10. It varies a lot from one vault to another, and the first note of a new topic is harder: 7 out of 10. That is why it asks instead of moving on its own.

There is no AI and nothing to train. It reads your notes the first time you use it each session and keeps the comparison in memory. The only thing it saves, with the plugin's settings in your vault, is the folders of the last 200 notes you moved by hand: from which one, to which one and when.

## Rules

A rule has a condition and a destination folder. A note goes to the folder of the **first rule that matches it**, checked from the top, so put the specific rules first.

| Condition | Matches |
|---|---|
| Tag | A tag, nested tags included: `#project` matches `#project` and `#project/alpha`, not `#projects`. Body tags and the `tags` property both count. |
| Property | A property equal to a value (ignoring case), or one item of a list property. Leave the value empty to match any note that has the property filled in. |
| Title matches | A regular expression tested against the note's name, ignoring case. `^\d{4}-\d{2}-\d{2}$` matches daily notes. |
| Path matches | A regular expression tested against the whole path, for example `^[^/]+\.md$` for notes in the vault root. |

![The settings: three rules, each with a condition and a folder](https://raw.githubusercontent.com/perezamadorluisenrique-gif/note-mover-rules/main/docs/settings.png)

Things that keep it from surprising you:

- A note **already inside** the destination folder (or one of its subfolders) stays where it is, and a rule that matches it stops later rules from moving it.
- A note is never overwritten: if a note with that name is already in the destination, it stays and the preview lists it separately.
- Two rules that would send a note back and forth (a path rule matching the new folder, say) never move it: the preview lists it as staying.
- Notes in an excluded folder (`Templates` by default, names compared ignoring case) never move, and neither does a note with `note-mover: disable` in its properties.
- A rule with a problem (an invalid regular expression, an empty tag) says so in the settings and never matches.
- The destination folder is created if it does not exist, unless you turn that off.

## Folders built from the note

A destination can hold placeholders, so one rule files notes by year, project or type:

| Placeholder | Becomes |
|---|---|
| `{{date:YYYY/MM}}` | The note's date in any [Moment format](https://momentjs.com/docs/#/displaying/format/). It comes from the property named in the rule's **Date from property** field when that holds a date such as `2026-10-09`; otherwise from the note's creation time. |
| `{{property:project}}` | The property's value; the first item of a list; `[[links]]` without the brackets. |
| `{{tag}}` | The tag that made a tag rule match, with nested tags kept as folders: `#project/alpha` gives `project/alpha`. |
| `{{title}}` | The note's name. |
| `{{parent}}` | The name of the folder the note is in now. |

For example, `Journal/{{date:YYYY/MM}}` sends a note created in October 2026 to `Journal/2026/10`, and `Projects/{{property:project}}` sends a note with `project: Apollo` to `Projects/Apollo`. Under a rule with placeholders the settings show what the destination comes to for the note you have open.

- Values are made safe for folder names: `\ / : * ? " < > |` are removed or replaced, leading and trailing dots and spaces are dropped, and `..` never survives.
- If a placeholder comes out empty (no such property, no date, no matching tag), the rule does not move that note, and later rules do not take it either. The preview lists it under "Will stay" as, for example, "skipped: empty {{property:project}}".
- The creation time is the file's, and copying or syncing a vault can reset it. For a date that must not change, put it in a property and name that property in the rule.
- The preview with its checkboxes, undo, **Create missing folders**, moving by itself and excluded folders all work with placeholders. A note already inside its resolved folder stays.

## Commands

| Command | What it does |
|---|---|
| File this note where similar notes are | Proposes up to three folders for the open note; one key moves it. |
| File the notes in this folder one by one | The same for each note right in the open note's folder, one after another. |
| Move this note by the rules | Moves the open note now, or tells you why it stays. |
| Preview moves for the notes in this folder | Lists every move for the notes in the open note's folder (subfolders included) with a checkbox for each. Nothing moves until you press the button. |
| Preview moves for every note | The same for the whole vault. |
| Undo the last move | Puts the last batch back; run it again to step back through earlier batches (the last 500). A note that was moved again or whose old place is taken stays where it is. |

The file explorer's menu also has **File where similar notes are** on a note, and **File notes one by one** and **Move notes by the rules** on a folder.

Moves use Obsidian's own rename, so links to the moved notes update as usual. Turn on **Automatically update internal links** in Settings → Files and links first: otherwise Obsidian asks about links once per note that has links to it, after each move. The preview warns you when it is off.

## Moving by itself

Turn on **Move notes by themselves** and a note that is edited or renamed and now matches a rule moves two seconds later, so a half-typed tag does not send it away. It is off by default. If the destination already has a note with that name, you get one notice and the note stays. A note you put back with undo is not moved by itself again, and for five seconds after a move the plugin ignores edits (Obsidian rewriting links in other notes), so a move never sets off more moves.

## Coming from Auto Note Mover

The rules work the same way (first match wins, a tag or a title regular expression picks the folder), plus properties and paths, a preview before bulk moves and undo. Rules are not imported; they take a minute to re-enter. `note-mover: disable` in the properties replaces Auto Note Mover's `AutoNoteMover: disable`.

## Privacy

It reads your notes' tags, properties and names to match rules, and their text to find similar notes when you ask where a note goes, and moves files inside your vault. It makes no network requests and sends nothing anywhere.

## Installation

In Obsidian, open **Settings → Community plugins → Browse** and search for "Note Mover Rules".

## More plugins by Siulved54

| Plugin | What it does | Source |
| --- | --- | --- |
| [Shared Blocks](https://obsidian.md/plugins?id=shared-blocks) | Write a block of text once and reuse it in any note. Edit the source and every reference re-renders live. | [shared-blocks](https://github.com/perezamadorluisenrique-gif/shared-blocks) |
| [Text Case and Cleanup](https://obsidian.md/plugins?id=text-format) | Change case, make camelCase or slugs, sort lines and remove duplicates, and repair text pasted out of a PDF, without touching code or URLs. | [text-format](https://github.com/perezamadorluisenrique-gif/text-format) |
| [Typography as You Type](https://obsidian.md/plugins?id=typography-as-you-type) | Curly quotes, dashes and ellipses as you type, kept out of code and maths, with Backspace to take one back. | [smart-typography-plugin](https://github.com/perezamadorluisenrique-gif/smart-typography-plugin) |
| [Section Numbering](https://obsidian.md/plugins?id=section-numbering) | Number headings as an outline (1, 1.1, 1.2) and keep every link to them working when they renumber. | [section-numbering](https://github.com/perezamadorluisenrique-gif/section-numbering) |
| [Spreadsheet to Table](https://obsidian.md/plugins?id=spreadsheet-to-table) | Paste cells from Excel or Google Sheets as a Markdown table with a real header, insert CSV files, and copy tables back out. | [spreadsheet-to-table](https://github.com/perezamadorluisenrique-gif/spreadsheet-to-table) |
| [Hybrid Line Numbers](https://obsidian.md/plugins?id=hybrid-line-numbers) | Relative and hybrid line numbers for Vim-style jumps, where a folded section counts as one line. | [hybrid-line-numbers](https://github.com/perezamadorluisenrique-gif/hybrid-line-numbers) |
| [List Item Callouts](https://obsidian.md/plugins?id=list-item-callouts) | Colour a single list item as a callout by starting it with a character such as `&`, `!` or `?`. | [list-item-callouts](https://github.com/perezamadorluisenrique-gif/list-item-callouts) |
| [Folder Counts](https://obsidian.md/plugins?id=folder-counts) | See how many notes or files each folder holds, right in the file explorer, with a vault total and folder exclusions. | [folder-counts](https://github.com/perezamadorluisenrique-gif/folder-counts) |
| [Note Reading Time](https://obsidian.md/plugins?id=note-reading-time) | Reading time of the current note or your selection in the status bar, optionally saved to a property. | [note-reading-time](https://github.com/perezamadorluisenrique-gif/note-reading-time) |
| [Task Rollover](https://obsidian.md/plugins?id=task-rollover) | Roll unfinished tasks from your last daily note into today's when it is created, with a real undo. | [task-rollover](https://github.com/perezamadorluisenrique-gif/task-rollover) |
| [Zoom Into Section](https://obsidian.md/plugins?id=zoom-into-section) | Zoom into a heading or list item to see only it and its contents, with a breadcrumb bar to climb back out. | [zoom-into-section](https://github.com/perezamadorluisenrique-gif/zoom-into-section) |
| [Link Title on Paste](https://obsidian.md/plugins?id=link-title-on-paste) | Paste a web address and get a Markdown link with the page's title, fetched in the background and undone in one step. | [link-title-on-paste](https://github.com/perezamadorluisenrique-gif/link-title-on-paste) |
| [Update Radar](https://obsidian.md/plugins?id=update-radar) | Checks your installed community plugins for updates in the background, shows what changed, and flags the ones that look abandoned. | [community-update-checker](https://github.com/perezamadorluisenrique-gif/community-update-checker) |
| [Dataview to Bases](https://obsidian.md/plugins?id=dataview-to-bases) | Convert Dataview queries into Bases blocks, and see which queries in your vault can be converted. | [dataview-to-bases](https://github.com/perezamadorluisenrique-gif/dataview-to-bases) |
| [Line Editing Commands](https://obsidian.md/plugins?id=line-editing-commands) | Duplicate, join, sort and reverse lines, insert blank lines and jump to a line number, with multi-cursor support. | [line-editing-commands](https://github.com/perezamadorluisenrique-gif/line-editing-commands) |
| [Tab History](https://obsidian.md/plugins?id=tab-history) | Keeps each tab's back and forward history across restarts, and adds commands to move, maximize and close tabs. | [tab-history](https://github.com/perezamadorluisenrique-gif/tab-history) |
| [URL Cards](https://obsidian.md/plugins?id=url-cards) | Shows web addresses as cards with title, description and image, and reads existing cardlink blocks. | [url-cards](https://github.com/perezamadorluisenrique-gif/url-cards) |
| [Vim Config](https://obsidian.md/plugins?id=vim-config) | Loads a vimrc-style file from your vault so your key mappings and editor commands are ready when vim mode starts. | [vim-config](https://github.com/perezamadorluisenrique-gif/vim-config) |
| [Task Archive](https://obsidian.md/plugins?id=task-archive) | Moves completed tasks, with their sub-items, into an archive section or note. | [task-archive](https://github.com/perezamadorluisenrique-gif/task-archive) |
| [Revisit Later](https://obsidian.md/plugins?id=revisit-later) | Link the current note into a future daily note, with a date typed in plain English, so it comes back when you want to review it. | [revisit-later](https://github.com/perezamadorluisenrique-gif/revisit-later) |
| [Explorer Colors Plus](https://obsidian.md/plugins?id=explorer-colors-plus) | Color files and folders in the file explorer, with a palette, cascading to children, and import from File Color. | [explorer-colors-plus](https://github.com/perezamadorluisenrique-gif/explorer-colors-plus) |
| [Book Lookup](https://obsidian.md/plugins?id=book-lookup) | Create book notes from Open Library or Google Books, with cover images, ISBN search and Book Search compatible templates. | [book-lookup](https://github.com/perezamadorluisenrique-gif/book-lookup) |
| [Web Search Menu](https://obsidian.md/plugins?id=web-search-menu) | Search the web for selected text or the note title from the right-click menu, with engines you define. | [web-search-menu](https://github.com/perezamadorluisenrique-gif/web-search-menu) |
| [Word Lookup](https://obsidian.md/plugins?id=word-lookup) | Look up any word in a sidebar dictionary with definitions, phonetics, synonyms and antonyms, or create a note for it. | [word-lookup](https://github.com/perezamadorluisenrique-gif/word-lookup) |
| [Quick Translate](https://obsidian.md/plugins?id=quick-translate) | Translate the selection or a whole note into another language with no account, keeping links, code and front matter untouched. | [quick-translate](https://github.com/perezamadorluisenrique-gif/quick-translate) |
| [Dice Rolls](https://obsidian.md/plugins?id=dice-rolls) | Inline dice rolls you click to reroll, in Live Preview and Reading view, with full dice notation, a roll dialog and a roll history. Reads Dice Roller notes. | [dice-rolls](https://github.com/perezamadorluisenrique-gif/dice-rolls) |
| [Claude Studio](https://obsidian.md/plugins?id=claude-studio) | Notion-style AI writing, chat and vault tools powered by your local Claude Code CLI. | [claude-studio](https://github.com/perezamadorluisenrique-gif/claude-studio) |
| [Book Studio](https://obsidian.md/plugins?id=book-studio) | Turn notes into a print-ready paperback PDF and an EPUB 3, entirely on your device. | [book-studio](https://github.com/perezamadorluisenrique-gif/book-studio) |
| [Emoji Search](https://obsidian.md/plugins?id=emoji-search) | Insert emojis from a searchable picker or by typing a :shortcode. | [emoji-search](https://github.com/perezamadorluisenrique-gif/emoji-search) |
| [Inline TOC](https://obsidian.md/plugins?id=inline-toc) | Show a live table of contents inside any note with a toc code block, or insert a plain Markdown one. | [inline-toc](https://github.com/perezamadorluisenrique-gif/inline-toc) |

All of them are in the community directory: Settings -> Community plugins ->
Browse, then search for the name. Demos and install links for every one:
[the catalog](https://perezamadorluisenrique-gif.github.io/catalog/).

Follow new plugins and updates on X: [@luenpereza](https://x.com/luenpereza)
