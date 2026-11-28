import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// Content IDs keep existing assignments intact when a new pack is appended.
const statements = [];
const directory = process.argv[2] || fileURLToPath(new URL('../server/puzzles/', import.meta.url));
for (const size of [3, 4, 5]) {
  const file = size === 3 ? 'puzzles.json' : `puzzles-${size}.json`;
  const boards = JSON.parse(readFileSync(resolve(directory, file)));
  for (const board of boards) {
    const json = JSON.stringify(board);
    const id = createHash('sha256').update(json).digest('hex');
    statements.push(`INSERT INTO puzzles (id,size,board) VALUES ('${id}',${size},'${json.replaceAll("'", "''")}') ON CONFLICT(id) DO NOTHING;`);
  }
}
const output = new URL('../.local/', import.meta.url);
mkdirSync(output, { recursive: true });
writeFileSync(new URL('puzzles.sql', output), statements.join('\n') + '\n');
console.log(`Prepared ${statements.length} puzzles.`);
