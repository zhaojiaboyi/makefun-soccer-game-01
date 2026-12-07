// Backstreet Strikers — sound, all synthesised.
// No audio files: every sound is a few oscillators and a noise buffer
// through the Web Audio API. The context is created lazily on the first
// user gesture (browsers forbid audio before one), and M toggles mute.
// The crowd bed is a looped noise buffer whose gain rises after a goal.

export function createAudio() {
  return {
    ctx: null,
    master: null,
    crowdGain: null,
    crowdSource: null,
    muted: false,
  };
}

function ensure(audio) {
  if (audio.ctx) {
    if (audio.ctx.state === 'suspended') audio.ctx.resume();
    return true;
  }
  const Ctor = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
  if (!Ctor) return false;
  try {
    audio.ctx = new Ctor();
    audio.master = audio.ctx.createGain();
    audio.master.gain.value = audio.muted ? 0 : 0.5;
    audio.master.connect(audio.ctx.destination);
    startCrowd(audio);
  } catch (err) {
    audio.ctx = null;
    return false;
  }
  return true;
}

function startCrowd(audio) {
  const len = audio.ctx.sampleRate * 2;
  const buffer = audio.ctx.createBuffer(1, len, audio.ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i += 1) {
    data[i] = (Math.random() * 2 - 1) * 0.5;
  }
  const source = audio.ctx.createBufferSource();
  source.buffer = buffer;
  source.loop = true;
  const filter = audio.ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 420;
  audio.crowdGain = audio.ctx.createGain();
  audio.crowdGain.gain.value = 0.05;
  source.connect(filter);
  filter.connect(audio.crowdGain);
  audio.crowdGain.connect(audio.master);
  source.start();
  audio.crowdSource = source;
}

function tone(audio, freq, dur, type, vol, when = 0) {
  if (!audio.ctx) return;
  const t0 = audio.ctx.currentTime + when;
  const osc = audio.ctx.createOscillator();
  const gain = audio.ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  gain.gain.setValueAtTime(vol, t0);
  gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  osc.connect(gain);
  gain.connect(audio.master);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

function noiseBurst(audio, dur, vol, filterFreq) {
  if (!audio.ctx) return;
  const len = Math.floor(audio.ctx.sampleRate * dur);
  const buffer = audio.ctx.createBuffer(1, len, audio.ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i += 1) {
    data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  }
  const source = audio.ctx.createBufferSource();
  source.buffer = buffer;
  const filter = audio.ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = filterFreq;
  const gain = audio.ctx.createGain();
  gain.gain.value = vol;
  source.connect(filter);
  filter.connect(gain);
  gain.connect(audio.master);
  source.start();
}

// A boot hitting the ball.
export function audioThump(audio) {
  if (!ensure(audio)) return;
  tone(audio, 140, 0.09, 'sine', 0.5);
  noiseBurst(audio, 0.06, 0.25, 900);
}

// The referee's whistle: one blast, or two for full time.
export function audioWhistle(audio, blasts = 1) {
  if (!ensure(audio)) return;
  for (let i = 0; i < blasts; i += 1) {
    tone(audio, 2350, 0.32, 'square', 0.12, i * 0.45);
    tone(audio, 2450, 0.32, 'square', 0.08, i * 0.45);
  }
}

// The crowd going up. Intensity 1 is a ripple, 2 is bedlam.
export function audioCheer(audio, intensity = 1) {
  if (!ensure(audio)) return;
  noiseBurst(audio, 0.9 * intensity, 0.35 * intensity, 1400);
  if (audio.crowdGain) {
    audio.crowdGain.gain.setTargetAtTime(0.05 + 0.14 * intensity, audio.ctx.currentTime, 0.2);
    audio.crowdGain.gain.setTargetAtTime(0.05, audio.ctx.currentTime + 1.6, 1.2);
  }
}

// The full-time horn.
export function audioHorn(audio) {
  if (!ensure(audio)) return;
  tone(audio, 220, 0.7, 'sawtooth', 0.16);
  tone(audio, 277, 0.7, 'sawtooth', 0.12);
}

export function audioSetMuted(audio, muted) {
  audio.muted = muted;
  if (audio.master) audio.master.gain.value = muted ? 0 : 0.5;
}

export function audioUnlock(audio) {
  ensure(audio);
}
