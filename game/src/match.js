// Backstreet Strikers — the match.
// Owns the whole match state and steps it forward one fixed step at a
// time: kickoff, play, goals, full time, and the shootout. Two fairness
// rules live here. First, the acting order is shuffled (seeded) every
// step, so the team first in the players array cannot always act first
// — that bias used to hand the home side nearly every match. Second,
// every chance in the loop takes the match rng, never Math.random, so
// one seed replays one match.
//
// The match never touches the canvas or the audio context. It emits
// events (goal, save, tackle, wide, clearance, kickoff, full time,
// shootout kicks) that main.js turns into sound, and it writes ticker
// lines itself, because the ticker is match state too.

import {
  FIELD, GOAL, PLAYER, BALL, TOTAL_STEPS, STEPS_PER_SECOND,
  GOAL_CELEBRATION_STEPS, EVENTS,
} from './config.js';
import {
  createBall, stepBall, kickBall, movePlayer, tryTackleWin, tryTrap,
  distance, clamp, ballSpeed,
} from './physics.js';
import { makeRng } from './random.js';
import { weatherForSeed } from './config.js';
import { SQUADS } from './names.js';
import { tacticForSeed } from './tactics.js';
import { decide, rethinkDue, pickPass, anchorOf } from './brain.js';
import {
  createStats, recordShot, recordPass, recordTackle, recordClearance,
  recordGoal,
} from './stats.js';
import {
  createTicker, updateTicker, tickerKickoff, tickerGoal, tickerSave,
  tickerTackle, tickerWide, tickerClearance, tickerFullTime,
  tickerShootoutKick, tickerShootoutSave, tickerShootoutWin,
} from './commentary.js';
import { createReplayRing, recordFrame, freezeRing } from './replay.js';
import { createShootout, stepShootout, shootoutOver } from './shootout.js';
import { held, press, moveVector, clicked } from './input.js';
import { tacticOf } from './tactics.js';

export function buildSquads() {
  const players = [];
  for (const team of [0, 1]) {
    const squad = team === 0 ? SQUADS.home : SQUADS.away;
    const slots = { GK: 0, DF: 0, FW: 0 };
    for (const member of squad.players) {
      players.push({
        team,
        slot: slots[member.role],
        role: member.role,
        name: member.name,
        number: member.number,
        x: FIELD.width / 2,
        y: FIELD.height / 2,
        facing: team === 0 ? 0 : Math.PI,
        stamina: PLAYER.staminaMax,
        moving: false,
        diving: false,
        charging: 0,
        lastThink: -999,
        action: null,
      });
      slots[member.role] += 1;
    }
  }
  return players;
}

export function createMatch(seed, opts = {}) {
  const rng = makeRng(seed);
  const match = {
    seed,
    rng,
    weather: weatherForSeed(seed),
    tactics: {
      0: opts.homeTactic || 'balanced',
      1: opts.awayTactic || tacticForSeed(seed + 7),
    },
    players: buildSquads(),
    ball: createBall(),
    score: [0, 0],
    step: 0,
    clock: TOTAL_STEPS,
    phase: 'play', // 'play' | 'goal' | 'fulltime' | 'shootout'
    goalTimer: 0,
    scorer: null,
    kickoffTeam: 0,
    // Which team the human plays, or null when the AI plays both sides
    // (title-screen demo and staged screenshots).
    humanTeam: opts.humanTeam === undefined ? 0 : opts.humanTeam,
    stats: createStats(),
    ticker: createTicker(),
    replayRing: createReplayRing(),
    shootout: null,
    shot: null, // shot-watch: { shooter, onTarget }
    lastTouch: null,
    // The named receiver of a pass in flight, so they go to meet it.
    passTarget: null,
    passTargetStep: 0,
    events: [],
    paused: false,
  };
  placeKickoff(match, 0);
  tickerKickoff(match.ticker, SQUADS.home.name, SQUADS.away.name);
  match.events.push({ type: EVENTS.KICKOFF });
  return match;
}

// The controlled player: Harbor's left wing, number 7.
export function humanPlayer(match) {
  if (match.humanTeam === null) return null;
  return match.players.find((p) => p.team === match.humanTeam && p.role === 'FW' && p.slot === 0) || null;
}

