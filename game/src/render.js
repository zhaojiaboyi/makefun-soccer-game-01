// Backstreet Strikers — rendering.
// Everything the player sees, drawn on one canvas: the pitch, the
// players and the ball, the scoreboard, the ticker, the banners, and
// the title, full-time, shootout and replay screens. The match never
// draws; main.js hands render the match plus which screen is up, and
// render draws that frame. Rain is deterministic: its drops are seeded
// from the match and fall with the clock, so a replayed frame looks
// the same every time.

import { FIELD, GOAL, PLAYER, BALL, TOTAL_STEPS, STEPS_PER_SECOND } from './config.js';
import { SQUADS } from './names.js';
import { TACTICS, TACTIC_IDS } from './tactics.js';
import { makePitchTexture } from './pitch.js';
import { playerOfMatch, statRows } from './stats.js';
import { clockText } from './match.js';
import { makeRng } from './random.js';

export function createRenderer(canvas, seed) {
  return {
    canvas,
    ctx: canvas.getContext('2d'),
    texture: makePitchTexture(seed),
    rainDrops: makeRainDrops(seed),
  };
}

function makeRainDrops(seed) {
  const rng = makeRng(seed ^ 0x51ab);
  const drops = [];
  for (let i = 0; i < 90; i += 1) {
    drops.push({ x: rng.range(0, FIELD.width), y: rng.range(0, FIELD.height), speed: rng.range(9, 15), len: rng.range(10, 18) });
  }
  return drops;
}

function teamColor(team) {
  return team === 0 ? SQUADS.home : SQUADS.away;
}

