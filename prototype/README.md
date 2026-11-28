# Triple Cross

## Run locally

From the extracted project folder, run:

```sh
python3 -m http.server 8000 --bind 127.0.0.1 --directory dist
```

Open http://localhost:8000. The game uses native ES modules and saves progress in browser local storage. No build step or package installation is required.

## Develop

Edit `dist/app.mjs` for interactions, `dist/model.mjs` for placement rules and filtering, and `dist/index.html` and `dist/style.css` for layout and styling. Serve the contents of `dist/` on any static web host.

## Puzzle tools

Run `node tools/verify.mjs` from the project folder to check the included puzzles and their unique solutions.

To regenerate a puzzle pack, run `node tools/generate.mjs 3` (or use 4 or 5). This overwrites the corresponding puzzle JSON in `dist/`. The generator uses a fixed random seed, the bundled word lists, and seed squares for the larger sizes. Run the verifier after changing the vocabulary, generator, or game rules.
