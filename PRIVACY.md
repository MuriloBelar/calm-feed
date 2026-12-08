# Privacy

Calm Feed is designed to filter supported feeds locally in your browser without sending page content to a Calm Feed server.

## Data the extension processes

- On supported sites, the extension reads visible post, comment, or video text to apply keyword rules and, when enabled, on-device MiniLM classification.
- Your settings are stored with Chrome's local extension storage.
- If history is enabled, details for filtered items are stored in the browser profile's IndexedDB. History is local to that browser profile, can be disabled in Settings, and is capped at 20,000 unique posts.
- The extension uses the supported-site permissions listed in `extension/manifest.json` to read and filter content on those sites.

Calm Feed does not operate a server for filtering and does not transmit page text or settings to the maintainer. Your use of the supported social sites remains subject to their own privacy policies and network behavior.

## Setup downloads

The explicit `npm ci` and `npm run setup` development steps require internet access. `npm ci` downloads packages from npm; `npm run setup` copies the Transformers.js runtime from the installed dependencies and downloads the pinned MiniLM model files from Hugging Face. These artifacts are stored under `extension/vendor/` and `extension/models/` and are not committed. At runtime, the extension loads those local files and does not fetch the model from a hosted inference service.

## Controlling or removing local data

Turn off **History** in Settings to stop recording future filtered items. Use the Insights/history controls to manage saved entries, or remove the extension through Chrome to remove its local storage. Browser-level deletion of extension data is also available through Chrome's extension settings.