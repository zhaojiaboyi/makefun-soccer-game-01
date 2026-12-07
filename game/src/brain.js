// Backstreet Strikers — the AI brain.
// Every outfield decision in the game comes from here: where to stand,
// when to press, pass, shoot or clear, and how the keeper reads a shot.
// The brain never touches the canvas or the clock; it reads the match
// state, returns one action, and the match loop executes it. Actions are
// rethought every RETHINK_STEPS steps and cached between rethinks, so a
// player commits to a run instead of jittering every frame.

import { FIELD, GOAL, PLAYER, KEEPER, RETHINK_STEPS } from './config.js';
import { distance, keeperHome } from './physics.js';
import { tacticOf } from './tactics.js';

// Formation anchors for the home side, attacking to the right. The away
// side mirrors them, so Ember's shape is Harbor's shape seen in a mirror.
const HOME_ANCHORS = {
  GK: { x: 46, y: 0.5 },
  DF: { x: 210, y: 0.32 },
  FW: { x: 340, y: 0.3 },
};

// The anchor a player holds, pulled toward the ball when their team is
// attacking and back toward their own goal when defending. Away anchors
// are mirrored across the centre line.
export function anchorOf(player, team, tactic, ball) {
  const slot = HOME_ANCHORS[player.role] || HOME_ANCHORS.FW;
  let x = slot.x;
  let y = FIELD.height * (player.role === 'GK' ? 0.5 : slot.y);
  if (player.role !== 'GK') {
    // The second player of each pair takes the far side of the pitch.
    const lowSide = player.slot === 1;
    y = lowSide ? FIELD.height * (1 - slot.y) : y;
  }
  if (team === 1) x = FIELD.width - x;
  // Attacking shape: drift up the pitch with the ball. How far the
  // ball is toward this side's attacking goal, as a 0..1 pull, times
  // the attacking direction — the clamp must come AFTER multiplying by
  // the direction, or the away side ends up pushing up while it
  // defends and sitting deep while it attacks.
  const pull = tactic.anchorPull;
  const attackDir = team === 0 ? 1 : -1;
  const towardAttack = Math.max(0, Math.min(1, ((ball.x - FIELD.width / 2) / (FIELD.width / 2)) * attackDir));
  x += towardAttack * 90 * pull * attackDir;
  return { x, y };
}

function teammates(match, player) {
  return match.players.filter((p) => p.team === player.team && p !== player);
}

function opponents(match, player) {
  return match.players.filter((p) => p.team !== player.team);
}

function goalX(team) {
  return team === 0 ? FIELD.width : 0;
}

