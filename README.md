# Flow

A simple, intuitive way of learning languages from sets of real sentences. Installable web app (PWA), phone first.

- Working rules: `CLAUDE.md`
- Every feature and how it is proven: `docs/check-and-proof-plan.md`
- Latest proofs (screenshots, videos): `proofs/`

## Stack

TypeScript, Vite, React, vite-plugin-pwa. Vitest for logic, Playwright (phone size) for browser checks and video proofs.

## Commands

- `npm install` then `npm run dev`: run locally
- `npm test`: run every test and print one PASS/FAIL line per check, then "X of Y passed"
- `npm run build`: build the installable app into `dist/`

Every push runs all tests on GitHub ("Checks"). Pushes to `main` that pass are published to GitHub Pages.
