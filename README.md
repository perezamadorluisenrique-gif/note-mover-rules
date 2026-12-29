# Note Mover Rules

An inbox full of loose notes? It shows them one by one, proposes the folder where similar notes already are, and you press **1**.

[![Install free](https://raw.githubusercontent.com/perezamadorluisenrique-gif/note-mover-rules/main/docs/install-free.svg)](https://obsidian.md/plugins?id=note-mover-rules)

![Notes from an inbox come up one by one with proposed folders; pressing 1 files each, and the inbox ends up empty](https://raw.githubusercontent.com/perezamadorluisenrique-gif/note-mover-rules/main/docs/cover.gif)

**Start here:** open any note in your inbox folder and run **File the notes in this folder one by one**. Press **1**, **2** or **3** to file it, **0** to leave it where it is, Escape to stop. No rules to write.

## Why this one

- **Nothing moves behind your back.** You press the key for each note, bulk moves are listed first, and **Undo the last move** puts them back.
- **It learns from your own folders**, on your computer. No AI service, no network requests.
- **Rules when you want them:** by tag, property, title or path, with folders such as `Journal/{{date:YYYY/MM}}` made from the note.
- **Your links keep working**, because moves use Obsidian’s own rename. A note is never overwritten.

Free and open source, on desktop and mobile.

By the same author: [35 more free plugins](https://perezamadorluisenrique-gif.github.io/catalog/) and [a small shop](https://plugins.bolsterfy.com/obsidian-plugins?ref=readme-top-note-mover-rules).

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

## More plugins by Siulved54

Free, like this one:

- **[Folder Counts](https://obsidian.md/plugins?id=folder-counts)**: See how many notes or files each folder holds, right in the file explorer, with a vault total and folder exclusions.
- **[Explorer Colors Plus](https://obsidian.md/plugins?id=explorer-colors-plus)**: Color files and folders in the file explorer, with a palette, cascading to children, and import from File Color.
- **[Random Note Filters](https://obsidian.md/plugins?id=random-note-filters)**: Open or link a random note from a folder, tag, property or the current search results.

[All 36 free plugins, with demos](https://perezamadorluisenrique-gif.github.io/catalog/)

### The shop

[![Visit the shop](https://raw.githubusercontent.com/perezamadorluisenrique-gif/note-mover-rules/main/docs/shop.svg)](https://plugins.bolsterfy.com/obsidian-plugins?ref=readme-note-mover-rules)

Note Mover Rules is free and complete: it has no paid version. The shop sells optional extras for some of my other plugins, one payment each, no subscription. [Book Studio Pro](https://plugins.bolsterfy.com/plugins/book-studio-pro?ref=readme-note-mover-rules) lays out a book ready to print, [Update Radar Pro](https://plugins.bolsterfy.com/plugins/update-radar-pro?ref=readme-note-mover-rules) takes your plugins back to a day that worked, and there are ready-made vaults for [a book](https://plugins.bolsterfy.com/plugins/kdp-book-vault?ref=readme-note-mover-rules) or [a thesis](https://plugins.bolsterfy.com/plugins/thesis-report-vault?ref=readme-note-mover-rules).

The settings tab ends with a short version of this list. It is fixed text: it loads nothing and sends nothing.

Follow new plugins and updates on X: [@luenpereza](https://x.com/luenpereza)

## Languages

**Interface languages:** English, 简体中文, 日本語, 한국어, Español, Deutsch, Français, Português (Brasil) and Русский, following Obsidian's language setting. A translation that reads wrong? [Open an issue](https://github.com/perezamadorluisenrique-gif/note-mover-rules/issues/new/choose) with the text and what it should say.

## Installation

In Obsidian, open **Settings → Community plugins → Browse** and search for "Note Mover Rules".
