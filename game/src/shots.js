// Staged scenes: one frozen moment per shot, chosen by seed. The kit
// asks for a scene with ?shot=<name>&seed=<n> and waits for
// window.__shotReady, so a scene must be fully deterministic for its
// seed. The match clock counts DOWN from 7200 (two minutes at 60 steps
// a second), so "26 seconds in" is clock <= 7200 - 26 * 60.
import { createMatch, stepMatch, startShootout } from './match.js';
import { createInput, endInputStep } from './input.js';

export const STAGES = [
  { name: 'title', query: '?shot=title&seed=1', until: () => true, screen: 'title' },
  { name: 'kickoff', query: '?shot=kickoff&seed=1', until: () => true, screen: 'play' },
  { name: 'play', query: '?shot=play&seed=1', until: (m) => m.clock <= 7200 - 26 * 60, screen: 'play' },
  { name: 'goal', query: '?shot=goal&seed=1', until: (m) => m.phase === 'goal', screen: 'goal' },
  { name: 'fulltime', query: '?shot=fulltime&seed=1', until: (m) => m.phase === 'fulltime', screen: 'fulltime' },
  // A draw ends at full time; the shootout is started explicitly, then
  // stepped until two kicks are taken so the panel has something to show.
  { name: 'shootout', query: '?shot=shootout&seed=2', until: (m) => m.phase === 'fulltime', screen: 'shootout' },
  { name: 'replay', query: '?shot=replay&seed=1', until: (m) => m.phase === 'goal', screen: 'replay' },
];

// Step a fresh AI-vs-AI match until the stage's moment arrives, then
// hand the match back with the screen to draw. The goal phase freezes
// the replay ring as the goal goes in, so the replay scene is ready to
// watch without any extra setup.
export function stageScene(name, seed) {
  const stage = STAGES.find((s) => s.name === name) || STAGES[0];
  const match = createMatch(seed, { humanTeam: null });
  const input = createInput();
  let steps = 0;
  while (!stage.until(match) && steps < 20000) {
    stepMatch(match, input);
    endInputStep(input);
    steps += 1;
  }
  let screen = stage.screen;
  if (stage.name === 'shootout') {
    if (match.score[0] === match.score[1]) {
      startShootout(match);
      let guard = 0;
      while (match.shootout && match.shootout.kicks.length < 2 && guard < 5000) {
        stepMatch(match, input);
        endInputStep(input);
        guard += 1;
      }
    } else {
      // This seed did not end level: show the full-time table instead
      // of a shootout panel with nothing in it.
      screen = 'fulltime';
    }
  }
  return { match, screen };
}
