// Backstreet Strikers — the last-goal replay.
// A ring of snapshots, one per step, eight seconds long. When a goal is
// scored the ring is frozen, the goal frame is marked, and the frozen
// copy is patched with the new score and scorer — the snapshot predates
// the goal detection by a step, so the frame itself still shows the ball
// crossing the line. Playback runs a six-second lead-in before the goal
// and a short tail after it.

import { REPLAY_SECONDS, REPLAY_LEAD_IN_SECONDS, REPLAY_TAIL_SECONDS, STEPS_PER_SECOND } from './config.js';

const RING_SIZE = REPLAY_SECONDS * STEPS_PER_SECOND;

export function createReplayRing() {
  return { frames: [], frozen: null };
}

// One snapshot: where everyone is, where the ball is, and the score.
export function snapshotFrame(match, step) {
  return {
    step,
    score: [match.score[0], match.score[1]],
    ball: { x: match.ball.x, y: match.ball.y, z: match.ball.z },
    players: match.players.map((p) => ({ team: p.team, number: p.number, x: p.x, y: p.y, facing: p.facing })),
  };
}

export function recordFrame(ring, match, step) {
  ring.frames.push(snapshotFrame(match, step));
  if (ring.frames.length > RING_SIZE) ring.frames.shift();
}

// Freeze the ring at a goal. goalStep is the step the goal was detected
// on; the frame nearest it is the goal frame.
export function freezeRing(ring, goalStep, scorer, score) {
  let goalAt = ring.frames.length - 1;
  let bestGap = Infinity;
  for (let i = 0; i < ring.frames.length; i += 1) {
    const gap = Math.abs(ring.frames[i].step - goalStep);
    if (gap < bestGap) {
      bestGap = gap;
      goalAt = i;
    }
  }
  const frames = ring.frames.map((f) => ({ ...f, players: f.players.map((p) => ({ ...p })) }));
  // Patch the goal frame and everything after it with the new score.
  for (let i = goalAt; i < frames.length; i += 1) {
    frames[i].score = [score[0], score[1]];
  }
  ring.frozen = { frames, goalAt, scorer, score: [score[0], score[1]] };
  return ring.frozen;
}

// A playback cursor over a frozen replay: starts the lead-in before the
// goal, runs through the goal and the tail, then stops.
export function createReplayPlayer(frozen) {
  const leadIn = Math.round(REPLAY_LEAD_IN_SECONDS * STEPS_PER_SECOND);
  const tail = Math.round(REPLAY_TAIL_SECONDS * STEPS_PER_SECOND);
  const start = Math.max(0, frozen.goalAt - leadIn);
  const end = Math.min(frozen.frames.length - 1, frozen.goalAt + tail);
  return {
    frozen,
    start,
    end,
    at: start,
    paused: false,
    done: false,
  };
}

export function replayFrame(player) {
  return player.frozen.frames[player.at];
}

export function stepReplayPlayer(player) {
  if (player.paused || player.done) return;
  if (player.at < player.end) {
    player.at += 1;
  } else {
    player.done = true;
  }
}

export function scrubReplayPlayer(player, delta) {
  player.at = Math.max(player.start, Math.min(player.end, player.at + delta));
  player.done = false;
}
