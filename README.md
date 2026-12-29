# Vocabulary Test

A browser quiz for practicing Russian or Spanish vocabulary. Choose a language, then set any round size from 1 to 1,000 words. Russian uses the first 1,000 ranked words and English glosses from [Lenguia](https://www.lenguia.com/tools/most-common-words/russian). Spanish uses 1,000 English-to-Spanish entries from the supplied `english_to_spanish.pdf`. Words appear in random order. Quiz data is bundled locally in `russian-words.json` and `spanish-words.json`; play does not fetch word lists online.

Enter an English translation for each prompt. Matching ignores letter case, punctuation, and accent marks, and accepts listed gloss alternatives and small typos. After a locally unmatched answer, you can optionally ask the server to check whether it is a synonym. Synonym checking allows up to 50 requests per quiz, or one per word for rounds shorter than 50 words. It locks for the rest of that quiz after rejected suggestions on 10 consecutive questions. These limits are saved when you resume a quiz. Checking requires an `OPENAI_API_KEY`; the check uses the selected language as context. The quiz works without a key, but synonym checking is unavailable.

## Run locally

Requires Node.js 18 or later. Start the web app with:

```sh
npm start
```

Open <http://localhost:3000>. No packages need to be installed.

The current language, test, draft answer, and start time are saved in browser `localStorage`. The timer runs from the start of a round through its completion and includes time while the page is closed. On return in the same browser, choose **Resume test** to continue, or start a new test. Browser storage is local to that browser and device.

## Optional synonym checking

Set `OPENAI_API_KEY` before starting the server to enable synonym checking. `OPENAI_MODEL` can override the default model (`gpt-6-luna`).

```sh
OPENAI_API_KEY=your_key npm start
```

## Data sources

See [DATA_SOURCES.md](DATA_SOURCES.md) for source links, attribution, and notes on the Russian dictionary translations.
