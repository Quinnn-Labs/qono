// Saves the learner's everyday data on the device while online, so it can be
// read offline even if a screen was never opened: notes, subjects, decks,
// every card, recent reviews and the daily goal. At most every ten minutes.

import { allCards, listDecks, progress } from '../data';
import { getGoal } from '../goal';
import { listNotes } from '../notes';
import { listSubjects } from '../subjects';

const EVERY_MS = 10 * 60_000;
let last = 0;

export function warmUp(): void {
  const now = Date.now();
  if (now - last < EVERY_MS) return;
  last = now;
  // After a pause, so the screen the learner opened loads first. Each read
  // saves its copy as it lands; failures just mean no fresh copy.
  setTimeout(() => {
    for (const read of [listSubjects, () => listNotes(), listDecks, allCards, () => progress(), getGoal]) {
      read().catch(() => {});
    }
  }, 4000);
}
