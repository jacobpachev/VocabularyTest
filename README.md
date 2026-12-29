# Russian Word Quiz

A browser quiz and full test using the first 1,000 Russian words and English glosses from [Lenguia](https://www.lenguia.com/tools/most-common-words/russian). Choose any round size from 1 to 1,000, or take the full list. The list is bundled in `words.json`; quiz play does not fetch from Lenguia.

Each matching word also includes `dictionaryTranslations`, imported from the English translation fields in the [Badestrand/russian-dictionary](https://github.com/Badestrand/russian-dictionary) CSV snapshots. The repository describes these as older backups of OpenRussian dictionary data and licenses the dataset under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). The imported subset was matched to quiz words by Russian lemma and merged into `words.json`; see [DATA_SOURCES.md](DATA_SOURCES.md) for attribution and modifications.

## Run locally

Requires Node.js 18 or later. Start the web app with:

```sh
npm start
```

Open <http://localhost:3000>. No packages need to be installed.

The current test, draft answer, and start time are saved in browser `localStorage`. The timer runs from the start of a round through its completion and includes time while the page is closed. On return in the same browser, choose **Resume test** to continue, or start a new test. Browser storage is local to that browser and device.

## Optional synonym checking

Exact translations and typos within two edits for answers longer than five characters are checked in the browser. An unmatched answer is marked incorrect locally; the player can optionally ask the server endpoint to check whether it is a synonym using the OpenAI Responses API. Set `OPENAI_API_KEY` before starting the server to enable this check. `OPENAI_MODEL` can override the default model (`gpt-6-luna`). Without a key, the quiz still runs, but an optional synonym check is unavailable.

Example:

```sh
OPENAI_API_KEY=your_key npm start
```
