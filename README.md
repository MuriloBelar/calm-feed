# Calm Feed

[![CI](https://github.com/MuriloBelar/calm-feed/actions/workflows/ci.yml/badge.svg)](https://github.com/MuriloBelar/calm-feed/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

A Chrome extension that hides (or blurs) posts, comments and videos on **X/Twitter, LinkedIn, Reddit and YouTube** that contain:

- content about AI (tools, companies, news, research, opinions)
- hate speech
- AI doomerism
- AI slop
- ragebait
- general negativity
- any topic you add yourself (crypto, politics, spoilers…)

Everything runs on your computer. Post text is never sent to a hosted service.

## Install

```bash
git clone https://github.com/MuriloBelar/calm-feed.git
cd calm-feed
npm ci
npm run setup     # downloads the multilingual on-device MiniLM model (~118 MB) and ONNX runtime into extension/
```

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and select the `extension/` folder.
3. Open X, LinkedIn, Reddit or YouTube. Filtered items disappear and the toolbar badge shows how many.

Use **Settings → Detection → Test detection** to confirm the on-device model is available. Post text is processed on your computer and is never sent to a server.

## How detection works

Each post goes through up to two layers:

1. **Keyword rules** (`src/classifier.js`): weighted phrase lists, your topic keywords, and extra keywords you add to the built-in categories. Instant.
2. **On-device multilingual MiniLM** (`src/ml-core.js`, `src/ml-engine.js`): posts the keywords didn't catch are compared with English and Portuguese example sentences using a multilingual sentence-embedding model. It is example matching, not a fine-tuned classifier, so expect some misses and false positives.

**Never filter** words override both layers. **Sensitivity** (1 = strict, 5 = broad) applies to both layers.

## Using it

- **Popup**: turn filtering on or off, toggle categories, choose **Hide** or **Blur (click to reveal)**, set sensitivity, or reveal everything on the current page.
- **Settings** (saved automatically):
  - **Filtering**: mode, sensitivity, categories and sites.
  - **Your topics** (up to 20): add a word or phrase; keyword matches are instant, and the multilingual model can catch related wording, including Portuguese.
  - **Never filter**: words that always keep a post visible.
  - **Extra keywords** for the built-in categories.
  - **Detection**: enable or disable on-device MiniLM semantic filtering, and check its status.
  - **History**: turn saving of filtered posts on or off.
  - **Share preferences**: export or import a profile, or reset to defaults.
- **Insights**: charts by category, site, detection layer and day, recurring terms, a searchable list of recent filtered posts, and JSONL/CSV export.

History lives in this browser profile's IndexedDB and is capped at 20,000 unique posts. Seeing the same post again updates its count rather than adding a duplicate.

### Profiles

**Export profile** downloads `calm-feed-profile.json`, which others can load with **Import profile**.

```json
{
  "calmFeedProfile": 1,
  "settings": {
    "categories": { "ai": true, "negativity": false, "crypto": true },
    "customCategories": [
      { "id": "crypto", "label": "Crypto", "description": "Posts promoting cryptocurrencies or NFTs",
        "keywords": ["bitcoin", "nft"], "examples": ["Buy this coin before it moons!"] }
    ],
    "categoryKeywords": { "ai": ["Claude Code"] },
    "allowKeywords": ["family"],
    "sites": { "x": true, "linkedin": true, "reddit": true, "youtube": false },
    "mode": "blur",
    "sensitivity": 3
  }
}
```

### Analysing exported history

```sql
-- DuckDB
SELECT site, categories, layer, count(*) AS posts
FROM read_json_auto('calm-feed-history-2026-01-01.jsonl')
GROUP BY ALL ORDER BY posts DESC;
```

```python
import pandas as pd
posts = pd.read_json('calm-feed-history-2026-01-01.jsonl', lines=True)
print(posts.groupby(['site', 'layer']).size().sort_values(ascending=False))
```

## Troubleshooting

- **MiniLM is unavailable**: run `npm run setup` to download the local multilingual model and ONNX runtime, then reload the extension.
- **The first semantic check is slow**: MiniLM loads when first used; subsequent checks reuse the loaded model.
- **A site stopped being filtered**: sites change their markup often. Update the selectors in `extension/src/sites.js`.

## Project layout

```
extension/
  manifest.json
  src/settings.js       settings schema, defaults, migration, profiles
  src/classifier.js     keyword rules
  src/ml-core.js        MiniLM example-based scoring
  src/ml-engine.js      Transformers.js / ONNX inference (runs in offscreen/)
  src/sites.js          per-site selectors and text extraction
  src/content.js        scans feeds, hides/blurs posts
  src/background.js     MiniLM inference, cache, history
  src/history-*.js      IndexedDB history, analytics, export
  popup/ options/ insights/ offscreen/
scripts/                model setup and icon generator
tests/                  node --test
```

```bash
npm test          # unit tests (the MiniLM model test runs once `npm run setup` has completed)
npm run icons     # regenerate extension/icons
npm run package   # create calm-feed.zip after `npm run setup`
```

## Contributing

Bug reports, feature requests and pull requests are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) for local setup, tests, and guidance for adding a supported site or built-in category. Please do not include private posts, account details, or other sensitive information in public reports.

## Privacy

Filtering runs in your browser. Settings use Chrome's local extension storage, and optional history stays in the browser profile's IndexedDB. Calm Feed does not send post text or settings to a Calm Feed server; see [PRIVACY.md](PRIVACY.md) for details, including the one-time downloads performed during setup.

## License

Calm Feed is released under the [MIT License](LICENSE). Third-party software and model notices are documented in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
