# Contributing

Thanks for helping improve Calm Feed. Bug reports, feature requests, and pull requests are welcome.

## Development setup

1. Install Node.js 18 or newer and clone the repository.
2. Run `npm ci` to install the locked development dependencies.
3. Run `npm run setup` to download the local MiniLM model and ONNX browser runtime. This step requires an internet connection; the downloaded artifacts are ignored by Git.
4. Load the `extension/` directory as an unpacked extension in Chrome (`chrome://extensions` with Developer mode enabled).

Run the test suite with `npm test`. Tests that require the downloaded model are skipped until setup has completed. Use `npm run package` to create a ZIP of `extension/` for local distribution after setup.

## Adding a supported site

- Add the site's host patterns to both `host_permissions` and `content_scripts.matches` in `extension/manifest.json`.
- Add its display name to `siteLabels` in `extension/src/settings.js` and selectors/text extraction rules to `extension/src/sites.js`.
- Add or update tests for host detection and text extraction, then run `npm test`.
- Keep permissions limited to the supported domains and avoid collecting or transmitting page content.

## Adding a built-in category

- Add the category ID and label to `builtinCategories` and its default setting in `extension/src/settings.js`.
- Add representative keyword phrases in `extension/src/classifier.js` and example sentences in `extension/src/ml-core.js`.
- Add tests that cover expected matches and neutral/non-matches. The settings UI derives its built-in category controls from the settings module.

Custom categories can already be created in the settings UI, so a new built-in category is only needed when it should ship as a default feature.

## Pull requests

- Keep changes focused and explain the user-visible behavior and motivation.
- Add or update tests for behavior changes and run `npm test`.
- Update documentation when setup, privacy, permissions, or user-facing behavior changes.
- Do not commit generated `extension/models/`, `extension/vendor/`, local settings, logs, or packaged ZIP files.
- Do not include real user posts, credentials, or personal data in tests, screenshots, or issue reports.