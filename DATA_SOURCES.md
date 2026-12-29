# Data sources and attribution

## Spanish word list

The 1,000 English-to-Spanish entries in `spanish-words.json` were extracted from the `english_to_spanish.pdf` file supplied in this project directory. The PDF labels the columns English and Spanish and numbers the entries from 1 to 1,000. No author or license information appears in the PDF metadata.

## Russian word list

The quiz's 1,000 ranked Russian words and original English glosses are based on [Lenguia's 1,000 Most Common Russian Words](https://www.lenguia.com/tools/most-common-words/russian).

## OpenRussian dictionary translations

The `dictionaryTranslations` fields in `russian-words.json` are a selected subset of the `translations_en` fields from the nouns, verbs, adjectives, and others CSV snapshots in [Badestrand/russian-dictionary](https://github.com/Badestrand/russian-dictionary), which publishes data for [OpenRussian.org](https://en.openrussian.org/). The repo says its data may contain errors and that its checked-in CSVs are older backups.

The CSV rows were matched to the quiz's 1,000 entries by the Russian lemma, ignoring stress marks. Matching English translation fields were added to the corresponding quiz records. The source CSV files themselves are not bundled.

The OpenRussian-derived translation data is licensed under [Creative Commons Attribution-ShareAlike 4.0 International](https://creativecommons.org/licenses/by-sa/4.0/). Attribution: Badestrand and OpenRussian contributors, *Russian Dictionary Data*, [Badestrand/russian-dictionary](https://github.com/Badestrand/russian-dictionary), CC BY-SA 4.0. The `dictionaryTranslations` subset is adapted by lemma matching and inclusion in the quiz data.
