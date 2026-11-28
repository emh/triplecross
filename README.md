# Triple Cross

Three daily word-square puzzles share one calendar. Small uses three-letter words, medium uses four, and large uses five. Each board has nine squares. Every row and column must be a bank word, crossings must agree, and words must be unique both within a square and within the same row or column position across squares.

## Run locally

Use Node.js 22.13 or newer.

```sh
npm ci
npm start
```

Open the localhost address printed by Wrangler. On the first run, confirm the local database migration if prompted. Startup seeds local D1 with 750 boards per size. The library includes the original samples with their existing IDs, so the import preserves saved games and daily assignments. Development and tests work without Cloudflare credentials.

`npm test` exercises the daily calendar, real Worker/D1 requests, concurrent starts and hints, completed games, analytics, and the full library verifier. `npm run stats` prints local visits and game results by UTC day.

## Structure

- `public/` is the entire GitHub Pages site. The homepage, rules, and play links are plain HTML. The game uses CSS and native JavaScript modules. Upload these files directly.
- `server/worker.mjs` handles visits, starts, moves, hints, and time checkpoints. It shares placement rules with the browser in `public/model.mjs`. Wrangler serves the frontend on the same origin during local development.
- `server/migrations/` defines the D1 puzzle library, daily assignments, visitors, visits, and games. The browser receives the selected board’s clues and bank. The Worker keeps the solution, issues hints, and validates completion.
- `server/puzzles/` holds the three verified daily puzzle packs.
- `prototype/` contains the original game, puzzle generator, sample packs, and verifier.

## Daily selection and progress

Each pack contains 750 distinct word banks. Each puzzle stores the bank, eight starting clues, and the nine solved squares. One square starts empty. The other eight each have one fixed word. With all clues in place, the rules admit exactly one solution. Removing any one clue allows at least two.

Run `npm run puzzles:verify` to recheck the committed library. The verifier enumerates every legal square from each bank and searches the possible nine-square boards independently of the generator. To recreate all three packs from the original samples and bundled vocabularies, run `npm run puzzles:generate`. The generator uses a fixed seed.

The Worker uses its UTC date. Each size has an independently seeded shuffle of the library, ordered by stable puzzle ID. The number of days since `CALENDAR_START` picks an entry from that shuffle. With an unchanged library, every puzzle of a size appears once per cycle. The first request pins the assignment for that date and size in D1, so importing more puzzles preserves boards already assigned.

An open board stays on its original date through midnight. Opening a size from the landing page starts the current edition. An anonymous browser credential in local storage restores that browser’s progress. D1 stores the credential’s digest. Clearing site data starts a new identity. Reopening a completed round shows its original result.

Each page load produces one visit. A successful start creates at most one game per browser, UTC puzzle date, and size. The game stores its start and completion timestamps, successful word placements (moves), hints, and active time. As in the prototype, removing a word does not cost a move. Time pauses while the page is hidden or help is open. The browser reports it on actions, periodically, and when leaving the page. Closing the browser abruptly can lose time since the last checkpoint. Distinct visitors count browser identities.

## Launch

1. Run `npm run puzzles:verify` and `node scripts/seed.mjs` to prepare the checked-in library for import in `.local/puzzles.sql`.
2. In the project-root `.env`, set `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` as shown in `.env.example`. Scope the token to the target account with **Workers Scripts · Edit** and **D1 · Edit** for a workers.dev deployment. The Pages artifact contains only `public/`.
3. Create the D1 database with `npx wrangler d1 create triple-cross`. Put its ID in `wrangler.jsonc`, set `CALENDAR_START` to the launch date, and set `FRONTEND_ORIGIN` to the exact Pages origin (scheme and hostname). Run the following from the repository root after preparing the launch pack.

   ```sh
   npx wrangler d1 migrations apply DB --remote
   npx wrangler d1 execute DB --remote --file .local/puzzles.sql
   npx wrangler deploy
   ```

4. Set `workerOrigin` in `public/api.mjs` to the deployed Worker’s HTTPS origin. The homepage’s relative canonical and links work at either a custom domain root or a GitHub project subpath.
5. Select GitHub Actions as the repository’s Pages source. Run the manual **Publish frontend** workflow to upload `public/` directly. The frontend has no framework, package install, or build step.

The reporting queries are in `server/stats.sql`. Use the same file with `wrangler d1 execute DB --remote` for production. A future owner dashboard can read this database through a separate D1 binding, as it does for Shooting Blanks.
