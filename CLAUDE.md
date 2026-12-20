# Instructions for AI coding assistants

This is the public edition of BengkelMeister. Everything committed here is visible to anyone.

## Never add

- `docs/` or other internal project documents
- Photos of people, test sheets or personal data of test participants
- The internal learning platform (`lernen/`)
- Keys, passwords, tokens, `.env` files (except `.env.example`), deployment configuration or links to hosted instances

## Working rules

- Node version from `.nvmrc`. `npm test` and `npm run build` stay green.
- Every visible text exists in `en`, `id` and `de` under `src/i18n/`.
- Colors only as tokens in `src/index.css`, with contrast tests for light and dark.
- Safety rules are never weakened: lockout photo, step lock, zero-voltage check, warnings.
- No real machine brands. Third-party assets need an entry in `CREDITS.md` and in `src/data/credits.ts`.
- 3D models stay below 8 MB per machine and use no Draco or Meshopt compression, because the content security policy blocks their decoders.
- Do not push, tag or publish without an explicit request.
