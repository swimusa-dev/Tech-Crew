# Swim USA Tech Crew

Swim USA Tech Crew is the app for Swim USA IT support tickets. Swim USA is a designer, manufacturer,
wholesaler, and online retailer of women's fashion swimwear and apparel. It is not related to USA Swimming.

Read `docs/technical-requirements.md` and `docs/business-requirements.md` before any work.
If the two disagree, the business requirements win. Phase status and results are in `docs/phase-0.md`.

## Working rules

1. Keep the Markdown copies of both requirements documents in `docs`, and keep this file current.
2. Work on one phase at a time, in small pull requests that name the requirement IDs they cover.
   Do not start the next phase until Dave Christy confirms the current phase's results.
3. Write the tests for a rule before the rule. Turn every acceptance check that can be automated into a test.
4. Run type checks, unit tests, and browser tests on every pull request. A failing test is never skipped to pass.
5. Never connect to production mailboxes, ClickUp, NinjaOne ticketing, or live flows from local or test.
6. Ask before adding a paid service, a new outside connection, or a feature not listed in the requirements.
7. Name the app Swim USA Tech Crew on every screen, email, and Teams message. IT Service Desk is only the
   name of a request area. Use `swim-usa-tech-crew` where a system name needs lowercase and hyphens.
   Call the company Swim USA. Do not use em dashes in any screen, email, or document.
8. Secrets go straight into the app's Databricks secret scope. Never put one in code, a bundle, a ticket,
   a chat, or a document. Never log email text, file contents, or secrets.
9. The main color is Swim USA teal, #3B859C. Text contrast meets WCAG 2.2 AA, and every action works by keyboard.

## Layout

- `core/`: ticket rules as plain TypeScript. No AppKit, database, or network code. Tested alone.
- `server/`: API, background worker, and integrations. `server/server.ts` is the only file that imports AppKit.
  `server/local.ts` runs the same API on plain Express and local Postgres.
- `client/`: React screens.
- `migrations/`: plain SQL, applied in file name order at startup.
- `relay/`: the Azure Function that passes Teams messages to the app.
- `tests/`: unit, database, API, and browser tests.
- `databricks.yml`: the bundle. AppKit is locked to an exact version in `package.json`.

## Commands

- `npm run typecheck`, `npm test`, `npm run test:browser`, `npm run build`
- `npm run dev:local` runs the app on local Postgres. Tests need Postgres at `TEST_DATABASE_URL`
  (default `postgres://techcrew:techcrew@localhost:5432/techcrew_test`).
- `npm run phase0:jobs` runs the two-copy, 100-job proof.

## Times

Store times in UTC. Show them in Eastern time.
