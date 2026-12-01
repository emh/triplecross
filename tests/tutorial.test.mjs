import test from 'node:test';
import assert from 'node:assert/strict';
import { enumerate, solve } from '../prototype/tools/solver.mjs';
import { applyMove, completed, emptyGame, matchingWords, moveHistoryStatus, preferredAxis, puzzleData } from '../public/model.mjs';
import { tutorialBoard } from '../public/tutorial.mjs';

test('undo and redo restore replacements and removals up to the last fixed hint', () => {
  const puzzle = puzzleData(tutorialBoard), game = emptyGame(puzzle);
  const move = (action, slot, word) => applyMove(puzzle, game, { action, slot, word });
  assert.deepEqual(moveHistoryStatus(game), { canUndo: false, canRedo: false });
  assert.ok(!move('place', 6, 'RID'));
  assert.ok(!move('place', 6, 'RIB'));
  assert.ok(!move('remove', 6));
  assert.ok(!move('undo'));
  assert.equal(game.mine[6], 'RIB');
  assert.ok(!move('undo'));
  assert.equal(game.mine[6], 'RID');
  assert.ok(!move('place', 6, 'RID')); // No change, so redo still works.
  assert.ok(move('place', 6, 'XYZ'));
  assert.ok(!move('redo'));
  assert.equal(game.mine[6], 'RIB');
  assert.ok(!move('redo'));
  assert.equal(game.mine[6], null);
  assert.equal(game.moves, 2);
  assert.ok(!move('undo'));
  assert.ok(!move('place', 3, 'BOP'));
  assert.ok(move('redo'));
  assert.ok(!move('hint', 6));
  assert.ok(move('undo'));
  assert.deepEqual(game.hints, [6]);
});

test('the Tiny tutorial teaches legal moves and leaves a uniquely solvable board', () => {
  const puzzle = puzzleData(tutorialBoard);
  const game = emptyGame(puzzle);
  const solutions = solve(enumerate(puzzle.bank), tutorialBoard.clues, puzzle.gridSide);
  assert.deepEqual(solutions.map(board => board.flat()), [puzzle.answer]);

  assert.equal(preferredAxis(puzzle, game, 0, 0, 0), 0);
  assert.deepEqual(matchingWords(puzzle, game, 3), ['BOP']);
  function move(action, slot, word) {
    assert.ok(!applyMove(puzzle, game, { action, slot, word }));
  }
  move('place', 3, 'BOP');
  assert.equal(preferredAxis(puzzle, game, 1, 1, 1), 0);
  assert.deepEqual(matchingWords(puzzle, game, 6), ['RIB', 'RID']);
  move('place', 6, 'RID');
  move('place', 6, 'RIB');
  move('remove', 6);
  move('hint', 6);
  move('hint', null);
  assert.equal(game.hints.length, 2);
  assert.equal(game.moves, 3);
  assert.equal(completed(puzzle, game), false);

  for (const box of puzzle.boxes) {
    for (let row = 0; row < puzzle.size; row++) {
      const slot = box * puzzle.stride + row;
      if (!puzzle.given[slot] && !game.hints.includes(slot)) move('place', slot, puzzle.answer[slot]);
    }
  }
  assert.ok(completed(puzzle, game));
});
