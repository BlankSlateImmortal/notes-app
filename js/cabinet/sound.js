// The cabinet's sound kit (plan 5.1). Every sound is synthesised with Web Audio: nothing to download or cache, so it works
// offline, and each one is shaped to the motion it goes with. Quiet by default.
//   tick    paper riffle as the pointer passes a folder (rate-limited, so a sweep becomes a riffle, never a machine gun)
//   lift    a folder pulled up: a rising paper swish over a soft low thump
//   drop    the same, falling, as it goes back into the stack
//   whoosh  the zoom into a vault (700 ms); whoosh(true) is the way back
//   drawer  the drawer rolling out on its runners (the opening, only once sound is unlocked)
// Plan 0.5: nothing plays before the first tap or key press (browsers block it anyway, and the first opening is silent by
// design). Nothing plays while the tab is hidden, or when muted (setting 'sound', toggled by the home's mute button, 5.2).
import { getSetting, setSetting } from '../store.js';

const VOLUME = 0.32; // master level: quiet
let ctx = null;
let master = null;
let muted = false;
let lastTick = 0;
let noiseBuf = null;

/** Resolves once the saved on/off choice has been read. */
export const loaded = getSetting('sound', true).then((on) => { muted = on === false; }).catch(() => {});

/** Sound on/off (remembered on this device). */
export const isMuted = () => muted;
export async function setMuted(m) { muted = !!m; await setSetting('sound', !muted); }

// Build the graph lazily on the first user gesture: soft compressor, a gentle top-end roll-off, then the master level.
function unlock() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume().catch(() => {}); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = buildChain(ctx, ctx.destination);
}
function buildChain(c, out) {
  const comp = c.createDynamicsCompressor();
  comp.threshold.value = -18; comp.ratio.value = 3; comp.attack.value = 0.003; comp.release.value = 0.12;
  const tone = c.createBiquadFilter(); tone.type = 'lowpass'; tone.frequency.value = 9000;
  const gain = c.createGain(); gain.gain.value = VOLUME;
  comp.connect(tone); tone.connect(gain); gain.connect(out);
  return comp;
}
['pointerdown', 'keydown', 'touchstart'].forEach((ev) => addEventListener(ev, unlock, { capture: true, passive: true }));

const canPlay = () => ctx && ctx.state === 'running' && !muted && !document.hidden;

