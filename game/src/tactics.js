// Backstreet Strikers — tactics.
// Three ways to play, each a small nudge to five numbers the brain and
// the keeper read. The human picks Harbor's tactic on the title screen
// with 1, 2 or 3; Ember's is drawn from the match seed.

export const TACTICS = {
  balanced: {
    label: 'Balanced',
    blurb: 'Hold shape, pick the moment',
    // How hard a player is pulled back toward the formation anchor.
    anchorPull: 1.0,
    // How close an opponent must be before the nearest player presses.
    pressRadius: 150,
    // Multiplier on how far out the AI will shoot from.
    shootRange: 1.0,
    // How far off the goal line the keeper stands (fraction of the box).
    keeperLine: 0.42,
    // How freely the AI spends stamina on sprints.
    sprintUse: 0.5,
  },
  press: {
    label: 'High Press',
    blurb: 'Hunt in packs, cagey at the back',
    anchorPull: 0.55,
    pressRadius: 260,
    shootRange: 0.85,
    keeperLine: 0.5,
    sprintUse: 0.85,
  },
  counter: {
    label: 'Counter-Attack',
    blurb: 'Sit deep, then break fast',
    anchorPull: 1.25,
    pressRadius: 110,
    shootRange: 1.15,
    keeperLine: 0.32,
    sprintUse: 0.7,
  },
};

export const TACTIC_IDS = ['balanced', 'press', 'counter'];

// Ember's tactic comes from the seed, so a seed always plays the same way.
export function tacticForSeed(seed) {
  return TACTIC_IDS[Math.abs(seed) % TACTIC_IDS.length];
}

export function tacticOf(id) {
  return TACTICS[id] || TACTICS.balanced;
}