export function placeKickoff(match, team) {
  match.kickoffTeam = team;
  for (const p of match.players) {
    const tactic = tacticOf(match.tactics[p.team]);
    const anchor = anchorOf(p, p.team, tactic, match.ball);
    p.x = anchor.x;
    p.y = anchor.y;
    p.stamina = PLAYER.staminaMax;
    p.diving = false;
    p.charging = 0;
    p.action = null;
    p.facing = p.team === 0 ? 0 : Math.PI;
  }
  // The kicking team's left wing takes the ball at the centre spot:
  // they stand just behind it, facing the goal they attack.
  const taker = match.players.find((p) => p.team === team && p.role === 'FW' && p.slot === 0);
  match.ball.x = FIELD.width / 2;
  match.ball.y = FIELD.height / 2;
  match.ball.z = 0;
  match.ball.vx = 0;
  match.ball.vy = 0;
  match.ball.vz = 0;
  match.ball.owner = taker || null;
  if (taker) {
    taker.x = FIELD.width / 2 + (team === 0 ? -26 : 26);
    taker.y = FIELD.height / 2;
    taker.facing = team === 0 ? 0 : Math.PI;
  }
  match.lastTouch = taker || null;
  match.shot = null;
}

// --- Human turn -------------------------------------------------------

function runHumanTurn(match, player, input) {
  const ball = match.ball;
  const vec = moveVector(input);
  const sprint = held(input, 'sprint');

  if (ball.owner === player) {
    // Pass on J / X.
    if (press(input, 'pass')) {
      const mate = pickPass(match, player, match.rng);
      if (mate) {
        const leadX = mate.x + Math.cos(mate.facing) * PLAYER.passLead;
        const leadY = mate.y + Math.sin(mate.facing) * PLAYER.passLead;
        kickBall(ball, leadX, leadY, 8, 0);
        match.lastTouch = player;
        match.passTarget = mate;
        match.passTargetStep = match.step;
        recordPass(match.stats, player.team);
      }
      return;
    }
    // Charged shot: hold K / Enter / click to charge, release to shoot
    // toward the cursor. The longer the hold, the harder the shot.
    const shootHeld = held(input, 'shoot') || input.mouse.down;
    if (shootHeld) {
      player.charging = Math.min(45, player.charging + 1);
      movePlayer(player, vec.x, vec.y, false, true);
      return;
    }
    if (player.charging > 0) {
      const power = 4 + (player.charging / 45) * 9;
      const aim = { x: input.mouse.x, y: input.mouse.y };
      const mouthTop = FIELD.height / 2 - GOAL.mouth / 2;
      const mouthBottom = FIELD.height / 2 + GOAL.mouth / 2;
      const onTarget = aim.x < 30 || aim.x > FIELD.width - 30
        ? aim.y > mouthTop && aim.y < mouthBottom
        : true;
      kickBall(ball, aim.x, aim.y, power, power > 10 ? 2 : 0);
      match.lastTouch = player;
      match.shot = { shooter: player, onTarget, step: match.step };
      recordShot(match.stats, player.team, onTarget);
      player.charging = 0;
      return;
    }
    movePlayer(player, vec.x, vec.y, sprint, true);
    return;
  }

  // Off the ball: tackle with L when close to the carrier.
  if (press(input, 'tackle') && ball.owner && ball.owner.team !== player.team) {
    if (distance(player, ball.owner) < PLAYER.tackleRadius + 6) {
      if (tryTackleWin(match.rng, player, ball.owner)) {
        const carrier = ball.owner;
        ball.owner = player;
        ball.x = player.x;
        ball.y = player.y;
        match.lastTouch = player;
        recordTackle(match.stats, player.team);
        if (match.rng.chance(1 / 3)) tickerTackle(match.ticker, player, carrier);
        match.events.push({ type: EVENTS.TACKLE });
      }
    }
  }
  movePlayer(player, vec.x, vec.y, sprint, false);
}

// --- AI turn ----------------------------------------------------------

