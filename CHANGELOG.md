# Changelog

The release workflow uses the section named after the version being released
as the release description, so every version needs one. `npm version <x.y.z>`
renames the `Unreleased` heading below to that version.

## 0.5.1

- Settings: a last row in the list of other plugins opens my shop. This plugin stays free and has no paid version.

## 0.5.0

- **File this note where similar notes are** is right first time more often. It now also remembers where you filed the last notes from the same folder, with its own command or by dragging them, and looks at which folders you are working in, at folders named after a year or a month, and at folder names that appear in the title. On moves people had really made in public vaults, the first folder was the right one 78 % of the time, up from 46 %.
- A folder that already has a note with the same name is no longer proposed: the note would not fit there.
- Undoing a move also makes it forget that move.

## 0.4.0

- New: **File this note where similar notes are**. No rules to write: it compares the open note with the rest of your vault (title, tags, properties, links and text), proposes up to three folders and says which notes it looked like. Press 1, 2 or 3, or type to search every folder or create one. Your own rules still come first.
- New: **File the notes in this folder one by one**, for an inbox: each note with how it starts and its folders, one key each, 0 to leave it. Both are also in the file explorer's menu.
- Undo steps back through the last 500 moves instead of 20.

## 0.3.0

- The interface is translated into Chinese, Japanese, Korean, Spanish, German, French, Brazilian Portuguese and Russian, following Obsidian's language setting.

## 0.2.0

- Destinations can be built from the note: `{{date:YYYY/MM}}` (from a property or the creation time), `{{property:name}}`, `{{tag}}`, `{{title}}` and `{{parent}}`, so one rule files notes by year, project or type. A note whose placeholder is empty stays, and the settings show an example for the open note.

## 0.1.0

- First release: ordered rules on tags, properties, titles and paths; move the open note or preview a folder or the whole vault with a checkbox per move; undo the last batch; optional automatic moving; excluded folders and a `note-mover: disable` property.
