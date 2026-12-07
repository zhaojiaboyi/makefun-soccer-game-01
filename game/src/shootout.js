// Backstreet Strikers — the penalty shootout.
// A draw goes to penalties: five rounds a side, alternating kicks, then
// sudden death. A team wins early when the other cannot catch it. The
// human takes Harbor's kicks (mouse aims, SPACE or click strikes, a
// six-second aim timeout auto-picks) and dives in goal for Ember's
// (LEFT / RIGHT, or hold ground). Every kick is real physics: the ball
// is kicked at a corner, the keeper dives, and the kick ends scored,
// saved or wide. A dead ball with no keeper near it is wide, not a save.

import { FIELD, GOAL, SHOOTOUT, BALL } from './config.js';
import { kickBall, stepBall, tryTrap, distance } from './physics.js';
import { makeRng } from './random.js';

const SPOT_DISTANCE = 150; // penalty spot, this far from the goal line
const RUN_UP_STEPS = 45; // AI taker's pause before striking
const BANNER_STEPS = 90; // how long SCORED! / SAVED! / WIDE! shows
const FLIGHT_CAP_STEPS = 150; // a kick that never resolves is wide

// Taker order: wings first, then backs, then the keeper.
function takerOrder(players, team) {
  const roleRank = { FW: 0, DF: 1, GK: 2 };
  return players
    .filter((p) => p.team === team)
    .slice()
    .sort((a, b) => roleRank[a.role] - roleRank[b.role] || a.slot - b.slot);
}

export function createShootout(match) {
  return {
    order: [takerOrder(match.players, 0), takerOrder(match.players, 1)],
    round: 0,
    turn: 0, // 0: Harbor kicks, 1: Ember kicks
    kicks: [],
    score: [0, 0],
    phase: 'aim',
    phaseStep: 0,
    taker: null,
    keeper: null,
    aim: null,
    diveTarget: null,
    // The keeper gets one read on each kick, when the ball first comes
    // within reach — a save attempt every step would compound into a
    // near-certain stop and endless goalless shootouts.
    saveAttempted: false,
    lastResult: null,
    winner: null,
    suddenDeath: false,
  };
}

function goalXFor(team) {
  return team === 0 ? FIELD.width : 0;
}

function spotFor(team) {
  const gx = goalXFor(team);
  return { x: gx + (team === 0 ? -SPOT_DISTANCE : SPOT_DISTANCE), y: FIELD.height / 2 };
}

function cornerPoint(team, rng, high) {
  const gx = goalXFor(team);
  const mouthTop = FIELD.height / 2 - GOAL.mouth / 2;
  const mouthBottom = FIELD.height / 2 + GOAL.mouth / 2;
  // Corners sit 40px out from the post: any closer and the ball clips
  // the post on half the kicks.
  const y = high
    ? mouthTop + SHOOTOUT.cornerOut
    : mouthBottom - SHOOTOUT.cornerOut;
  return { x: gx + (team === 0 ? -8 : 8), y };
}

function beginKick(shootout, match) {
  const team = shootout.turn;
  const order = shootout.order[team];
  // In sudden death the order cycles back to the wings.
  const taker = order[shootout.round % order.length];
  const keeper = match.players.find((p) => p.team !== team && p.role === 'GK');
  const spot = spotFor(team);
  match.ball.x = spot.x;
  match.ball.y = spot.y;
  match.ball.z = 0;
  match.ball.vx = 0;
  match.ball.vy = 0;
  match.ball.vz = 0;
  match.ball.owner = null;
  taker.x = spot.x + (team === 0 ? -30 : 30);
  taker.y = spot.y;
  keeper.x = goalXFor(team) + (team === 0 ? -20 : 20);
  keeper.y = FIELD.height / 2;
  keeper.diving = false;
  shootout.taker = taker;
  shootout.keeper = keeper;
  shootout.aim = null;
  shootout.diveTarget = null;
  shootout.saveAttempted = false;
  shootout.phase = 'aim';
  shootout.phaseStep = 0;
}

function kicksTaken(shootout, team) {
  return shootout.kicks.filter((k) => k.team === team).length;
}

// After a pair of kicks, is the shootout decided?
function checkWinner(shootout) {
  const [home, away] = shootout.score;
  const homeTaken = kicksTaken(shootout, 0);
  const awayTaken = kicksTaken(shootout, 1);
  const rounds = SHOOTOUT.rounds;
  if (shootout.suddenDeath) {
    if (homeTaken === awayTaken && homeTaken > rounds) {
      if (home > away) return 0;
      if (away > home) return 1;
    }
    return null;
  }
  if (homeTaken === awayTaken && homeTaken >= rounds) {
    if (home !== away) return home > away ? 0 : 1;
    return null; // tied after five: sudden death
  }
  const homeLeft = rounds - homeTaken;
  const awayLeft = rounds - awayTaken;
  if (home > away + awayLeft) return 0;
  if (away > home + homeLeft) return 1;
  return null;
}

