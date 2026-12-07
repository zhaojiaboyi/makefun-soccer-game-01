// Backstreet Strikers — physics.
// The ball, the players, tackles and keeper saves. Everything here is
// pure arithmetic on plain objects, so the headless test harness can run
// a whole match in Node with no canvas at all. No Math.random anywhere:
// every chance takes the match rng, so one seed replays one match.

import { BALL, FIELD, GOAL, PLAYER, KEEPER } from './config.js';

export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function distance(a, b) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.sqrt(dx * dx + dy * dy);
}

export function createBall() {
  return { x: FIELD.width / 2, y: FIELD.height / 2, z: 0, vx: 0, vy: 0, vz: 0, owner: null };
}

export function ballSpeed(ball) {
  return Math.sqrt(ball.vx * ball.vx + ball.vy * ball.vy);
}

// Point the ball at (tx, ty) with the given speed. lift > 0 sends it up
// off the ground (clearances, rising shots); a lifted ball cannot be
// trapped or tackled until it comes back down.
export function kickBall(ball, tx, ty, power, lift = 0) {
  const dx = tx - ball.x;
  const dy = ty - ball.y;
  const len = Math.sqrt(dx * dx + dy * dy) || 1;
  const speed = clamp(power, 0, BALL.maxSpeed);
  ball.vx = (dx / len) * speed;
  ball.vy = (dy / len) * speed;
  ball.vz = lift;
  ball.z = Math.max(ball.z, 0);
  ball.owner = null;
}

// One fixed step of the ball: friction, wind, gravity for lifted balls,
// walls, posts, and the goal mouths. Returns the team that just scored
// (0 for Harbor, 1 for Ember), or null when play goes on.
export function stepBall(ball, weather) {
  const friction = BALL.friction * weather.friction;
  ball.vx *= friction;
  ball.vy *= friction;
  ball.vx += weather.windX;
  ball.vy += weather.windY;
  ball.x += ball.vx;
  ball.y += ball.vy;

  if (ball.z > 0 || ball.vz !== 0) {
    ball.z += ball.vz;
    ball.vz -= BALL.gravity;
    if (ball.z <= 0) {
      ball.z = 0;
      ball.vz = 0;
    }
  }

  // Top and bottom walls always bounce.
  if (ball.y - BALL.radius < 0) {
    ball.y = BALL.radius;
    ball.vy = Math.abs(ball.vy);
  } else if (ball.y + BALL.radius > FIELD.height) {
    ball.y = FIELD.height - BALL.radius;
    ball.vy = -Math.abs(ball.vy);
  }

  const mouthTop = FIELD.height / 2 - GOAL.mouth / 2;
  const mouthBottom = FIELD.height / 2 + GOAL.mouth / 2;
  const inMouth = ball.y > mouthTop && ball.y < mouthBottom;

  // Left end: Harbor's goal.
  if (ball.x - BALL.radius < 0) {
    if (inMouth) return 1;
    if (ball.x < -GOAL.depth) {
      ball.x = -GOAL.depth;
      ball.vx = Math.abs(ball.vx);
    }
  }
  // Right end: Ember's goal.
  if (ball.x + BALL.radius > FIELD.width) {
    if (inMouth) return 0;
    if (ball.x > FIELD.width + GOAL.depth) {
      ball.x = FIELD.width + GOAL.depth;
      ball.vx = -Math.abs(ball.vx);
    }
  }

  // Posts: a ball that clips one is deflected, not swallowed.
  deflectOffPost(ball, 0, mouthTop);
  deflectOffPost(ball, 0, mouthBottom);
  deflectOffPost(ball, FIELD.width, mouthTop);
  deflectOffPost(ball, FIELD.width, mouthBottom);
  return null;
}

function deflectOffPost(ball, px, py) {
  const dx = ball.x - px;
  const dy = ball.y - py;
  const d = Math.sqrt(dx * dx + dy * dy);
  const min = BALL.radius + GOAL.post;
  if (d > 0 && d < min) {
    const push = (min - d) / d;
    ball.x += dx * push;
    ball.y += dy * push;
    const dot = ball.vx * dx + ball.vy * dy;
    if (dot < 0) {
      const nx = dx / d;
      const ny = dy / d;
      ball.vx -= 2 * dot * nx;
      ball.vy -= 2 * dot * ny;
    }
  }
}

// Move a player by a raw direction vector. Sprinting is faster but drains
// stamina; carrying the ball slows the player down. Returns the speed
// actually used, for the stamina and animation bookkeeping.
export function movePlayer(p, dx, dy, sprinting, hasBall) {
  const len = Math.sqrt(dx * dx + dy * dy);
  if (len < 0.01) {
    p.stamina = Math.min(PLAYER.staminaMax, p.stamina + PLAYER.staminaRegen);
    p.moving = false;
    return 0;
  }
  const wantSprint = sprinting && p.stamina > 1;
  let speed = wantSprint ? PLAYER.sprintSpeed : PLAYER.walkSpeed;
  if (hasBall) speed *= PLAYER.dribbleFactor;
  if (wantSprint) {
    p.stamina = Math.max(0, p.stamina - PLAYER.staminaDrain);
  } else {
    p.stamina = Math.min(PLAYER.staminaMax, p.stamina + PLAYER.staminaRegen);
  }
  p.x = clamp(p.x + (dx / len) * speed, PLAYER.radius, FIELD.width - PLAYER.radius);
  p.y = clamp(p.y + (dy / len) * speed, PLAYER.radius, FIELD.height - PLAYER.radius);
  p.moving = true;
  p.facing = Math.atan2(dy, dx);
  return speed;
}

// A defender standing over the ball carrier tries to win it. The odds
// favour a fresh defender against a tired carrier, and a challenge from
// the front over one from behind — but a tackle is never a sure thing.
export function tryTackleWin(rng, defender, carrier) {
  let chance = 0.45;
  chance += (defender.stamina - carrier.stamina) / 400;
  const approach = Math.cos(defender.facing - Math.atan2(carrier.y - defender.y, carrier.x - defender.x));
  if (approach > 0.5) chance += 0.1;
  return rng.chance(clamp(chance, 0.15, 0.8));
}

// A keeper facing a shot on their goal. The dive only works when the
// keeper is close enough to reach the ball's line, and a fast shot
// beats a slow keeper more often than not.
export function tryTrap(rng, keeper, ball) {
  if (ball.z > 18) return false;
  const d = distance(keeper, ball);
  if (d > KEEPER.diveReach + BALL.radius) return false;
  const speed = ballSpeed(ball);
  let chance = 0.75 - speed * 0.03;
  if (keeper.diving) chance += 0.1;
  return rng.chance(clamp(chance, 0.2, 0.9));
}

// The keeper's home position on the goal line, shifted toward the ball
// so a shot across the face still has to beat them.
export function keeperHome(keeper, ball, keeperLine) {
  const ownGoalX = keeper.team === 0 ? 0 : FIELD.width;
  const inward = keeper.team === 0 ? 1 : -1;
  const boxDepth = 90 * keeperLine;
  const y = FIELD.height / 2 + (ball.y - FIELD.height / 2) * 0.45;
  return {
    x: ownGoalX + inward * boxDepth,
    y: clamp(y, FIELD.height / 2 - GOAL.mouth / 2 + 10, FIELD.height / 2 + GOAL.mouth / 2 - 10),
  };
}
