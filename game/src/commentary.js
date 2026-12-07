// Backstreet Strikers — the commentary ticker.
// One line at a time under the scoreboard, about four seconds each, and
// never the same template twice running. The match loop pushes events;
// this module turns them into lines and decides what shows when.

import { TICKER_SECONDS, STEPS_PER_SECOND } from './config.js';
import { playerLabel, scorerLabel } from './names.js';

export function createTicker() {
  return {
    queue: [],
    current: null,
    currentUntilStep: 0,
    lastTemplate: '',
  };
}

function enqueue(ticker, template, text) {
  // Same template twice running reads like a stuck record.
  if (template === ticker.lastTemplate) return;
  ticker.queue.push({ template, text });
}

// Advance the ticker: when the current line's time is up, take the next
// queued line. Returns the line to show right now, or null.
export function updateTicker(ticker, step) {
  if (ticker.current && step < ticker.currentUntilStep) return ticker.current;
  const next = ticker.queue.shift();
  if (!next) {
    ticker.current = null;
    return null;
  }
  ticker.current = next.text;
  ticker.lastTemplate = next.template;
  ticker.currentUntilStep = step + Math.round(TICKER_SECONDS * STEPS_PER_SECOND);
  return ticker.current;
}

export function tickerKickoff(ticker, homeName, awayName) {
  enqueue(ticker, 'kickoff', `${homeName} get us under way against ${awayName} — two minutes, no prisoners.`);
}

export function tickerGoal(ticker, scorer, score) {
  enqueue(
    ticker,
    'goal',
    `GOAL! ${scorerLabel(scorer)} finds the net — ${score[0]}–${score[1]}.`,
  );
}

export function tickerSave(ticker, keeper) {
  enqueue(ticker, 'save', `What a stop! ${playerLabel(keeper)} gets a strong hand to it.`);
}

export function tickerTackle(ticker, defender, carrier) {
  enqueue(ticker, 'tackle', `${playerLabel(defender)} steps in and takes it off ${playerLabel(carrier)}.`);
}

export function tickerWide(ticker, shooter) {
  enqueue(ticker, 'wide', `${playerLabel(shooter)} drags it wide — the crowd groans.`);
}

export function tickerClearance(ticker, defender) {
  enqueue(ticker, 'clearance', `${playerLabel(defender)} hammers it clear, row Z.`);
}

export function tickerFullTime(ticker, score, homeName, awayName) {
  const result =
    score[0] > score[1]
      ? `${homeName} take it`
      : score[1] > score[0]
        ? `${awayName} take it`
        : 'all square';
  enqueue(ticker, 'fulltime', `Full time: ${score[0]}–${score[1]}, ${result}.`);
}

export function tickerShootoutKick(ticker, taker, scored) {
  enqueue(
    ticker,
    'shootout',
    scored ? `${playerLabel(taker)} scores from the spot!` : `${playerLabel(taker)} misses from the spot!`,
  );
}

export function tickerShootoutSave(ticker, keeper) {
  enqueue(ticker, 'shootout-save', `Saved! ${playerLabel(keeper)} reads it all the way.`);
}

export function tickerShootoutWin(ticker, winnerName) {
  enqueue(ticker, 'shootout-win', `${winnerName} win the shootout — bedlam on the terraces!`);
}

export function tickerReplay(ticker, scorer) {
  enqueue(ticker, 'replay', `Another look at ${scorerLabel(scorer)}'s goal.`);
}
