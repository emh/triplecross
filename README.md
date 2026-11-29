# Triple Cross

Four daily word-square puzzles share one calendar. Tiny uses a 2×2 grid of three-letter word squares. Small, Medium, and Large use a 3×3 grid with three-, four-, and five-letter words respectively. Every row and column must be a bank word, crossings must agree, and words must be unique both within a square and along each full horizontal row or vertical column of the board.

## Run locally

Use Node.js 22.13 or newer.

```sh
npm ci
npm start
```

Open the localhost address printed by Wrangler. On the first run, confirm the local database migration if prompted. Startup seeds local D1 with 750 boards per size. Daily editions draw from the full-row/full-column library with a starting word in every square. Development and tests work without Cloudflare credentials.

`npm test` exercises the daily calendar, real Worker/D1 requests, concurrent starts and hints, completed games, analytics, and the full library verifier. `npm run stats` prints local visits and game results by UTC day.

## Structure

- `public/` is the entire GitHub Pages site. The homepage, rules, and play links are plain HTML. The game uses CSS and native JavaScript modules. Upload these files directly.
- `server/worker.mjs` handles visits, starts, moves, hints, and time checkpoints. It shares placement rules with the browser in `public/model.mjs`. Wrangler serves the frontend on the same origin during local development.
- `server/migrations/` defines the D1 puzzle library, daily assignments, visitors, visits, and games. The browser receives the selected board’s clues and bank. The Worker keeps the solution, issues hints, and validates completion.
- `server/puzzles/` holds the four verified daily puzzle packs.
- `prototype/` contains the standalone prototype, puzzle generator, sample packs, and verifier.

## Daily selection and progress

Each pack contains 750 distinct word banks. Each puzzle stores its rules version, bank, starting clues, and its solved squares. Every square starts with at least one fixed word. The clue count varies by board. With all clues in place, the rules admit exactly one solution. Removing any one clue allows at least two.

Run `npm run puzzles:verify` to recheck the committed library. The verifier enumerates every legal square from each bank and searches the possible boards independently of the generator. To recreate all four packs from the checked-in samples and bundled vocabularies, run `npm run puzzles:generate`. The generator uses a fixed seed.

The Worker uses its UTC date. Each size has an independently seeded shuffle of the library, ordered by stable puzzle ID. The number of days since `CALENDAR_START` picks an entry from that shuffle. With an unchanged library, every puzzle of a size appears once per cycle. The first request pins the assignment for that date and size in D1, so importing more puzzles preserves boards already assigned.

An open board stays on its original date through midnight. Opening a size from the landing page starts the current edition. An anonymous browser credential in local storage restores that browser’s progress. D1 stores the credential’s digest. Clearing site data starts a new identity. Reopening a completed round shows its original result.

Practice opens a random Small puzzle from the homepage. The size tags switch between Tiny, Small, Medium, and Large. The recycle button draws another puzzle of the selected size, excluding the current board and today's daily board. Reloading the practice page resumes that round. Practice progress and results are stored separately from daily games.

The seed import numbers eligible puzzles in content-ID order within each size. Practice draws a random available position and fetches the board by index. Daily and archive assignments use the same catalog and the seeded daily shuffle.

Each page load produces one visit. A successful start creates at most one game per browser, UTC puzzle date, and size. The game stores its start and completion timestamps, successful word placements (moves), hints, and active time. As in the prototype, removing a word does not cost a move. Time pauses while the page is hidden or help is open. The browser reports it on actions, periodically, and when leaving the page. Closing the browser abruptly can lose time since the last checkpoint. Distinct visitors count browser identities.

## Launch

Every push to `main` starts **Deploy Triple Cross**. The workflow runs the tests, creates or reuses the `triple-cross` D1 database, applies migrations, imports the verified library, and deploys the Worker. After a cross-origin API check, it publishes `public/` directly to GitHub Pages. Verify both jobs succeed and check the live change before considering a push complete.

Set the repository Actions variable `CLOUDFLARE_ACCOUNT_ID` and secret `CLOUDFLARE_API_TOKEN`. Scope the token to the account serving `emh.workers.dev` with **Workers Scripts · Edit** and **D1 · Edit**. Set the repository’s Pages source to GitHub Actions. To redeploy the current commit manually, run `gh workflow run pages.yml --ref main`.

The public frontend lives at `https://emh.io/triplecross/` and the API at `https://triple-cross.emh.workers.dev`. Local development continues to use the same-origin API and local D1 database.

The reporting queries are in `server/stats.sql`. Use the same file with `wrangler d1 execute DB --remote` for production.

The private [analytics overview](https://analytics.emh.workers.dev/) and [Triple Cross report](https://analytics.emh.workers.dev/triplecross) read this game's D1 database through the shared analytics Worker in the Anagramish repository. Choose a UTC activity date to see visits, visitors, and daily and practice starts and completions by size and puzzle number. Edition dates identify archived daily puzzles. Average moves, hints, and active playing time use rounds completed on the selected day. Tutorial gameplay is local, so its page loads count toward traffic and its moves are outside the round statistics.

Both pages share cached daily totals. The puzzle and traffic breakdowns have their own daily cache. Opening a report refreshes today's requested figures at most once every five minutes. After midnight UTC, the next request for the previous day saves its final figures for reuse. Game activity and page views are recorded immediately.
