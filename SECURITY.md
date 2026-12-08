# Security policy

## Reporting a vulnerability

Please report security vulnerabilities privately through [GitHub's security advisory reporting](https://github.com/MuriloBelar/calm-feed/security/advisories/new). Do not open a public issue for an unpatched vulnerability. Include the affected version, a clear description, and reproduction steps that do not expose another person's data.

The project is maintained on a best-effort basis; there is no guaranteed response or remediation time. Please allow the maintainer a reasonable opportunity to investigate and release a fix before public disclosure.

## Privacy and data handling

Calm Feed processes supported-site text locally in the browser. Settings are stored using Chrome's local extension storage, and optional history is stored in the browser profile's IndexedDB. The extension does not send page text or settings to a Calm Feed-operated backend. The model and runtime are downloaded separately during setup; see [PRIVACY.md](PRIVACY.md) and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).