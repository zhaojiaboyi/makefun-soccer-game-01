// Backstreet Strikers — keyboard and mouse input.
// One object holds the whole input state. Keys are tracked by code, so
// WASD and the arrows both move, and press() answers edge-triggered
// questions ("was this just pressed?") that the screens need — S to
// start a shootout, R to watch a replay, P to pause, M to mute, 1/2/3
// to pick a tactic. The mouse aims shots and shootout kicks; its
// position is kept in field coordinates, converted from the canvas.

export const KEYS = {
  up: ['ArrowUp', 'KeyW'],
  down: ['ArrowDown', 'KeyS'],
  left: ['ArrowLeft', 'KeyA'],
  right: ['ArrowRight', 'KeyD'],
  sprint: ['ShiftLeft', 'ShiftRight'],
  pass: ['KeyJ', 'KeyX'],
  shoot: ['KeyK', 'Enter'],
  tackle: ['KeyL'],
  pause: ['KeyP'],
  mute: ['KeyM'],
  shootout: ['KeyS'],
  replay: ['KeyR'],
  back: ['Escape'],
  tactic1: ['Digit1'],
  tactic2: ['Digit2'],
  tactic3: ['Digit3'],
};

// Codes the game swallows with preventDefault, so the page never scrolls
// or tabs away mid-match.
const GAME_CODES = new Set([
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Enter',
  'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyJ', 'KeyK', 'KeyL', 'KeyX',
  'KeyP', 'KeyM', 'KeyR', 'Digit1', 'Digit2', 'Digit3',
]);

export function createInput() {
  return {
    down: new Set(),
    pressed: new Set(),
    // The mouse starts aimed at the opponent's goal, so a keyboard-only
    // player can shoot before ever moving the mouse.
    mouse: { x: 880, y: 270, down: false, clicked: false },
  };
}

export function attachInput(input, canvas) {
  window.addEventListener('keydown', (event) => {
    if (GAME_CODES.has(event.code)) event.preventDefault();
    if (!event.repeat) input.pressed.add(event.code);
    input.down.add(event.code);
  });
  window.addEventListener('keyup', (event) => {
    input.down.delete(event.code);
  });
  window.addEventListener('blur', () => {
    input.down.clear();
    input.mouse.down = false;
  });
  canvas.addEventListener('mousemove', (event) => {
    const rect = canvas.getBoundingClientRect();
    input.mouse.x = ((event.clientX - rect.left) / rect.width) * 960;
    input.mouse.y = ((event.clientY - rect.top) / rect.height) * 540;
  });
  canvas.addEventListener('mousedown', (event) => {
    event.preventDefault();
    input.mouse.down = true;
    input.mouse.clicked = true;
    const rect = canvas.getBoundingClientRect();
    input.mouse.x = ((event.clientX - rect.left) / rect.width) * 960;
    input.mouse.y = ((event.clientY - rect.top) / rect.height) * 540;
  });
  window.addEventListener('mouseup', () => {
    input.mouse.down = false;
  });
}

// True while any of the codes for an action is held.
export function held(input, action) {
  return KEYS[action].some((code) => input.down.has(code));
}

// True only on the step the key went down. Clears after reading, so one
// press is one action even if the loop reads it twice.
export function press(input, action) {
  for (const code of KEYS[action]) {
    if (input.pressed.has(code)) {
      input.pressed.delete(code);
      return true;
    }
  }
  return false;
}

// True once when the mouse was clicked. Clears after reading.
export function clicked(input) {
  if (input.mouse.clicked) {
    input.mouse.clicked = false;
    return true;
  }
  return false;
}

// Which tactic did the player just pick with 1, 2 or 3? Null when none.
export function takeTactic(input) {
  if (press(input, 'tactic1')) return 'balanced';
  if (press(input, 'tactic2')) return 'press';
  if (press(input, 'tactic3')) return 'counter';
  return null;
}

// Movement vector from the held keys, as a unit-ish direction.
export function moveVector(input) {
  let x = 0;
  let y = 0;
  if (held(input, 'left')) x -= 1;
  if (held(input, 'right')) x += 1;
  if (held(input, 'up')) y -= 1;
  if (held(input, 'down')) y += 1;
  return { x, y };
}

export function endInputStep(input) {
  input.pressed.clear();
  input.mouse.clicked = false;
}
