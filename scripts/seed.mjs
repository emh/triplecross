import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// Content IDs keep existing assignments intact when a new pack is appended.
const statements = [];
const directory = process.argv[2] || fileURLToPath(new URL('../server/puzzles/', import.meta.url));
for (const file of ['puzzles-tiny.json', 'puzzles.json', 'puzzles-4.json', 'puzzles-5.json']) {
  const path = resolve(directory, file);
  // Older sample directories contain only the three original packs.
  if (process.argv[2] && file === 'puzzles-tiny.json' && !existsSync(path)) continue;
  const boards = JSON.parse(readFileSync(path));
  for (const board of boards) {
    const size = board.rows[0].length;
    const json = JSON.stringify(board);
    const id = createHash('sha256').update(json).digest('hex');
    statements.push(`INSERT INTO puzzles (id,size,board) VALUES ('${id}',${size},'${json.replaceAll("'", "''")}') ON CONFLICT(id) DO NOTHING;`);
  }
}
const output = new URL('../.local/', import.meta.url);
mkdirSync(output, { recursive: true });
// The library is append-only. Publish all new ranks in one statement after the import.
const refreshCatalog = readFileSync(new URL('../server/refresh-catalog.sql', import.meta.url), 'utf8');
writeFileSync(new URL('puzzles.sql', output), [...statements, refreshCatalog].join('\n') + '\n');
console.log(`Prepared ${statements.length} puzzles.`);