function strike(shootout, match, aim, rng) {
  const team = shootout.turn;
  const taker = shootout.taker;
  const keeper = shootout.keeper;
  shootout.aim = aim;
  // The keeper commits as the taker strikes. An AI keeper reads the
  // corner 45% of the time and dives the wrong way the rest, landing
  // within thirty pixels of where it aimed.
  const humanKeeper = match.humanTeam !== null && keeper.team === match.humanTeam;
  if (humanKeeper) {
    // The human keeper's dive was chosen in main.js and stored on the
    // keeper by the match loop; here we only honour it.
    const dir = keeper.diveDir || 0;
    const targetY = dir === 0 ? FIELD.height / 2 : dir < 0
      ? FIELD.height / 2 - GOAL.mouth / 2 + SHOOTOUT.cornerOut
      : FIELD.height / 2 + GOAL.mouth / 2 - SHOOTOUT.cornerOut;
    shootout.diveTarget = { x: goalXFor(team), y: targetY };
  } else {
    const readsIt = rng.chance(0.45);
    // A misread keeper dives to the OPPOSITE corner, not the same one.
    const target = readsIt ? aim : cornerPoint(team, rng, aim.y >= FIELD.height / 2);
    shootout.diveTarget = {
      x: target.x,
      y: target.y + rng.range(-SHOOTOUT.diveError, SHOOTOUT.diveError),
    };
  }
  keeper.diving = true;
  kickBall(match.ball, aim.x, aim.y, 13.5, 0);
  shootout.phase = 'flight';
  shootout.phaseStep = 0;
  return taker;
}

// One fixed step of the shootout. input is { aim, strike, dive } from
// main.js: aim is the human's mouse point in field coordinates (or
// null), strike is true on the step the human strikes, dive is -1, 0
// or 1 for the human keeper. Returns events for the ticker and audio.
export function stepShootout(match, shootout, input, rng) {
  const events = [];
  if (shootout.winner !== null) return events;
  shootout.phaseStep += 1;

  if (shootout.phase === 'aim') {
    if (!shootout.taker) beginKick(shootout, match);
    // The human keeper picks a side any time before the strike.
    if (match.humanTeam !== null && shootout.keeper.team === match.humanTeam && typeof input.dive === 'number') {
      shootout.keeper.diveDir = input.dive;
    }
    const humanTaker = match.humanTeam !== null && shootout.taker.team === match.humanTeam;
    if (humanTaker) {
      if (input.strike && input.aim) {
        strike(shootout, match, input.aim, rng);
      } else if (shootout.phaseStep >= SHOOTOUT.aimTimeoutSteps) {
        const fallback = cornerPoint(shootout.turn, rng, rng.chance(0.5));
        strike(shootout, match, fallback, rng);
      }
    } else if (shootout.phaseStep >= RUN_UP_STEPS) {
      const aim = cornerPoint(shootout.turn, rng, rng.chance(0.5));
      strike(shootout, match, aim, rng);
    }
    return events;
  }

  if (shootout.phase === 'flight') {
    const keeper = shootout.keeper;
    // The keeper dives toward where it committed.
    if (shootout.diveTarget) {
      const dx = shootout.diveTarget.x - keeper.x;
      const dy = shootout.diveTarget.y - keeper.y;
      const len = Math.sqrt(dx * dx + dy * dy) || 1;
      const speed = 6.4;
      keeper.x += (dx / len) * Math.min(speed, len);
      keeper.y += (dy / len) * Math.min(speed, len);
    }
    const scorer = stepBall(match.ball, match.weather);
    const speed = Math.sqrt(match.ball.vx * match.ball.vx + match.ball.vy * match.ball.vy);
    // The keeper can only reach the ball inside their dive range
    // (46 + ball radius). Attempting the save from further out wastes
    // the keeper's one read on a ball they cannot touch.
    const keeperNear = distance(keeper, match.ball) < 53;
    const keeperClose = distance(keeper, match.ball) < 60;
    if (scorer !== null) {
      finishKick(shootout, match, 'scored', events);
    } else if (!shootout.saveAttempted && keeperNear) {
      shootout.saveAttempted = true;
      if (tryTrap(rng, keeper, match.ball)) {
        finishKick(shootout, match, 'saved', events);
      }
    } else if (speed < 0.8 || shootout.phaseStep >= FLIGHT_CAP_STEPS) {
      // Dead ball, keeper nowhere near it: wide, not a save.
      finishKick(shootout, match, keeperClose ? 'saved' : 'wide', events);
    }
    return events;
  }

  if (shootout.phase === 'banner') {
    if (shootout.phaseStep >= BANNER_STEPS) {
      advance(shootout, match, events);
    }
    return events;
  }
  return events;
}

function finishKick(shootout, match, result, events) {
  const team = shootout.turn;
  if (result === 'scored') {
    shootout.score[team] += 1;
    events.push({ type: 'shootout-kick', taker: shootout.taker, scored: true });
  } else if (result === 'saved') {
    events.push({ type: 'shootout-save', keeper: shootout.keeper });
    events.push({ type: 'shootout-kick', taker: shootout.taker, scored: false });
  } else {
    events.push({ type: 'shootout-kick', taker: shootout.taker, scored: false });
  }
  shootout.kicks.push({ team, taker: shootout.taker, result });
  shootout.lastResult = result;
  shootout.phase = 'banner';
  shootout.phaseStep = 0;
}

function advance(shootout, match, events) {
  const winner = checkWinner(shootout);
  if (winner !== null) {
    shootout.winner = winner;
    events.push({ type: 'shootout-win', winner });
    return;
  }
  // Move to the next kick: alternate teams, next round after a pair.
  if (shootout.turn === 0) {
    shootout.turn = 1;
  } else {
    shootout.turn = 0;
    shootout.round += 1;
    if (!shootout.suddenDeath && shootout.round >= SHOOTOUT.rounds && shootout.score[0] === shootout.score[1]) {
      shootout.suddenDeath = true;
    }
  }
  shootout.taker = null;
  shootout.phase = 'aim';
  shootout.phaseStep = 0;
}

export function shootoutOver(shootout) {
  return shootout.winner !== null;
}
