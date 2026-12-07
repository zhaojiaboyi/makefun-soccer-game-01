// Backstreet Strikers — bootstrap and screens.
// Owns the canvas, the game loop and the screens: title (with an AI
// demo playing behind it), play, goal, full time, shootout and replay.
// The match does the rules; this file does the chrome around them:
// input wiring, the fixed-step loop, sounds from match events, and the
// staged screenshot scenes (?shot=...) that render once and announce
// window.__shotReady.

import { FIELD, EVENTS, STEPS_PER_SECOND } from './config.js';
import { createMatch, stepMatch, startShootout, matchOver, humanPlayer } from './match.js';
import { createRenderer, drawMatch } from './render.js';
import { createInput, attachInput, press, clicked, takeTactic, held, endInputStep } from './input.js';
import {
  createAudio, audioThump, audioWhistle, audioCheer, audioHorn,
  audioSetMuted, audioUnlock,
} from './audio.js';
import { stageScene } from './shots.js';
import { createReplayPlayer, stepReplayPlayer, scrubReplayPlayer } from './replay.js';
import { shootoutOver } from './shootout.js';

const canvas = document.getElementById('game');
canvas.width = FIELD.width;
canvas.height = FIELD.height;

const params = new URLSearchParams(window.location.search);
const seedParam = Number.parseInt(params.get('seed') || '20261207', 10);
const seed = Number.isFinite(seedParam) ? seedParam : 20261207;

const input = createInput();
attachInput(input, canvas);
const audio = createAudio();

function playEventSounds(events) {
  for (const event of events) {
    if (event.type === EVENTS.GOAL) audioCheer(audio, 1.6);
    else if (event.type === EVENTS.SAVE) audioCheer(audio, 1.1);
    else if (event.type === EVENTS.KICKOFF) audioWhistle(audio, 1);
    else if (event.type === EVENTS.FULL_TIME) {
      audioWhistle(audio, 2);
      audioHorn(audio);
    } else if (event.type === EVENTS.SHOOTOUT_WIN) audioCheer(audio, 2);
    else if (event.type === EVENTS.TACKLE) audioThump(audio);
  }
}

function shootoutInput() {
  const dive = held(input, 'left') ? -1 : held(input, 'right') ? 1 : 0;
  return {
    aim: { x: input.mouse.x, y: input.mouse.y },
    strike: press(input, 'shoot') || clicked(input),
    dive,
  };
}

// --- Staged screenshot mode: render one scene and stop. --------------
const shotName = params.get('shot');
if (shotName) {
  const staged = stageScene(shotName, seed);
  const renderer = createRenderer(canvas, staged.match.seed);
  drawMatch(renderer, staged.match, {
    screen: staged.screen,
    tactic: staged.tactic,
    replayPlayer: staged.replayPlayer,
    mouse: input.mouse,
  });
  window.__shotReady = true;
} else {
  runGame();
}

function runGame() {
  let screen = 'title';
  let tactic = 'balanced';
  let match = createMatch(seed, { humanTeam: null }); // demo behind the title
  let renderer = createRenderer(canvas, seed);
  let replayPlayer = null;
  let lastTime = performance.now();
  let accumulator = 0;

  function startRealMatch() {
    audioUnlock(audio);
    match = createMatch(Date.now() % 100000, { humanTeam: 0, homeTactic: tactic });
    renderer = createRenderer(canvas, match.seed);
    screen = 'play';
    replayPlayer = null;
  }

  function openReplay() {
    if (!match.replayRing.frozen) return false;
    replayPlayer = createReplayPlayer(match.replayRing.frozen);
    screen = 'replay';
    return true;
  }

  function closeReplay() {
    replayPlayer = null;
    screen = match.phase === 'fulltime' ? 'fulltime' : 'play';
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - lastTime) / 1000);
    lastTime = now;

    // Global keys, whatever the screen.
    if (press(input, 'mute')) {
      audioSetMuted(audio, !audio.muted);
    }
    const picked = takeTactic(input);
    if (picked && screen === 'title') tactic = picked;

    if (screen === 'title') {
      // The demo match plays itself behind the title screen.
      stepMatch(match, input);
      playEventSounds(match.events);
      if (match.phase === 'fulltime') {
        match = createMatch(match.seed + 1, { humanTeam: null });
      }
      if (press(input, 'shoot') || clicked(input)) startRealMatch();
    } else if (screen === 'replay' && replayPlayer) {
      if (press(input, 'back') || press(input, 'replay')) {
        closeReplay();
      } else if (press(input, 'shoot')) {
        replayPlayer.paused = !replayPlayer.paused;
      } else {
        if (held(input, 'left')) scrubReplayPlayer(replayPlayer, -2);
        if (held(input, 'right')) scrubReplayPlayer(replayPlayer, 2);
        stepReplayPlayer(replayPlayer);
      }
    } else if (screen === 'play' || screen === 'goal' || screen === 'fulltime' || screen === 'shootout') {
      if (press(input, 'pause')) {
        match.paused = !match.paused;
      }
      if (!match.paused) {
        accumulator += dt;
        const stepSeconds = 1 / STEPS_PER_SECOND;
        let steps = 0;
        while (accumulator >= stepSeconds && steps < 3) {
          accumulator -= stepSeconds;
          steps += 1;
          if (match.phase === 'shootout') {
            stepMatch(match, shootoutInput());
          } else {
            stepMatch(match, input);
          }
          playEventSounds(match.events);
          if (match.phase === 'fulltime' && screen !== 'fulltime' && screen !== 'shootout') {
            screen = 'fulltime';
          }
          if (match.phase === 'shootout' && screen !== 'shootout') {
            screen = 'shootout';
          }
          if (match.phase === 'goal') screen = 'goal';
          else if (match.phase === 'play' && screen === 'goal') screen = 'play';
          if (match.phase === 'play' && screen === 'fulltime') screen = 'play';
        }
        if (steps === 3) accumulator = 0;
      }
      // Screen-level keys.
      if (screen === 'fulltime') {
        if (match.score[0] === match.score[1] && press(input, 'shootout')) {
          startShootout(match);
          screen = 'shootout';
        } else if (press(input, 'replay')) {
          openReplay();
        } else if (press(input, 'shoot') || clicked(input)) {
          startRealMatch();
        }
      } else if (screen === 'play' || screen === 'goal') {
        if (press(input, 'replay') && match.replayRing.frozen) {
          openReplay();
        }
      } else if (screen === 'shootout' && match.shootout && shootoutOver(match.shootout)) {
        if (press(input, 'shoot') || clicked(input)) startRealMatch();
      }
    }

    drawMatch(renderer, match, {
      screen,
      tactic,
      replayPlayer,
      mouse: input.mouse,
    });
    endInputStep(input);
  }

  requestAnimationFrame(frame);
}