function runAiTurn(match, player) {
  const ball = match.ball;
  // Defenders win the ball by tackling, not just by standing next to
  // the carrier. One attempt per defender every thirty steps: any
  // faster and a defender strips the ball the instant they arrive,
  // which leaves the carrier no time to pass or shoot.
  if (ball.owner && ball.owner.team !== player.team && ball.z <= 18) {
    if (distance(player, ball.owner) < PLAYER.tackleRadius) {
      if (!player.lastTackleStep || match.step - player.lastTackleStep >= 30) {
        player.lastTackleStep = match.step;
        if (tryTackleWin(match.rng, player, ball.owner)) {
          const carrier = ball.owner;
          ball.owner = player;
          ball.x = player.x;
          ball.y = player.y;
          match.lastTouch = player;
          recordTackle(match.stats, player.team);
          if (match.rng.chance(1 / 3)) tickerTackle(match.ticker, player, carrier);
          match.events.push({ type: EVENTS.TACKLE });
          return;
        }
      }
    }
  }
  if (rethinkDue(player, match.step, ball.owner === player)) {
    player.action = decide(match, player, match.rng);
    player.lastThink = match.step;
  }
  const action = player.action;
  if (!action) return;
  if (action.kind === 'move' || action.kind === 'dive') {
    if (action.kind === 'dive') player.diving = true;
    movePlayer(player, action.x - player.x, action.y - player.y, !!action.sprint, ball.owner === player);
    return;
  }
  if (ball.owner !== player) return;
  if (action.kind === 'pass' && action.to) {
    const leadX = action.to.x + Math.cos(action.to.facing) * PLAYER.passLead;
    const leadY = action.to.y + Math.sin(action.to.facing) * PLAYER.passLead;
    kickBall(ball, leadX, leadY, 8, 0);
    match.lastTouch = player;
    match.passTarget = action.to;
    match.passTargetStep = match.step;
    recordPass(match.stats, player.team);
    return;
  }
  if (action.kind === 'shoot') {
    const mouthTop = FIELD.height / 2 - GOAL.mouth / 2;
    const mouthBottom = FIELD.height / 2 + GOAL.mouth / 2;
    const onTarget = action.y > mouthTop && action.y < mouthBottom;
    kickBall(ball, action.x, action.y, action.power, action.lift || 0);
    match.lastTouch = player;
    match.shot = { shooter: player, onTarget, step: match.step };
    recordShot(match.stats, player.team, onTarget);
    return;
  }
  if (action.kind === 'clear') {
    kickBall(ball, action.x, action.y, 11, 4);
    match.lastTouch = player;
    recordClearance(match.stats, player.team);
    tickerClearance(match.ticker, player);
    match.events.push({ type: EVENTS.CLEARANCE });
  }
}

// --- The step ---------------------------------------------------------

function resolveShotWatch(match) {
  const shot = match.shot;
  if (!shot) return;
  const ball = match.ball;
  // The keeper gets one read on a shot, when the ball first comes
  // within reach. A save every step would compound into a near-certain
  // stop; one honest chance keeps scoring possible.
  const keeper = match.players.find((p) => p.team !== shot.shooter.team && p.role === 'GK');
  if (keeper && !shot.saveAttempted && distance(keeper, ball) < 55) {
    shot.saveAttempted = true;
    if (tryTrap(match.rng, keeper, ball)) {
      ball.owner = keeper;
      ball.vx = 0;
      ball.vy = 0;
      match.shot = null;
      tickerSave(match.ticker, keeper);
      match.events.push({ type: EVENTS.SAVE });
      return;
    }
  }
  // The ball died wide of the goal, or ran out of steam.
  const nearEnd = ball.x < 40 || ball.x > FIELD.width - 40;
  const mouthTop = FIELD.height / 2 - GOAL.mouth / 2;
  const mouthBottom = FIELD.height / 2 + GOAL.mouth / 2;
  const outsideMouth = ball.y < mouthTop || ball.y > mouthBottom;
  if ((nearEnd && outsideMouth) || ballSpeed(ball) < 0.7) {
    match.shot = null;
    if (match.step - shot.step > 20) {
      tickerWide(match.ticker, shot.shooter);
      match.events.push({ type: EVENTS.WIDE });
    }
  }
}

function onGoal(match, scoringTeam) {
  const scorer = match.lastTouch;
  match.score[scoringTeam] += 1;
  match.scorer = scorer;
  match.phase = 'goal';
  match.goalTimer = GOAL_CELEBRATION_STEPS;
  match.shot = null;
  if (scorer) recordGoal(match.stats, scorer, match.step);
  freezeRing(match.replayRing, match.step, scorer, match.score);
  if (scorer) tickerGoal(match.ticker, scorer, match.score);
  match.events.push({ type: EVENTS.GOAL, team: scoringTeam, scorer });
}