function nearest(list, to) {
  let best = null;
  let bestD = Infinity;
  for (const p of list) {
    const d = distance(p, to);
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  return { player: best, dist: bestD };
}

// Pick the pass: the teammate who is furthest forward, most open, and
// not so far away that the ball dies on the way. Exported: the human's
// pass key uses the same choice as the AI.
export function pickPass(match, player, rng) {
  const mates = teammates(match, player);
  let best = null;
  let bestScore = -Infinity;
  for (const mate of mates) {
    const forward = (mate.x - player.x) * (player.team === 0 ? 1 : -1);
    const open = nearest(opponents(match, mate), mate).dist;
    const d = distance(player, mate);
    const score = forward * 1.2 + open * 0.8 - d * 0.4 + rng.next() * 20;
    if (score > bestScore) {
      bestScore = score;
      best = mate;
    }
  }
  return best;
}

// Where to aim a shot: inside the mouth, away from the keeper, and
// into the wind when the wind is across the face of the goal.
function aimShot(match, player, rng) {
  const gx = goalX(player.team);
  const keeper = match.players.find((p) => p.team !== player.team && p.role === 'GK');
  const mouthTop = FIELD.height / 2 - GOAL.mouth / 2 + 18;
  const mouthBottom = FIELD.height / 2 + GOAL.mouth / 2 - 18;
  let y = rng.range(mouthTop, mouthBottom);
  if (keeper) {
    // Shoot away from where the keeper stands.
    y = keeper.y < FIELD.height / 2 ? rng.range(FIELD.height / 2 + 10, mouthBottom) : rng.range(mouthTop, FIELD.height / 2 - 10);
  }
  // Crosswind: aim into it, so the wind carries the ball back on target.
  y -= match.weather.windY * 400;
  return { x: gx, y: Math.max(mouthTop - 10, Math.min(mouthBottom + 10, y)) };
}

// The one decision a player makes. Called when their rethink timer
// runs out; the action is cached until the next rethink.
export function decide(match, player, rng) {
  const tactic = tacticOf(match.tactics[player.team]);
  const ball = match.ball;
  const theirGoalX = goalX(player.team);
  const distToTheirGoal = Math.abs(theirGoalX - ball.x);
  const carrier = ball.owner;

  // --- Keeper: hold the line, rush a loose ball, dive at a shot. ---
  if (player.role === 'GK') {
    const home = keeperHome(player, ball, tactic.keeperLine);
    const shotComing =
      !carrier && ball.vx !== 0 && Math.sign(ball.vx) === (player.team === 0 ? -1 : 1) && Math.abs(ball.vx) > 4;
    if (shotComing && distance(player, ball) < 190) {
      return { kind: 'dive', x: ball.x, y: ball.y, sprint: true };
    }
    if (!carrier && distance(player, ball) < 120) {
      return { kind: 'move', x: ball.x, y: ball.y, sprint: false };
    }
    return { kind: 'move', x: home.x, y: home.y, sprint: false };
  }

  // --- Carrier: shoot, pass, clear or dribble. ---
  if (carrier === player) {
    // Pressed means a defender is close enough to tackle, not merely
    // somewhere up the pitch: passing at the first sight of a shirt
    // stalls every attack in midfield.
    const pressed = nearest(opponents(match, player), player).dist < 55;
    const shootRange = 320 * tactic.shootRange * match.weather.shootRange;
    if (distToTheirGoal < shootRange && Math.abs(ball.y - FIELD.height / 2) < 190) {
      const aim = aimShot(match, player, rng);
      const power = Math.min(15, 6 + distToTheirGoal / 40);
      return { kind: 'shoot', x: aim.x, y: aim.y, power, lift: distToTheirGoal > 220 ? 2.5 : 0 };
    }
    if (pressed) {
      const mate = pickPass(match, player, rng);
      const ownThird = (player.team === 0 && player.x < 260) || (player.team === 1 && player.x > FIELD.width - 260);
      if (mate && !(ownThird && rng.chance(0.35))) {
        return { kind: 'pass', to: mate };
      }
      // No safe pass, deep in our own half: lift it over the press.
      const wing = teammates(match, player).find((m) => m.role === 'FW');
      const target = wing || { x: theirGoalX, y: FIELD.height / 2 };
      return { kind: 'clear', x: target.x, y: target.y };
    }
    // Dribble up the pitch, bending away from the nearest opponent.
    const foe = nearest(opponents(match, player), player).player;
    let ty = ball.y;
    if (foe) ty += foe.y > ball.y ? -70 : 70;
    return {
      kind: 'move',
      x: theirGoalX,
      y: Math.max(40, Math.min(FIELD.height - 40, ty)),
      sprint: rng.next() < tactic.sprintUse && player.stamina > 40,
    };
  }

  // --- Loose ball: the nearest player of each side chases it, the
  // rest hold shape. This branch always returns, so the branches below
  // can rely on the carrier existing.
  if (!carrier) {
    // A pass in flight has a named receiver, and they go to meet it —
    // otherwise the nearest opponent mops up every pass.
    if (match.passTarget === player) {
      return { kind: 'move', x: ball.x, y: ball.y, sprint: player.stamina > 30 };
    }
    const myNearest = nearest(teammates(match, player).concat([player]), ball);
    if (myNearest.player === player) {
      return { kind: 'move', x: ball.x, y: ball.y, sprint: player.stamina > 30 };
    }
    const anchor = anchorOf(player, player.team, tactic, ball);
    return { kind: 'move', x: anchor.x, y: anchor.y, sprint: false };
  }

  // --- Our ball, off the ball: spread out to support. ---
  if (carrier && carrier.team === player.team) {
    const anchor = anchorOf(player, player.team, tactic, ball);
    const support = { x: anchor.x + (theirGoalX - anchor.x) * 0.25, y: anchor.y };
    return { kind: 'move', x: support.x, y: support.y, sprint: false };
  }

  // --- Their ball: the nearest presses, the rest fall back. ---
  const press = nearest(teammates(match, player).concat([player]), carrier);
  if (press.player === player) {
    return { kind: 'move', x: carrier.x, y: carrier.y, sprint: player.stamina > 25 };
  }
  const anchor = anchorOf(player, player.team, tactic, ball);
  return { kind: 'move', x: anchor.x, y: anchor.y, sprint: false };
}

// Should this player rethink now? Keepers and carriers rethink more
// often than players holding shape.
export function rethinkDue(player, step, isCarrier) {
  const every = player.role === 'GK' || isCarrier ? 8 : RETHINK_STEPS;
  return step - (player.lastThink || 0) >= every;
}
