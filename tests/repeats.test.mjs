import assert from 'node:assert/strict';
import { test } from 'node:test';
import { puzzleData, emptyGame, matchingWords, attempt, inspectBoard } from '../public/model.mjs';

const bank = ['CAT', 'CAP', 'AGE', 'TOG', 'AGO', 'PEG'];

test('CAT can repeat in another square only off its full row or column', () => {
  for (const role of [0, 3]) {
    const p = puzzleData({ size: 3, bank, clues: [[0, role, 'CAT']] });
    for (let box = 1; box < 9; box++) {
      const game = emptyGame(p), slot = box * p.stride + role;
      const legal = role === 0 ? box >= 3 : box % 3 !== 0;
      assert.equal(matchingWords(p, game, slot).includes('CAT'), legal);
      assert.equal(attempt(p, game, 'CAT', slot) === '', legal);
      game.mine[slot] = 'CAT';
      assert.equal(inspectBoard(p, game).conflicts.has(slot), !legal);
    }
    const game = emptyGame(p);
    assert(attempt(p, game, 'CAT', role + 1)); // Same square, parallel line.
    assert(attempt(p, game, 'CAT', p.opposite(role))); // Same square, other direction.
    assert.equal(attempt(p, game, 'CAT', p.stride + p.opposite(role)), '');
    const legacy = puzzleData({ size: 3, bank, clues: [[0, role, 'CAT']], rulesVersion: 1 });
    assert(attempt(legacy, emptyGame(legacy), 'CAT', 4 * p.stride + role));
  }
});

test('crossings that spell CAT obey the same full-column rule as a direct placement', () => {
  const p = puzzleData({ size: 3, bank, clues: [[0, 3, 'CAT']] });
  for (const [box, legal] of [[3, false], [4, true]]) {
    const game = emptyGame(p), top = box * p.stride;
    assert.equal(attempt(p, game, 'CAP', top), '');
    assert.equal(attempt(p, game, 'AGE', top + 1), '');
    assert.equal(matchingWords(p, game, top + 2).includes('TOG'), legal);
    assert.equal(attempt(p, game, 'TOG', top + 2) === '', legal);
    game.mine[top + 2] = 'TOG';
    assert.equal(inspectBoard(p, game).conflicts.has(top + 3), !legal);
  }
});
