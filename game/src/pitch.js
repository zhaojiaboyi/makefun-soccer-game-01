// Backstreet Strikers — the pitch texture.
// The grass is pre-rendered once per match onto an offscreen canvas, so
// the main loop just blits it: mown stripes, speckle, worn patches at
// the goalmouths, the penalty spots and the centre, scuffs along the
// touchlines, and a soft vignette at the edges. Seeded per match, so
// one seed always plays on the same ground.

import { FIELD, GOAL } from './config.js';
import { makeRng } from './random.js';

export function makePitchTexture(seed) {
  const rng = makeRng(seed ^ 0x9e3779b9);
  const canvas = document.createElement('canvas');
  canvas.width = FIELD.width;
  canvas.height = FIELD.height;
  const ctx = canvas.getContext('2d');

  // Base green and mowing stripes.
  ctx.fillStyle = '#3d8b40';
  ctx.fillRect(0, 0, FIELD.width, FIELD.height);
  const stripeW = 80;
  for (let x = 0; x < FIELD.width; x += stripeW) {
    if ((x / stripeW) % 2 === 0) {
      ctx.fillStyle = '#35803a';
      ctx.fillRect(x, 0, stripeW, FIELD.height);
    }
  }

  // Speckle: thousands of tiny darker and lighter blades.
  for (let i = 0; i < 5200; i += 1) {
    const x = rng.range(0, FIELD.width);
    const y = rng.range(0, FIELD.height);
    ctx.fillStyle = rng.chance(0.5) ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.045)';
    ctx.fillRect(x, y, 2, 2);
  }

  // Worn patches: goalmouths, penalty spots, centre circle.
  const worn = [
    { x: 40, y: FIELD.height / 2, r: 74 },
    { x: FIELD.width - 40, y: FIELD.height / 2, r: 74 },
    { x: 150, y: FIELD.height / 2, r: 34 },
    { x: FIELD.width - 150, y: FIELD.height / 2, r: 34 },
    { x: FIELD.width / 2, y: FIELD.height / 2, r: 52 },
  ];
  for (const patch of worn) {
    const grad = ctx.createRadialGradient(patch.x, patch.y, 4, patch.x, patch.y, patch.r);
    grad.addColorStop(0, 'rgba(190,170,90,0.30)');
    grad.addColorStop(1, 'rgba(190,170,90,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(patch.x, patch.y, patch.r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Touchline scuffs: short pale dashes along the top and bottom edges.
  ctx.strokeStyle = 'rgba(255,255,255,0.10)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 46; i += 1) {
    const x = rng.range(20, FIELD.width - 20);
    const y = rng.chance(0.5) ? rng.range(6, 26) : rng.range(FIELD.height - 26, FIELD.height - 6);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + rng.range(-22, 22), y + rng.range(-4, 4));
    ctx.stroke();
  }

  // Edge vignette: the corners fall away into the crowd.
  const vig = ctx.createRadialGradient(
    FIELD.width / 2, FIELD.height / 2, FIELD.height * 0.42,
    FIELD.width / 2, FIELD.height / 2, FIELD.width * 0.62,
  );
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(0,0,0,0.28)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, FIELD.width, FIELD.height);

  return canvas;
}
