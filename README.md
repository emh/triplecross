# Triple Cross

Three daily word-square puzzles share one calendar. Small uses three-letter words, medium uses four, and large uses five. Each board has nine squares. Every row and column must be a bank word, crossings must agree, and words must be unique both within a square and along each full horizontal row or vertical column of three squares.

## Run locally

Use Node.js 22.13 or newer.

```sh
npm ci
npm start
```

Open the localhost address printed by Wrangler. On the first run, confirm the local database migration if prompted. Startup seeds local D1 with 750 boards per size. Each previously assigned edition keeps its original board and rules, including saved games. New assignments draw only from the full-row/full-column library. Development and tests work without Cloudflare credentials.

`npm test` exercises the daily calendar, real Worker/D1 requests, concurrent starts and hints, completed games, analytics, and the full library verifier. `npm run stats` prints local visits and game results by UTC day.

## Structure

- `public/` is the entire GitHub Pages site. The homepage, rules, and play links are plain HTML. The game uses CSS and native JavaScript modules. Upload these files directly.
- `server/worker.mjs` handles visits, starts, moves, hints, and time checkpoints. It shares placement rules with the browser in `public/model.mjs`. Wrangler serves the frontend on the same origin during local development.
- `server/migrations/` defines the D1 puzzle library, daily assignments, visitors, visits, and games. The browser receives the selected board’s clues and bank. The Worker keeps the solution, issues hints, and validates completion.
- `server/puzzles/` holds the three verified daily puzzle packs.
- `prototype/` contains the standalone prototype, puzzle generator, sample packs, and verifier.

## Daily selection and progress

Each pack contains 750 distinct word banks. Each puzzle stores its rules version, bank, starting clues, and nine solved squares. Every square starts with at least one fixed word. The clue count varies by board. With all clues in place, the rules admit exactly one solution. Removing any one clue allows at least two.

Run `npm run puzzles:verify` to recheck the committed library. The verifier enumerates every legal square from each bank and searches the possible nine-square boards independently of the generator. To recreate all three packs from the checked-in samples and bundled vocabularies, run `npm run puzzles:generate`. The generator uses a fixed seed.

The Worker uses its UTC date. Each size has an independently seeded shuffle of the library, ordered by stable puzzle ID. The number of days since `CALENDAR_START` picks an entry from that shuffle. With an unchanged library, every puzzle of a size appears once per cycle. The first request pins the assignment for that date and size in D1, so importing more puzzles preserves boards already assigned.

An open board stays on its original date through midnight. Opening a size from the landing page starts the current edition. An anonymous browser credential in local storage restores that browser’s progress. D1 stores the credential’s digest. Clearing site data starts a new identity. Reopening a completed round shows its original result.

Each page load produces one visit. A successful start creates at most one game per browser, UTC puzzle date, and size. The game stores its start and completion timestamps, successful word placements (moves), hints, and active time. As in the prototype, removing a word does not cost a move. Time pauses while the page is hidden or help is open. The browser reports it on actions, periodically, and when leaving the page. Closing the browser abruptly can lose time since the last checkpoint. Distinct visitors count browser identities.

## Launch

Every push to `main` starts **Deploy Triple Cross**. The workflow runs the tests, creates or reuses the `triple-cross` D1 database, applies migrations, imports the verified library, and deploys the Worker. After a cross-origin API check, it publishes `public/` directly to GitHub Pages. Verify both jobs succeed and check the live change before considering a push complete.

Set the repository Actions variable `CLOUDFLARE_ACCOUNT_ID` and secret `CLOUDFLARE_API_TOKEN`. Scope the token to the account serving `emh.workers.dev` with **Workers Scripts · Edit** and **D1 · Edit**. Set the repository’s Pages source to GitHub Actions. To redeploy the current commit manually, run `gh workflow run pages.yml --ref main`.

The public frontend lives at `https://emh.io/triplecross/` and the API at `https://triple-cross.emh.workers.dev`. Local development continues to use the same-origin API and local D1 database.

The reporting queries are in `server/stats.sql`. Use the same file with `wrangler d1 execute DB --remote` for production. A future owner dashboard can read this database through a separate D1 binding, as it does for Shooting Blanks.
