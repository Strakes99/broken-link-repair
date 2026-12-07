# Broken Link Repair

You write `[[Axel]]` in a dozen notes before the note exists. Later you create it as `Alex`, and every `[[Axel]]` stays broken. Renaming no longer helps, because the right note already exists.

Broken Link Repair finds those links and points all of them to the right note in one step. It also shows every alias a note is linked with, so the ones you keep typing in links can go into its `aliases` property.

Works on desktop and mobile. Requires Obsidian 1.13.0 or later. The interface is in English.

## Repair broken links

Open the view with the ribbon icon or the command **Open broken links**. It opens as a tab and lists every link in your vault that points to a note that does not exist, grouped by the name it points to.

- **Suggestions**: each broken link shows the note with the most similar name. Names that differ by one or two letters, or where one name contains the other, count as likely mistakes. Aliases are compared too.
- **Likely mistakes only**: hides the links that have no similar note. These are usually notes you have not written yet, not mistakes.
- **Suggest notes not created yet**: also suggests names that other links already use but have no note. Useful when `[[Barov]]` should have been `[[Barov von Zarovich]]` and neither note exists yet.
- **Search** by name, and expand a row to see every note that uses the link, with a preview of the line. Click a preview to open the note.
- **Ignore suggestion** hides one pair (this broken link with this suggested note). **Ignore note** hides the broken link completely. The **Ignored** button lists everything you ignored and lets you restore some or all of it.

### The Repair dialog

**Repair** opens a dialog where you choose the destination:

- one of the similar notes, or any other note with **Choose note...**;
- a note that does not exist yet: pick one that is already linked, or type a new name.

Two options:

- **Keep "Axel" as the link text**: links without their own text keep reading the same, as `[[Alex|Axel]]`. Links that already have text keep it. This is switched on for you when the broken name is part of the chosen name (`Barov` in `Barov von Zarovich`).
- **Add "Axel" as an alias**: adds the old name to the `aliases` property of the chosen note.

The dialog lists the notes that will change before you confirm. All of these are rewritten, in the note text and in properties:

| Before | After |
|---|---|
| `[[Axel]]` | `[[Alex]]` |
| `[[Axel#Section]]` | `[[Alex#Section]]` |
| `[[Axel\|the smith]]` | `[[Alex\|the smith]]` |
| `![[Axel]]` | `![[Alex]]` |
| `[the smith](Axel.md)` | `[the smith](Alex.md)` |

A link is only changed if it still reads exactly as it did when the list was built. Links in a note that changed in the meantime are skipped and stay in the list.

There is no undo button. To revert a repair, use Obsidian's undo in each note or the File recovery core plugin.

Not covered: links to a missing section or block inside a note that does exist, and links to files that are not notes (attachments and files in hidden folders are left out of the list).

## Aliases

### Aliases panel

A sidebar panel that follows the active note, like the backlinks panel. It shows one list with:

- the aliases in the note's `aliases` property, marked with a check;
- the texts used in links to the note, such as `[[Alex|the smith]]`, with the number of uses.

Texts that are not in the property have a **+** button to add them, and **Add all** adds every missing one. A text equal to the note name is not listed. Embeds are not counted.

When the same alias is written with different capitalization (`Lord Alex` in the property, `[[Alex|Lord alex]]` in a link), each variant is shown below it. **Fix** rewrites those links to match the property; if the alias is not in the property, **Use this** makes one variant the form used everywhere.

Expand an alias to see the notes that use it, with a preview of each line.

Turn the panel off in **Settings → Broken Link Repair → Show the aliases panel**. The command **Open aliases panel** opens it at any time.

### All aliases

The command **Open all aliases**, or the list button at the top of the panel, opens a tab with every note that has aliases. Search by note name, or switch on **Only notes with aliases missing from the property** to find the notes that need attention.

## Links from other plugins

Other plugins can list their own broken links in the same view. Each one gets a switch next to the filters, and its links show a label with their type.

[Strakes TTRPG](https://github.com/Strakes99/Strakes-ttrpg) uses this for its `{@spell …}`, `{@creature …}` and `{@condition …}` links. The alias option is not available for these links.

For plugin developers: Broken Link Repair triggers the workspace event `broken-link-repair:ready` with its API when it loads, and answers the event `broken-link-repair:request-api` (triggered with a callback) if it is already loaded. The API has `registerProvider(provider)`, which returns a function that removes the provider, and `providerChanged(id)`. A provider gives its broken links (`scan`), what exists for each type (`candidates`) and does the rewriting (`repair`). The types are in [src/providers/types.ts](src/providers/types.ts).

## Data and files

- Repairs and alias changes edit your notes: the text with `Vault.process` and the properties with `FileManager.processFrontMatter`.
- The setting and the ignored lists are stored in the plugin's `data.json`.
- The state of the filters is stored with the workspace layout.

## Notes for reviewers

- **Vault enumeration**: finding broken links and alias uses needs every note. The plugin reads them from Obsidian's metadata cache (`unresolvedLinks`, `resolvedLinks`, `getFileCache`). Note files are read only to show a preview or to apply a change you confirmed.
- **Other plugins** connect through workspace events only. No internal Obsidian API is used.
- **Network and telemetry**: none.
- **Clipboard**: not used.

## License

Released under the [MIT License](LICENSE).

## Development

```bash
npm install
npm run dev     # rebuild on save
npm run build   # type-check + production build
npm test        # run the tests in tests/
```