function stepPlayPhase(match, input) {
  const human = humanPlayer(match);
  // Fair turn order: shuffle who acts first every single step.
  const order = match.rng.shuffle(match.players.slice());
  for (const p of order) {
    p.diving = false;
    if (human && p === human) {
      runHumanTurn(match, p, input);
    } else {
      runAiTurn(match, p);
    }
  }

  // The ball follows its owner; otherwise it rolls free.
  const ball = match.ball;
  if (ball.owner) {
    const o = ball.owner;
    ball.x = o.x + Math.cos(o.facing) * (PLAYER.radius + BALL.radius);
    ball.y = o.y + Math.sin(o.facing) * (PLAYER.radius + BALL.radius);
    ball.z = 0;
    ball.vx = 0;
    ball.vy = 0;
    match.stats.possession[o.team] += 1;
  } else {
    const scorer = stepBall(ball, match.weather);
    if (scorer !== null) {
      onGoal(match, scorer);
      return;
    }
    // A slow, low ball is trapped by the nearest player who reaches it.
    if (ball.z <= 18 && ballSpeed(ball) < 7) {
      let best = null;
      let bestD = Infinity;
      for (const p of match.players) {
        const d = distance(p, ball);
        if (d < bestD) {
          bestD = d;
          best = p;
        }
      }
      if (best && bestD < PLAYER.trapRadius) {
        ball.owner = best;
        ball.x = best.x;
        ball.y = best.y;
        match.passTarget = null;
      }
    }
    if (match.passTarget && match.step - match.passTargetStep > 150) {
      match.passTarget = null;
    }
    resolveShotWatch(match);
  }

  recordFrame(match.replayRing, match, match.step);
  match.clock -= 1;
  if (match.clock <= 0) {
    match.phase = 'fulltime';
    match.events.push({ type: EVENTS.FULL_TIME });
    tickerFullTime(match.ticker, match.score, SQUADS.home.name, SQUADS.away.name);
  }
}

function stepGoalPhase(match) {
  match.goalTimer -= 1;
  if (match.goalTimer <= 0) {
    placeKickoff(match, 1 - match.kickoffTeam);
    match.phase = 'play';
    match.events.push({ type: EVENTS.KICKOFF });
  }
}

// Start a shootout after a drawn full time. main.js calls this when the
// player presses S, or immediately in demo mode.
export function startShootout(match) {
  match.shootout = createShootout(match);
  match.phase = 'shootout';
}

function stepShootoutPhase(match, input) {
  const events = stepShootout(match, match.shootout, input, match.rng);
  for (const event of events) {
    if (event.type === 'shootout-kick') {
      tickerShootoutKick(match.ticker, event.taker, event.scored);
      match.events.push({ type: EVENTS.SHOOTOUT_KICK, scored: event.scored });
    } else if (event.type === 'shootout-save') {
      tickerShootoutSave(match.ticker, event.keeper);
      match.events.push({ type: EVENTS.SHOOTOUT_SAVE });
    } else if (event.type === 'shootout-win') {
      const name = event.winner === 0 ? SQUADS.home.name : SQUADS.away.name;
      tickerShootoutWin(match.ticker, name);
      match.events.push({ type: EVENTS.SHOOTOUT_WIN, winner: event.winner });
    }
  }
}

// One fixed step. input is the raw input object; it is only read while
// the human's turn runs. Returns the events this step emitted.
export function stepMatch(match, input) {
  match.events.length = 0;
  if (match.paused) return match.events;
  match.step += 1;
  updateTicker(match.ticker, match.step);
  if (match.phase === 'play') {
    stepPlayPhase(match, input);
  } else if (match.phase === 'goal') {
    stepGoalPhase(match);
  } else if (match.phase === 'shootout' && match.shootout) {
    stepShootoutPhase(match, input);
  }
  return match.events;
}

export function matchOver(match) {
  return match.phase === 'fulltime' || (match.phase === 'shootout' && match.shootout && shootoutOver(match.shootout));
}

export function clockText(match) {
  const elapsed = TOTAL_STEPS - Math.max(0, match.clock);
  const seconds = Math.floor(elapsed / STEPS_PER_SECOND);
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${String(seconds % 60).padStart(2, '0')}`;
}
