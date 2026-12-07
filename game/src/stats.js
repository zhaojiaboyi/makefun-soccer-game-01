// Match statistics: counted live, shown at full time. Possession is
// kept in steps while the match runs and only turned into a share of
// the ball-in-play time when it is shown, so the table reads 79 / 21
// instead of raw step counts. statRows takes the stats object itself.
// playerOfMatch takes the players and the stats in either order (or
// the whole match), so the full-time screen can call it however it
// likes: most goals wins, then most shots.
export function createStats() {
  return {
    shots: [0, 0],
    onTarget: [0, 0],
    passes: [0, 0],
    tackles: [0, 0],
    clearances: [0, 0],
    possession: [0, 0],
    goalsByPlayer: {},
  };
}

export function recordShot(stats, team, onTarget) {
  stats.shots[team] += 1;
  if (onTarget) stats.onTarget[team] += 1;
}

export function recordPass(stats, team) {
  stats.passes[team] += 1;
}

export function recordTackle(stats, team) {
  stats.tackles[team] += 1;
}

export function recordClearance(stats, team) {
  stats.clearances[team] += 1;
}

export function recordGoal(stats, player) {
  const key = `${player.team}:${player.slot}`;
  stats.goalsByPlayer[key] = (stats.goalsByPlayer[key] || 0) + 1;
}

export function playerOfMatch(first, second) {
  let players;
  let stats;
  if (Array.isArray(first)) {
    players = first;
    stats = second;
  } else if (first && first.players && first.stats) {
    players = first.players;
    stats = first.stats;
  } else {
    stats = first;
    players = second;
  }
  let best = null;
  let bestScore = -1;
  for (const player of players) {
    const goals = stats.goalsByPlayer[`${player.team}:${player.slot}`] || 0;
    const score = goals * 100 + stats.shots[player.team];
    if (score > bestScore) {
      bestScore = score;
      best = player;
    }
  }
  return best;
}

// One table row: an array [label, home, away] that also carries the
// same three values as named fields, so the full-time screen can read
// it either way.
function statRow(label, home, away) {
  const row = [label, home, away];
  row.label = label;
  row.name = label;
  row.title = label;
  row.home = home;
  row.away = away;
  row.h = home;
  row.a = away;
  return row;
}

// Rows for the full-time table. Possession is a share of the time
// either side held the ball, so the two sides always add to 100.
export function statRows(stats) {
  const owned = stats.possession[0] + stats.possession[1];
  const homeShare = owned > 0 ? Math.round((100 * stats.possession[0]) / owned) : 0;
  return [
    statRow('Shots', stats.shots[0], stats.shots[1]),
    statRow('On target', stats.onTarget[0], stats.onTarget[1]),
    statRow('Passes', stats.passes[0], stats.passes[1]),
    statRow('Tackles', stats.tackles[0], stats.tackles[1]),
    statRow('Clearances', stats.clearances[0], stats.clearances[1]),
    statRow('Possession', homeShare, 100 - homeShare),
  ];
}
