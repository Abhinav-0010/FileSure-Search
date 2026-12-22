# FileSure Search

[Open the live demo](https://abhinav-0010.github.io/FileSure-Search/) or open `FileSure-Search-v5.1.html` locally in a modern browser. The standalone page works offline.

Search 600 fictional companies by registered name, former name, company number (CIN) or state. Try `uttr pardesh` for spelling correction or `Manthan Logistics` to compare similar companies. Narrow results by state, status, incorporation year and paid-up capital.

Bookmarks use browser storage when available. Storage for local files varies by browser. CSV export includes all pages of the current results. The logo and architectural drawing are design concepts for this demo. No production service is connected.

## Build and test

Edit `test.html` for the interface, `engine.js` for search logic or `companies.csv` for the records. With Python 3 and a current version of Node.js installed, run the following commands from the project folder.

```sh
python build.py
node tests.js
node smoke.js
```

The build regenerates `data.json` and `FileSure-Search-v5.1.html`. The tests cover search behavior and simulated UI interactions. Visual checks on real devices are still pending.

## Publish

Push changes to `main` to run the [Pages workflow](.github/workflows/pages.yml). It rebuilds the page, runs both test suites and publishes the standalone HTML as `index.html` on GitHub Pages.