function drawPitch(ctx, texture) {
  ctx.drawImage(texture, 0, 0);
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 2;
  // Touchlines and halfway line.
  ctx.strokeRect(6, 6, FIELD.width - 12, FIELD.height - 12);
  ctx.beginPath();
  ctx.moveTo(FIELD.width / 2, 6);
  ctx.lineTo(FIELD.width / 2, FIELD.height - 6);
  ctx.stroke();
  // Centre circle and spot.
  ctx.beginPath();
  ctx.arc(FIELD.width / 2, FIELD.height / 2, 62, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.beginPath();
  ctx.arc(FIELD.width / 2, FIELD.height / 2, 3, 0, Math.PI * 2);
  ctx.fill();
  // Penalty boxes.
  const boxW = 110;
  const boxH = 260;
  ctx.strokeRect(6, FIELD.height / 2 - boxH / 2, boxW, boxH);
  ctx.strokeRect(FIELD.width - 6 - boxW, FIELD.height / 2 - boxH / 2, boxW, boxH);
  // Goals: a white frame past each end line.
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 4;
  ctx.strokeRect(-GOAL.depth, FIELD.height / 2 - GOAL.mouth / 2, GOAL.depth, GOAL.mouth);
  ctx.strokeRect(FIELD.width, FIELD.height / 2 - GOAL.mouth / 2, GOAL.depth, GOAL.mouth);
  // Net hint inside each goal.
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 1;
  for (let i = 1; i < 5; i += 1) {
    const y = FIELD.height / 2 - GOAL.mouth / 2 + (GOAL.mouth / 5) * i;
    ctx.beginPath();
    ctx.moveTo(-GOAL.depth, y);
    ctx.lineTo(0, y);
    ctx.moveTo(FIELD.width, y);
    ctx.lineTo(FIELD.width + GOAL.depth, y);
    ctx.stroke();
  }
}

function drawCrowd(ctx, match, excitement) {
  const rng = makeRng(match.seed ^ 0x33cc);
  const jump = excitement > 0 ? 3 : 0;
  ctx.fillStyle = '#1d1d26';
  ctx.fillRect(0, 0, FIELD.width, 6);
  ctx.fillRect(0, FIELD.height - 6, FIELD.width, 6);
  for (let x = 8; x < FIELD.width; x += 14) {
    const topY = 3 + (rng.chance(0.3) ? -jump : 0);
    const botY = FIELD.height - 3 + (rng.chance(0.3) ? jump : 0);
    ctx.fillStyle = rng.pick(['#e8d44d', '#d65a4a', '#4a90d6', '#e8e8e8', '#7bc47f']);
    ctx.fillRect(x, topY, 5, 5);
    ctx.fillRect(x, botY, 5, 5);
  }
}

function drawPlayers(ctx, match, framePlayers) {
  const list = framePlayers || match.players;
  const human = match.humanTeam !== null
    ? list.find((p) => p.team === match.humanTeam && p.role === 'FW' && p.slot === 0)
    : null;
  for (const p of list) {
    const squad = teamColor(p.team);
    const isCarrier = match.ball.owner === p;
    const isHuman = human && p === human;
    // Shadow.
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath();
    ctx.ellipse(p.x + 2, p.y + 4, PLAYER.radius, PLAYER.radius * 0.55, 0, 0, Math.PI * 2);
    ctx.fill();
    // Shirt.
    ctx.fillStyle = squad.shirt;
    ctx.beginPath();
    ctx.arc(p.x, p.y, PLAYER.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = isCarrier || isHuman ? 3 : 1.5;
    ctx.strokeStyle = isHuman ? '#ffe14d' : squad.trim;
    ctx.stroke();
    // Number.
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(p.number), p.x, p.y);
    // Surname under the shirt; carrier and controlled player in bold.
    ctx.font = `${isCarrier || isHuman ? 'bold' : ''} 10px sans-serif`;
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.fillText(p.name, p.x, p.y + PLAYER.radius + 9);
    // Stamina arc over the controlled player.
    if (isHuman) {
      ctx.strokeStyle = 'rgba(255,225,77,0.9)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(p.x, p.y, PLAYER.radius + 5, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * p.stamina) / 100);
      ctx.stroke();
    }
  }
}

function drawBall(ctx, ball) {
  const shadowScale = 1 - Math.min(0.6, (ball.z || 0) / 60);
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath();
  ctx.ellipse(ball.x + 2, ball.y + 3, BALL.radius * shadowScale + 2, (BALL.radius * shadowScale + 2) * 0.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(ball.x, ball.y - (ball.z || 0), BALL.radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#222222';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = '#222222';
  ctx.beginPath();
  ctx.arc(ball.x, ball.y - (ball.z || 0), 2.5, 0, Math.PI * 2);
  ctx.fill();
}

function drawScoreboard(ctx, match) {
  const w = 300;
  const h = 34;
  const x = FIELD.width / 2 - w / 2;
  const y = 12;
  ctx.fillStyle = 'rgba(10,12,20,0.78)';
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 8);
  ctx.fill();
  ctx.font = 'bold 17px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = SQUADS.home.shirt;
  ctx.fillText('HAR', x + 34, y + h / 2 + 1);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(`${match.score[0]} – ${match.score[1]}`, x + w / 2, y + h / 2 + 1);
  ctx.fillStyle = SQUADS.away.shirt;
  ctx.fillText('EMB', x + w - 34, y + h / 2 + 1);
  ctx.font = '13px sans-serif';
  ctx.fillStyle = '#d8d8d8';
  ctx.fillText(clockText(match), x + w / 2, y + h + 12);
  // Weather chip, top right.
  const label = match.weather.label;
  ctx.font = '12px sans-serif';
  const chipW = ctx.measureText(label).width + 22;
  ctx.fillStyle = 'rgba(10,12,20,0.6)';
  ctx.beginPath();
  ctx.roundRect(FIELD.width - chipW - 12, 12, chipW, 22, 11);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'left';
  ctx.fillText(label, FIELD.width - chipW - 2, 24);
}

function drawTicker(ctx, match) {
  const line = match.ticker.current;
  if (!line) return;
  ctx.font = '13px sans-serif';
  const w = Math.min(FIELD.width - 40, ctx.measureText(line).width + 28);
  const x = FIELD.width / 2 - w / 2;
  const y = FIELD.height - 34;
  ctx.fillStyle = 'rgba(10,12,20,0.72)';
  ctx.beginPath();
  ctx.roundRect(x, y, w, 24, 12);
  ctx.fill();
  ctx.fillStyle = '#ffe9a8';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(line, FIELD.width / 2, y + 13);
}

function drawBanner(ctx, big, small) {
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(10,12,20,0.45)';
  ctx.fillRect(0, FIELD.height / 2 - 58, FIELD.width, 96);
  ctx.font = 'bold 44px sans-serif';
  ctx.fillStyle = '#ffe14d';
  ctx.fillText(big, FIELD.width / 2, FIELD.height / 2 - 12);
  if (small) {
    ctx.font = '16px sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(small, FIELD.width / 2, FIELD.height / 2 + 28);
  }
}

function drawCharge(ctx, match, mouse) {
  const human = match.players.find((p) => p.team === match.humanTeam && p.role === 'FW' && p.slot === 0);
  if (!human || !human.charging) return;
  const frac = human.charging / 45;
  const w = 90;
  ctx.fillStyle = 'rgba(10,12,20,0.7)';
  ctx.fillRect(human.x - w / 2, human.y - PLAYER.radius - 22, w, 8);
  ctx.fillStyle = frac > 0.66 ? '#ff5a3c' : '#ffe14d';
  ctx.fillRect(human.x - w / 2, human.y - PLAYER.radius - 22, w * frac, 8);
  ctx.strokeStyle = 'rgba(255,225,77,0.7)';
  ctx.setLineDash([6, 6]);
  ctx.beginPath();
  ctx.moveTo(human.x, human.y);
  ctx.lineTo(mouse.x, mouse.y);
  ctx.stroke();
  ctx.setLineDash([]);
}

function drawRain(ctx, renderer, match) {
  if (!match.weather.rain) return;
  ctx.strokeStyle = 'rgba(200,220,255,0.4)';
  ctx.lineWidth = 1;
  for (const drop of renderer.rainDrops) {
    const y = (drop.y + match.step * drop.speed * 0.12) % FIELD.height;
    ctx.beginPath();
    ctx.moveTo(drop.x, y);
    ctx.lineTo(drop.x - 3, y + drop.len);
    ctx.stroke();
  }
}

function drawTitle(ctx, match, tactic) {
  ctx.fillStyle = 'rgba(8,10,18,0.55)';
  ctx.fillRect(0, 0, FIELD.width, FIELD.height);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffe14d';
  ctx.font = 'bold 52px sans-serif';
  ctx.fillText('BACKSTREET STRIKERS', FIELD.width / 2, 120);
  ctx.fillStyle = '#ffffff';
  ctx.font = '18px sans-serif';
  ctx.fillText('Harbor Blues vs Ember Reds — two minutes, five a side', FIELD.width / 2, 156);
  ctx.font = '14px sans-serif';
  ctx.fillStyle = '#bcd6ff';
  ctx.fillText(`Tonight: ${match.weather.label} — the ball ${match.weather.rain ? 'skids and dies in the wet' : match.weather.windX ? 'drifts in the wind' : 'runs true'}.`, FIELD.width / 2, 182);
  // Tactics list, with the pick highlighted.
  ctx.font = 'bold 15px sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.fillText('Pick Harbor’s tactic — 1, 2 or 3:', FIELD.width / 2, 226);
  TACTIC_IDS.forEach((id, i) => {
    const t = TACTICS[id];
    const y = 258 + i * 34;
    const picked = tactic === id;
    ctx.fillStyle = picked ? '#ffe14d' : '#d8d8d8';
    ctx.font = `${picked ? 'bold ' : ''}15px sans-serif`;
    ctx.fillText(`${i + 1}. ${t.label} — ${t.blurb}`, FIELD.width / 2, y);
  });
  ctx.font = '15px sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.fillText('Move: WASD / arrows · Sprint: Shift · Pass: J · Shoot: hold K, release to strike', FIELD.width / 2, 386);
  ctx.fillText('Tackle: L · Pause: P · Mute: M · Enter or click to kick off', FIELD.width / 2, 412);
  ctx.fillStyle = '#ffe14d';
  ctx.font = 'bold 17px sans-serif';
  ctx.fillText('Press ENTER to play — or watch the AI demo', FIELD.width / 2, 452);
}

function drawFullTime(ctx, match) {
  ctx.fillStyle = 'rgba(8,10,18,0.62)';
  ctx.fillRect(0, 0, FIELD.width, FIELD.height);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 34px sans-serif';
  ctx.fillText('FULL TIME', FIELD.width / 2, 74);
  ctx.font = 'bold 30px sans-serif';
  ctx.fillText(`${SQUADS.home.name} ${match.score[0]} – ${match.score[1]} ${SQUADS.away.name}`, FIELD.width / 2, 116);
  const rows = statRows(match.stats);
  const hero = playerOfMatch(match.stats, match.players);
  ctx.font = '14px sans-serif';
  let y = 158;
  ctx.fillStyle = '#ffe14d';
  ctx.fillText('HAR', 330, y);
  ctx.fillText('EMB', 630, y);
  y += 24;
  for (const row of rows) {
    ctx.fillStyle = '#d8d8d8';
    ctx.fillText(row.label, FIELD.width / 2, y);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(String(row.home), 330, y);
    ctx.fillText(String(row.away), 630, y);
    y += 24;
  }
  if (hero) {
    ctx.fillStyle = '#ffe14d';
    ctx.font = 'bold 15px sans-serif';
    ctx.fillText(`Player of the match: ${hero.name} #${hero.number}`, FIELD.width / 2, y + 10);
  }
  if (match.score[0] === match.score[1]) {
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 17px sans-serif';
    ctx.fillText('Dead level — press S for a penalty shootout', FIELD.width / 2, y + 44);
  } else {
    ctx.fillStyle = '#ffffff';
    ctx.font = '15px sans-serif';
    ctx.fillText('Press R to watch the last goal again · Enter to play again', FIELD.width / 2, y + 44);
  }
}

function drawShootoutPanel(ctx, match) {
  const s = match.shootout;
  if (!s) return;
  ctx.fillStyle = 'rgba(8,10,18,0.6)';
  ctx.fillRect(0, 60, FIELD.width, 92);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffe14d';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText(s.suddenDeath ? 'SUDDEN DEATH' : `PENALTIES — ROUND ${Math.min(s.round + 1, 5)} OF 5`, FIELD.width / 2, 88);
  ctx.font = 'bold 22px sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(`${SQUADS.home.short} ${s.score[0]}  –  ${s.score[1]} ${SQUADS.away.short}`, FIELD.width / 2, 118);
  // Dots per team: one per kick taken, filled when scored.
  for (const team of [0, 1]) {
    const kicks = s.kicks.filter((k) => k.team === team);
    const cx = FIELD.width / 2 + (team === 0 ? -150 : 110);
    kicks.forEach((kick, i) => {
      ctx.beginPath();
      ctx.arc(cx + i * 18, 140, 6, 0, Math.PI * 2);
      ctx.fillStyle = kick.result === 'scored' ? '#7bc47f' : '#d65a4a';
      ctx.fill();
    });
  }
  if (s.phase === 'aim' && s.taker) {
    ctx.font = '14px sans-serif';
    ctx.fillStyle = '#ffffff';
    const humanTaker = match.humanTeam !== null && s.taker.team === match.humanTeam;
    ctx.fillText(
      humanTaker ? 'Aim with the mouse — SPACE or click to strike' : `${s.taker.name} steps up…`,
      FIELD.width / 2, 168,
    );
  }
  if (s.phase === 'banner' && s.lastResult) {
    const big = s.lastResult === 'scored' ? 'SCORED!' : s.lastResult === 'saved' ? 'SAVED!' : 'WIDE!';
    drawBanner(ctx, big, s.taker ? `${s.taker.name} #${s.taker.number}` : '');
  }
  if (s.winner !== null) {
    const name = s.winner === 0 ? SQUADS.home.name : SQUADS.away.name;
    drawBanner(ctx, `${name.toUpperCase()} WIN!`, 'Press Enter to play again');
  }
}

function drawReplayOverlay(ctx, player) {
  ctx.fillStyle = 'rgba(8,10,18,0.5)';
  ctx.fillRect(0, FIELD.height - 64, FIELD.width, 64);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffe14d';
  ctx.font = 'bold 16px sans-serif';
  ctx.fillText('◀ REPLAY ▶', FIELD.width / 2, FIELD.height - 44);
  ctx.fillStyle = '#ffffff';
  ctx.font = '13px sans-serif';
  ctx.fillText('Arrows scrub · SPACE pause · R / ESC back to the match', FIELD.width / 2, FIELD.height - 22);
  // Scrub bar.
  const frac = (player.at - player.start) / Math.max(1, player.end - player.start);
  ctx.fillStyle = 'rgba(255,255,255,0.25)';
  ctx.fillRect(120, FIELD.height - 12, FIELD.width - 240, 4);
  ctx.fillStyle = '#ffe14d';
  ctx.fillRect(120, FIELD.height - 12, (FIELD.width - 240) * frac, 4);
}

// The one entry point. screen is 'title', 'play', 'goal', 'fulltime',
// 'shootout' or 'replay'. ui carries the screen-specific bits.
export function drawMatch(renderer, match, ui) {
  const { ctx } = renderer;
  ctx.save();
  ctx.clearRect(0, 0, FIELD.width, FIELD.height);
  const excitement = match.phase === 'goal' ? 1 : 0;
  drawCrowd(ctx, match, excitement);
  drawPitch(ctx, renderer.texture);

  if (ui.screen === 'title') {
    drawPlayers(ctx, match);
    drawBall(ctx, match.ball);
    drawTitle(ctx, match, ui.tactic);
    ctx.restore();
    return;
  }

  if (ui.screen === 'replay' && ui.replayPlayer) {
    const frame = ui.replayPlayer.frozen.frames[ui.replayPlayer.at];
    const replayMatch = { ...match, humanTeam: null, ball: frame.ball };
    drawPlayers(ctx, replayMatch, frame.players.map((p) => ({
      ...p,
      team: p.team,
      name: match.players.find((q) => q.team === p.team && q.number === p.number)?.name || '',
      role: 'FW',
      slot: 0,
      stamina: 100,
    })));
    drawBall(ctx, frame.ball);
    drawScoreboard(ctx, { ...match, score: frame.score });
    drawReplayOverlay(ctx, ui.replayPlayer);
    ctx.restore();
    return;
  }

  drawPlayers(ctx, match);
  drawBall(ctx, match.ball);
  drawScoreboard(ctx, match);
  drawTicker(ctx, match);
  drawRain(ctx, renderer, match);

  if (ui.screen === 'play' || ui.screen === 'goal') {
    if (match.phase === 'goal' && match.scorer) {
      drawBanner(ctx, 'GOAL!', `${match.scorer.name} #${match.scorer.number} — ${match.score[0]}–${match.score[1]}`);
    } else if (ui.screen === 'play') {
      drawCharge(ctx, match, ui.mouse || { x: 880, y: 270 });
    }
  }
  if (ui.screen === 'fulltime') drawFullTime(ctx, match);
  if (ui.screen === 'shootout') drawShootoutPanel(ctx, match);
  ctx.restore();
}
