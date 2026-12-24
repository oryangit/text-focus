# Text Focus

A Chrome extension for reading and understanding the text you select. Select text on any page and a small menu appears beside it, with what fits the selection.

![Focus: the page is dimmed around the selected text, with a line and a timer marking the place](docs/focus.png)

- **Focus** (four words or more) dims the rest of the page, marks your line and times each paragraph, so you can see your pace. The toolbar button and Alt+Shift+F (Option+Shift+F on a Mac) do the same. Esc closes it.
- **Sort and filter** (tables, and text laid out like one) opens the table in a panel: sort, filter, search, hide columns, total or average, copy.
- **What is this?** (one to twelve words) shows a card from Wikipedia with key facts from Wikidata. If a name could mean several things, the card says so and lists the choices.

It works on English and Hebrew pages, left to right and right to left, in light and dark. The menus are in English.

| Sort and filter | What is this? |
| --- | --- |
| ![A table on a page opened in a panel and sorted by rating](docs/table.png) | ![A card about Iceland beside the selected word](docs/what-is-this.png) |

## Install

1. Download this repository and unzip it.
2. Open `chrome://extensions` and turn on Developer mode.
3. Press "Load unpacked" and pick the `extension` folder.

A welcome page opens with a text to try it on and the settings.

## Privacy

Only "What is this?" sends anything: the words you selected go to Wikipedia when you press it. The text around them is compared in your browser. See [PRIVACY.md](PRIVACY.md).

## The code

The extension is plain JavaScript with no build step and no dependencies.

| File in `extension/` | What it does |
| --- | --- |
| `ui.js` | The shared look and the settings |
| `textfocus.js` | The menu, focus mode and the table panel |
| `tables.js` | Finding tables, and the interactive table |
| `card.js` | The "What is this?" card |
| `context.js` | Lookups, and telling people and meanings apart |
| `background.js` | The service worker, which makes the requests |
| `welcome.html` | The welcome and settings page |

- `npm test` runs the tests of the lookups and of reading numbers, dates and units.
- `npm run demo` serves a sample page that uses the extension's own scripts with saved answers.
- `tools/` draws the icons and takes the store pictures. It needs `npm install` and `npx playwright install chromium`.

## License

The code is under the [MIT License](LICENSE). The saved Wikipedia text is not part of it; see the credits.

## Credits

The saved answers in `demo/saved.js` and the card in the picture above hold text from [Wikipedia](https://www.wikipedia.org/) (CC BY-SA 4.0), from the articles on Eileen Collins, Mercury, Iceland and Inflation in English and Hebrew, some of it shortened. Facts are from [Wikidata](https://www.wikidata.org/) (CC0). Text Focus is not affiliated with the Wikimedia Foundation.
