// Folder physics for the rendered cabinet (plan 2.2). Each folder has three springs:
//   lift  — rises along its own up vector (cabinet units)
//   lean  — tips about its bottom edge (radians; + = top away from the viewer, - = toward)
//   shift — slides in depth (cabinet units; + = deeper, - = toward the viewer)
// The hovered folder rises and tips back a touch; folders in front of it lean toward the viewer and part, folders behind lean
// away, both fading with distance. A fast sweep across the tabs sends a flick through the stack ahead of the pointer.
// `apply(i, state)` is called for every folder on every frame while anything moves; the loop sleeps when all are at rest.
const DEG = Math.PI / 180;
export const TUNE = {
  lift: 0.065, hoverLean: 2 * DEG,
  frontLean: -4.5 * DEG, backLean: 3 * DEG, part: 0.016, falloff: 0.55,
  k: { lift: 260, lean: 180, shift: 220 }, // stiffness
  c: { lift: 23, lean: 12.5, shift: 21 }, // damping (lean is the bounciest: ζ ≈ 0.47)
  sweep: { minSpeed: 7, maxKick: 1.5, reach: 3, delay: 45 }, // folders/s, rad/s, folders, ms per folder
  // 3.1 pull-up: the folder rises out of the drawer, comes toward the viewer and tips back to face the camera.
  pull: { lift: 0.5, lean: 16 * DEG, shift: -0.34, k: 150, c: 19 },
};
const EPS = { x: 0.0002, v: 0.002 };

export function createStack(apply) {
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  let S = [];
  let hover = null;
  let pulled = null;
  let raf = 0;
  let last = 0;
  let lastHoverAt = 0;
  const timers = new Set();

  const fresh = () => ({ lift: 0, lean: 0, shift: 0, vLift: 0, vLean: 0, vShift: 0 });
  function target(i) {
    if (pulled != null) return i === pulled ? [TUNE.pull.lift, TUNE.pull.lean, TUNE.pull.shiftFor ? TUNE.pull.shiftFor(i) : TUNE.pull.shift] : [0, 0, 0];
    if (hover == null) return [0, 0, 0];
    const d = i - hover; // folders are indexed back (0) to front (n-1)
    if (d === 0) return [TUNE.lift, TUNE.hoverLean, 0];
    const f = TUNE.falloff ** (Math.abs(d) - 1);
    return d > 0 ? [0, TUNE.frontLean * f, -TUNE.part * f] : [0, TUNE.backLean * f, TUNE.part * f];
  }
  function spring(s, key, vKey, goal, k, c, dt) {
    const a = k * (goal - s[key]) - c * s[vKey];
    s[vKey] += a * dt;
    s[key] += s[vKey] * dt;
    if (Math.abs(goal - s[key]) < EPS.x && Math.abs(s[vKey]) < EPS.v) { s[key] = goal; s[vKey] = 0; return false; }
    return true;
  }
  function step(t) {
    raf = 0;
    const dt = Math.min(1 / 30, Math.max(1 / 240, (t - last) / 1000 || 1 / 60));
    last = t;
    let moving = false;
    S.forEach((s, i) => {
      const [gl, ga, gs] = target(i);
      if (reduce) {
        Object.assign(s, { lift: gl, lean: ga, shift: gs, vLift: 0, vLean: 0, vShift: 0 });
      } else if (i === pulled || s.pulling) {
        // The pull (and the drop back) is one slower, softer spring on all three, so the folder travels as one piece.
        const { k, c } = TUNE.pull;
        let m = spring(s, 'lift', 'vLift', gl, k, c, dt);
        m = spring(s, 'lean', 'vLean', ga, k, c, dt) | m;
        m = spring(s, 'shift', 'vShift', gs, k, c, dt) | m;
        if (!m && i !== pulled) s.pulling = false;
        moving = m | moving;
      } else {
        moving = spring(s, 'lift', 'vLift', gl, TUNE.k.lift, TUNE.c.lift, dt) | moving;
        moving = spring(s, 'lean', 'vLean', ga, TUNE.k.lean, TUNE.c.lean, dt) | moving;
        moving = spring(s, 'shift', 'vShift', gs, TUNE.k.shift, TUNE.c.shift, dt) | moving;
      }
      apply(i, s);
    });
    if (moving) raf = requestAnimationFrame(step);
  }
  function start() {
    if (raf) return;
    last = performance.now();
    raf = requestAnimationFrame(step);
  }
  // A quick sweep flicks the folders just past the new one in the direction of travel, one after another.
  function ripple(from, to, now) {
    const dtS = Math.max(0.016, (now - lastHoverAt) / 1000);
    const speed = Math.abs(to - from) / dtS;
    if (reduce || speed < TUNE.sweep.minSpeed) return;
    const fwd = to > from; // moving toward the viewer pushes the folders in front forward
    const kick = TUNE.sweep.maxKick * Math.min(1, speed / 30);
    for (let k = 1; k <= TUNE.sweep.reach; k++) {
      const j = fwd ? to + k : to - k;
      if (j < 0 || j >= S.length) break;
      const id = setTimeout(() => {
        timers.delete(id);
        if (!S[j]) return;
        S[j].vLean += (fwd ? -1 : 1) * kick * 0.6 ** (k - 1);
        start();
      }, TUNE.sweep.delay * k);
      timers.add(id);
    }
  }

  return {
    /** Set the number of folders (keeps the motion of the ones that stay). */
    resize(n) { S = Array.from({ length: n }, (_, i) => S[i] || fresh()); if (hover != null && hover >= n) hover = null; start(); },
    /** Point at folder i, or null for none. */
    setHover(i) {
      if (i === hover) return;
      const now = performance.now();
      if (hover != null && i != null) ripple(hover, i, now);
      hover = i;
      lastHoverAt = now;
      start();
    },
    get hover() { return hover; },
    /** Pull folder i up out of the stack (3.1), or null to drop it back. Pointing is ignored while one is pulled. */
    setPulled(i, { instant = false } = {}) {
      if (i === pulled) return;
      if (pulled != null && S[pulled]) S[pulled].pulling = true; // drops back on the pull spring
      pulled = i;
      if (i != null) {
        hover = null;
        if (S[i]) {
          S[i].pulling = true;
          if (instant) { // 4.2: start already pulled up (under the veil), at rest
            const [l, a, sh] = target(i);
            Object.assign(S[i], { lift: l, lean: a, shift: sh, vLift: 0, vLean: 0, vShift: 0 });
          }
        }
      }
      start();
    },
    get pulled() { return pulled; },
    state: (i) => S[i],
    destroy() { cancelAnimationFrame(raf); timers.forEach(clearTimeout); timers.clear(); },
  };
}