function noise(c) {
  if (noiseBuf && noiseBuf.sampleRate === c.sampleRate) return noiseBuf;
  const len = Math.floor(c.sampleRate * 1.5);
  const b = c.createBuffer(1, len, c.sampleRate);
  const d = b.getChannelData(0);
  let pink = 0;
  for (let i = 0; i < len; i++) { pink = 0.97 * pink + 0.03 * (Math.random() * 2 - 1) * 6; d[i] = (Math.random() * 2 - 1) * 0.55 + pink * 0.45; }
  noiseBuf = b;
  return b;
}
// A noise source through a filter and an envelope, into `dest`. Returns the nodes so callers can sweep them.
function noiseVoice(c, dest, t, { type = 'bandpass', freq = 2000, q = 1, gain = 0.5, offset = Math.random() }) {
  const src = c.createBufferSource(); src.buffer = noise(c);
  const f = c.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
  const g = c.createGain(); g.gain.setValueAtTime(0, t);
  src.connect(f); f.connect(g); g.connect(dest);
  src.start(t, offset * 0.5);
  return { src, f, g, peak: gain };
}
function thump(c, dest, t, { from = 150, to = 70, dur = 0.12, gain = 0.5 }) {
  const o = c.createOscillator(); o.type = 'sine';
  o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(to, t + dur);
  const g = c.createGain(); g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(gain, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
  o.connect(g); g.connect(dest); o.start(t); o.stop(t + dur + 0.02);
}

// ---- the sounds, as functions of (context, destination, start time) so they can also be rendered offline for checking ----
export const SYNTH = {
  tick(c, dest, t) {
    const v = noiseVoice(c, dest, t, { freq: 3200 + Math.random() * 1800, q: 1.4, gain: 0.55 });
    v.g.gain.linearRampToValueAtTime(0.55, t + 0.002);
    v.g.gain.exponentialRampToValueAtTime(0.0005, t + 0.045);
    v.src.stop(t + 0.06);
    // the card edge: a tiny, slightly pitched click under the hiss
    const o = c.createOscillator(); o.type = 'triangle'; o.frequency.value = 1700 + Math.random() * 500;
    const g = c.createGain(); g.gain.setValueAtTime(0.12, t); g.gain.exponentialRampToValueAtTime(0.0005, t + 0.012);
    o.connect(g); g.connect(dest); o.start(t); o.stop(t + 0.02);
  },
  lift(c, dest, t) {
    const v = noiseVoice(c, dest, t, { freq: 700, q: 0.9, gain: 0.7 });
    v.f.frequency.exponentialRampToValueAtTime(2600, t + 0.24);
    v.g.gain.linearRampToValueAtTime(0.7, t + 0.05);
    v.g.gain.exponentialRampToValueAtTime(0.0005, t + 0.32);
    v.src.stop(t + 0.36);
    thump(c, dest, t, { from: 170, to: 95, dur: 0.14, gain: 0.45 });
  },
  drop(c, dest, t) {
    const v = noiseVoice(c, dest, t, { freq: 2200, q: 0.9, gain: 0.55 });
    v.f.frequency.exponentialRampToValueAtTime(650, t + 0.22);
    v.g.gain.linearRampToValueAtTime(0.55, t + 0.04);
    v.g.gain.exponentialRampToValueAtTime(0.0005, t + 0.26);
    v.src.stop(t + 0.3);
    thump(c, dest, t + 0.2, { from: 120, to: 60, dur: 0.16, gain: 0.5 }); // it lands in the drawer
  },
  whoosh(c, dest, t, back = false) {
    const dur = back ? 0.6 : 0.7;
    const v = noiseVoice(c, dest, t, { type: 'lowpass', freq: back ? 2800 : 380, q: 2.2, gain: 0.75 });
    const pan = c.createStereoPanner ? c.createStereoPanner() : null;
    if (pan) { v.g.disconnect(); v.g.connect(pan); pan.connect(dest); pan.pan.setValueAtTime(back ? 0.25 : -0.25, t); pan.pan.linearRampToValueAtTime(back ? -0.15 : 0.15, t + dur); }
    // a swell that peaks just past the middle, matching the zoom's ease-in-out
    v.f.frequency.exponentialRampToValueAtTime(back ? 1400 : 3000, t + dur * 0.55);
    v.f.frequency.exponentialRampToValueAtTime(back ? 300 : 700, t + dur);
    v.g.gain.linearRampToValueAtTime(0.75, t + dur * 0.55);
    v.g.gain.exponentialRampToValueAtTime(0.0005, t + dur + 0.08);
    v.src.stop(t + dur + 0.12);
    thump(c, dest, t + (back ? dur - 0.12 : dur * 0.45), { from: back ? 110 : 75, to: back ? 55 : 45, dur: 0.35, gain: 0.3 });
  },
  drawer(c, dest, t) {
    const dur = 0.75;
    // the rumble of the runners: low noise, its level fluttered by a 32 Hz wobble (the ball bearings)
    const v = noiseVoice(c, dest, t, { type: 'lowpass', freq: 520, q: 0.8, gain: 0.6 });
    const lfo = c.createOscillator(); lfo.frequency.value = 32;
    const lg = c.createGain(); lg.gain.value = 0.18; lfo.connect(lg); lg.connect(v.g.gain);
    v.g.gain.linearRampToValueAtTime(0.42, t + 0.12);
    v.g.gain.setValueAtTime(0.42, t + dur - 0.2);
    v.g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
    lfo.start(t); lfo.stop(t + dur);
    v.src.stop(t + dur + 0.05);
    // a light metal tick as it reaches its stop
    const o = c.createOscillator(); o.type = 'triangle'; o.frequency.value = 2300;
    const g = c.createGain(); g.gain.setValueAtTime(0, t + dur - 0.12);
    g.gain.linearRampToValueAtTime(0.16, t + dur - 0.118); g.gain.exponentialRampToValueAtTime(0.0005, t + dur - 0.04);
    o.connect(g); g.connect(dest); o.start(t + dur - 0.12); o.stop(t + dur);
    thump(c, dest, t + dur - 0.12, { from: 140, to: 80, dur: 0.12, gain: 0.35 });
  },
};

function play(name, ...args) {
  if (!canPlay()) return;
  try { SYNTH[name](ctx, master, ctx.currentTime + 0.005, ...args); } catch { /* never let a sound break the page */ }
}
export const sound = {
  tick() {
    const now = performance.now();
    if (now - lastTick < 34) return; // a fast sweep riffles instead of rattling
    lastTick = now;
    play('tick');
  },
  lift: () => play('lift'),
  drop: () => play('drop'),
  whoosh: (back = false) => play('whoosh', back),
  drawer: () => play('drawer'),
};

/** Render a sound offline (for checking levels, or saving a preview). Resolves an AudioBuffer. */
export async function renderOffline(names, gap = 0.35, rate = 44100) {
  const list = Array.isArray(names) ? names : [names];
  const total = list.length * 1.1 + gap * list.length + 0.3;
  const c = new OfflineAudioContext(2, Math.ceil(total * rate), rate);
  const chain = buildChain(c, c.destination);
  let t = 0.05;
  for (const n of list) {
    const [name, arg] = n.split(':');
    SYNTH[name](c, chain, t, arg === 'back');
    t += (name === 'whoosh' || name === 'drawer' ? 0.85 : name === 'tick' ? 0.06 : 0.4) + gap;
  }
  return c.startRendering();
}
