# Contributing

BengkelMeister is a student project. Issues and small pull requests are welcome.

## Before you open a pull request

1. Use the Node version from [app/.nvmrc](../app/.nvmrc) and run all commands in `app/`. Install with `npm ci`.
2. Keep `npm test` and `npm run build` green. CI runs both.
3. Keep the pull request to one topic and describe what changes for the user.

## Conventions

- **Texts:** every visible string exists in English, Indonesian and German (`app/src/i18n/`). Tests fail on missing keys.
- **Safety:** lockout, step lock and warnings are never shortened or made optional.
- **Colors:** only tokens from `app/src/index.css`. Every new pair needs a contrast test (WCAG AA, light and dark).
- **Content:** no real machine brands, no photos of people, no credentials.
- **Language:** code comments are in German, documentation in this repository is in English.

Report security issues as described in [SECURITY.md](SECURITY.md).
