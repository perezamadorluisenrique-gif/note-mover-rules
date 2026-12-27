// The source of the message keys and the fallback language. Every other file in
// this folder must have exactly these keys and the same {placeholders}; the
// build fails on a missing or extra key and `tests/i18n.test.ts` checks the rest.
// Generated from obsidian-dev/tools/i18n/catalogs/<plugin>.txt by catalogs.mjs.
const en = {
  // Commands
  'command.fileNote': 'File this note where similar notes are',
  'command.fileFolder': 'File the notes in this folder one by one',
  'command.moveActive': 'Move this note by the rules',
  'command.previewFolder': 'Preview moves for the notes in this folder',
  'command.previewAll': 'Preview moves for every note',
  'command.undo': 'Undo the last move',
  'menu.fileNote': 'File where similar notes are',
  'menu.fileFolder': 'File notes one by one',
  'menu.moveFolder': 'Move notes by the rules',

  // Rule types
  'rule.type.tag': 'Tag',
  'rule.type.property': 'Property',
  'rule.type.title': 'Title matches',
  'rule.type.path': 'Path matches',
  'rule.describeTitle': 'title /{value}/ → {dest}',
  'rule.describePath': 'path /{value}/ → {dest}',

  // Why a note stays
  'skip.excluded': 'in an excluded folder',
  'skip.disabled': 'has {setting}',
  'skip.noRule': 'matches no rule',
  'skip.inPlace': 'already in its folder',
  'skip.conflict': 'a note with that name is already there',
  'skip.unstable': 'another rule would move it again from its new folder',
  'skip.empty': 'skipped: empty placeholder',
  'skip.emptyNamed': 'skipped: empty {name}',
  'skip.invalid': 'the destination is not valid',

  // Rule problems
  'problem.invalidFolder': 'The destination is not a valid folder path.',
  'problem.enterTag': 'Enter a tag.',
  'problem.enterProperty': 'Enter a property name.',
  'problem.enterRegex': 'Enter a regular expression.',
  'problem.badRegex': 'The regular expression is not valid.',
  'template.unclosed': 'A {braces} is not closed.',
  'template.needsFormat': '{date} needs a format, for example {example}.',
  'template.needsProperty': '{property} needs a property name, for example {example}.',
  'template.unknown': 'Unknown placeholder {raw}. Use {date}, {property}, {tag}, {title} or {parent}.',

  // Places
  'place.root': 'the vault root',
  'place.rootShort': 'vault root',

  // Notices
  'notice.addRule': 'Add a rule in the settings first.',
  'notice.nothingToMove': 'No notes to move: none matches a rule outside its folder.',
  'notice.stays': '“{name}” stays: {reason}.',
  'notice.movedOne': 'Moved “{name}” to {folder}.',
  'notice.movedMany': 'Moved {count} notes. Run “{command}” to put them back.',
  'notice.notMoved': '{count} not moved:',
  'notice.putBackOne': 'Put {count} note back.',
  'notice.putBackMany': 'Put {count} notes back.',
  'notice.couldNotGoBack': '{count} could not go back: moved or replaced since.',
  'notice.conflictAuto': '“{name}” was not moved: a note with that name is already in {folder}.',
  'problem.conflict': '“{name}”: a note with that name is already in {folder}.',
  'problem.folderMissing': '“{name}”: the folder {folder} does not exist.',
  'problem.error': '“{name}”: {message}',

  // File this note
  'file.placeholder': 'Press {keys}, or type to search every folder',
  'file.placeholderEnter': '{keys} and Enter, or type to search every folder',
  'file.placeholderTap': 'Tap a folder, or type to search them all',
  'file.placeholderNone': 'No similar notes yet: type to search the folders',
  'file.noFolder': 'No folder with that name.',
  'file.likeOne': 'Like “{a}”',
  'file.likeTwo': 'Like “{a}” and “{b}”',
  'file.likeBefore': 'Where you last filed notes from “{folder}”',
  'file.byRule': 'By your rules',
  'file.alreadyHere': 'Notes like this one are already in its folder, {folder}.',
  'file.progress': '{number} of {count}',
  'file.skip': 'Leave it where it is',
  'file.create': 'Create the folder {folder}',
  'notice.reading': 'Reading your notes to compare them…',
  'notice.nothingToFile': 'There are no notes right in this folder.',
  'notice.filedOne': 'Filed {count} note.',
  'notice.filedMany': 'Filed {count} notes. “{command}” takes them back one at a time.',

  // Settings example line
  'example.line': 'For “{name}”: {result}{note}',
  'example.mismatch': ' (the note does not match this rule)',

  // Preview window
  'preview.title': 'Move notes by the rules',
  'preview.newFolder': ' (new folder)',
  'preview.folderMissing': ' (folder missing: will not move)',
  'preview.willStay': 'Will stay ({count})',
  'preview.linksUpdated': 'Links to moved notes are updated.',
  'preview.linksAsk': 'Obsidian will ask whether to update links, once per note that has links to it, after that note has moved. Turn on “Automatically update internal links” in Settings → Files and links first to move everything in one go.',
  'preview.selectAll': 'Select all',
  'preview.selectNone': 'Select none',
  'preview.cancel': 'Cancel',
  'preview.moveOne': 'Move {count} note',
  'preview.moveMany': 'Move {count} notes',

  // Settings
  'setting.autoMove.name': 'Move notes by themselves',
  'setting.autoMove.desc': 'When a note is edited or renamed and now matches a rule, move it two seconds later. Off: notes move only with the commands. The undo command takes it back, and that note is not moved by itself again. Turn on “Automatically update internal links” in Settings → Files and links, or Obsidian asks about links after every move.',
  'setting.createFolders.name': 'Create missing folders',
  'setting.createFolders.desc': 'When a destination folder does not exist, create it. Off: the note stays and you are told.',
  'setting.excluded.name': 'Never move notes in these folders',
  'setting.excluded.desc': 'One folder per line. Subfolders are included.',
  'setting.rules.name': 'Rules',
  'setting.rules.desc': 'A note goes to the folder of the first rule that matches it, checked from the top. A note already inside that folder stays. A note with {setting} in its properties is never moved. Titles and paths use regular expressions, ignoring case.',
  'setting.rules.empty': 'No rules yet. Press + to add one.',
  'setting.rule': 'Rule {number}',
  'setting.addRule': 'Add rule',
  'setting.heading.moving': 'Moving',
  'setting.moveUp': 'Move up',
  'setting.moveDown': 'Move down',
  'setting.deleteRule': 'Delete rule',
  'setting.placeholder.property': 'Property',
  'setting.placeholder.value': 'Value (any)',
  'setting.placeholder.folder': 'Folder',
  'setting.placeholder.dateProperty': 'Date from property (default: created)',
} as const;

export default en;
