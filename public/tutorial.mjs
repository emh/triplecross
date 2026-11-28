// A standalone Tiny puzzle. The lesson needs a forced column followed by a row with two candidates.
export const tutorialBoard = {
  gridSide: 2, rulesVersion: 2,
  rows: [['BEE', 'OVA', 'PET'], ['RIB', 'ICE', 'DYE'], ['RUT', 'ASH', 'TEE'], ['MAD', 'AGE', 'TON']],
  clues: [[0, 1, 'OVA'], [0, 2, 'PET'], [1, 4, 'ICY'], [2, 0, 'RUT'], [2, 2, 'TEE'], [3, 3, 'MAT'], [3, 5, 'DEN']],
  bank: 'AGE AGO ASH BEE BOP DEN DYE EAT EVE ICE ICY MAD MAT OVA PET RAT RIB RID RUT TEE THE TON USE'.split(' ')
};

const lessons = [
  { slot: 3, action: 'place', word: 'BOP', text: 'Read down the column. The blue clues give you _ O P. Only BOP fits. Tap BOP in the word list to place it.' },
  { slot: 6, action: 'place', word: 'RID', text: 'The I in ICY gives you _ I _. Both RIB and RID fit so far. Try RID.' },
  { slot: 6, action: 'place', word: 'RIB', text: 'RID is on the board. The faded word is another choice. Tap RIB to replace RID and watch the last letter change.' },
  { slot: 6, action: 'remove', text: 'Clear that row with the trash button. Tapping the placed word RIB again also removes it.' },
  { slot: 6, action: 'hint', text: 'The row is empty again. Tap the wand to reveal its answer. A hint becomes a fixed blue clue.' },
  { slot: null, action: 'hint', text: 'With no line selected, the wand reveals a word somewhere else. Tap it to try a random hint.' }
];

export function createGuide(savedStep = 0) {
  const coach = document.getElementById('coach');
  const copy = document.getElementById('coachText');
  let step = savedStep;
  let target;

  function update(selection, slot, won) {
    const previousTarget = target;
    target?.classList.remove('lesson-target');
    target?.removeAttribute('aria-describedby');
    target = null;
    coach.hidden = won || step > lessons.length;
    if (coach.hidden) return;

    const lesson = lessons[step];
    let text, selector;
    if (!lesson) {
      text = 'Your turn! Finish all four squares. Look for lines with just one matching word. You can still change your words or use the wand.';
    } else if (lesson.slot === slot) {
      text = lesson.text;
      selector = lesson.word ? '[data-word="' + lesson.word + '"]' : lesson.action === 'remove' ? '#removeWord' : '#hint';
    } else if (lesson.slot === null) {
      selector = cellSelector(selection.box, selection.n);
      text = selection.swapped ? 'Tap the outlined cell once more to clear the selection.'
        : 'Try clearing the selection. Tap the outlined cell to switch direction, then tap it again to deselect.';
    } else {
      const first = lesson.slot === 3;
      const box = first ? 0 : 1, n = first ? 0 : 1;
      selector = cellSelector(box, n);
      if (selection?.box === box && selection.n === n) {
        text = selection.swapped ? 'Tap the outlined cell to clear the selection, then select it again.'
          : 'Tap that same cell again to switch to the ' + (first ? 'left column.' : 'top row.');
      } else {
        text = first ? 'Blue letters are fixed clues. Tap the outlined cell in the top-left corner. We’ll use the O and P below it to find a word.'
          : 'Now tap the outlined I in the top-right square to select its top row.';
      }
    }
    if (selector) {
      target = document.querySelector(selector);
      target.classList.add('lesson-target');
      target.setAttribute('aria-describedby', 'coachText');
    }
    if (copy.textContent !== text) copy.textContent = text;
    if (target && target !== previousTarget && target.getBoundingClientRect().bottom > window.innerHeight) {
      target.scrollIntoView({ block: 'nearest' });
    }
  }

  function cellSelector(box, n) {
    return '.cell[data-box="' + box + '"][data-n="' + n + '"]';
  }

  return {
    update,
    get step() { return step; },
    accepts(action, { slot, word }) {
      const lesson = lessons[step];
      return !lesson || (lesson.slot === slot && lesson.action === action && lesson.word === word);
    },
    advance() { if (step <= lessons.length) step++; }
  };
}
