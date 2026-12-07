// Backstreet Strikers — shared constants.
// 5-a-side top-down soccer: Harbor Blues (home, left) vs Ember Reds (away, right).
// One match is 120 seconds at 60 fixed steps a second.

export const FIELD = { width: 960, height: 540 };

export const GOAL = {
  depth: 26, // how far the goal box sticks out past each end line
  mouth: 150, // height of the goal mouth, centred on the pitch
  post: 5, // post radius, for collision and for shootout corners
};

export const MATCH_SECONDS = 120;
export const STEPS_PER_SECOND = 60;
export const TOTAL_STEPS = MATCH_SECONDS * STEPS_PER_SECOND;

export const BALL = {
  radius: 7,
  // Base rolling friction per step; weather multiplies it.
  friction: 0.985,
  // A lifted ball (clearance, rising shot) falls back with this gravity.
  gravity: 0.22,
  maxSpeed: 17,
};

export const PLAYER = {
  radius: 13,
  walkSpeed: 2.6,
  sprintSpeed: 4.1,
  // Sprinting drains stamina; standing still or walking restores it.
  staminaMax: 100,
  staminaDrain: 0.55,
  staminaRegen: 0.35,
  // Carrying the ball slows a player down a little.
  dribbleFactor: 0.92,
  // How close the ball must be to count as trapped.
  trapRadius: 20,
  tackleRadius: 30,
  passLead: 26,
};

export const KEEPER = {
  // How far off the goal line a keeper stands, as a fraction of the box.
  lineFraction: 0.42,
  diveSpeed: 6.4,
  diveReach: 46,
  // Probability the keeper reads a shot's corner correctly.
  readChance: 0.45,
};

// How often the AI rethinks what it is doing, in steps.
export const RETHINK_STEPS = 15;

// Goal celebration length, in steps, before the next kickoff.
export const GOAL_CELEBRATION_STEPS = 150;

// Penalty shootout.
export const SHOOTOUT = {
  rounds: 5,
  // Steps the human has to aim before the kick is auto-picked.
  aimTimeoutSteps: 360,
  // Corners sit this far out from the post (ball radius + post radius).
  cornerOut: 40,
  // How far the AI keeper's dive can be off.
  diveError: 30,
};

// Commentary ticker: one line at a time, about this long each.
export const TICKER_SECONDS = 4.2;

// Replay: a ring of snapshots, this many seconds long, one per step.
export const REPLAY_SECONDS = 8;
export const REPLAY_LEAD_IN_SECONDS = 6;
export const REPLAY_TAIL_SECONDS = 1.5;

// Weather presets. friction multiplies the ball's per-step friction,
// wind pushes the ball every step, shootRange scales how far out the AI
// is willing to shoot from in the rain.
export const WEATHER = {
  clear: {
    label: 'Clear',
    friction: 1.0,
    windX: 0,
    windY: 0,
    shootRange: 1.0,
    rain: false,
  },
  rain: {
    label: 'Rain',
    // The ball dies a little quicker in the wet, but it still travels:
    // this multiplies the base rolling friction, so 0.96 keeps a shot
    // alive across the pitch where a much smaller number would kill it
    // three steps out of the boot.
    friction: 0.96,
    windX: 0,
    windY: 0,
    shootRange: 0.97,
    rain: true,
  },
  wind: {
    label: 'Windy',
    friction: 0.99,
    windX: 0.05,
    windY: -0.02,
    shootRange: 1.0,
    rain: false,
  },
};

// The weather of a match is fixed by its seed, so the same seed always
// plays under the same sky. The wind blows from either end, by seed:
// a fixed direction would hand one side a permanent advantage, so
// half the windy matches blow the other way.
export function weatherForSeed(seed) {
  const ids = ['clear', 'rain', 'wind'];
  const id = ids[Math.abs(seed) % ids.length];
  const weather = { id, ...WEATHER[id] };
  if (id === 'wind') {
    const dir = Math.abs(seed) % 2 === 0 ? 1 : -1;
    weather.windX = WEATHER.wind.windX * dir;
    weather.windY = WEATHER.wind.windY * dir;
  }
  return weather;
}

// Event names the match loop emits for the ticker, the stats and the
// sound effects. Kept in one place so render and main never invent
// their own spellings.
export const EVENTS = {
  KICKOFF: 'kickoff',
  GOAL: 'goal',
  SAVE: 'save',
  TACKLE: 'tackle',
  WIDE: 'wide',
  CLEARANCE: 'clearance',
  PASS: 'pass',
  FULL_TIME: 'fulltime',
  SHOOTOUT_KICK: 'shootout-kick',
  SHOOTOUT_SAVE: 'shootout-save',
  SHOOTOUT_WIN: 'shootout-win',
  REPLAY: 'replay',
};
