// Flight routes between stars (board S2, plan 3.3). Pure: no DOM, so the geometry can be tested.
//
// route(A, B, stars, rand) builds the path of one flight. A star (or its name) in the way is passed over, under or on the
// nearer side at a varying distance; a clear run is a straight shot, an arc, an S-curve, a loop-the-loop or a hook. The path is
// always a smooth curve, checked against every other star's keep-out circle, then resampled to equal steps with a tangent.
// A star here is { id, name, cx, cy, size } in world pixels.

export const WORLD = { w: 4000, h: 2800 };

/** The sky's layout: Life in the middle, the others at the corners (board S2 v5, one star per screen). */
export const LAYOUT = {
  life: { cx: 2000, cy: 1400, size: 78 },
  youtube: { cx: 760, cy: 640, size: 104 },
  writing: { cx: 3320, cy: 600, size: 90 },
  business: { cx: 3260, cy: 2180, size: 82 },
  music: { cx: 2000, cy: 380, size: 84 },
  hobbies: { cx: 760, cy: 2160, size: 86 },
  school: { cx: 2000, cy: 2500, size: 70 },
};

export function route(A, B, stars, rand = Math.random) {
  const dx = B.cx - A.cx, dy = B.cy - A.cy, L = Math.hypot(dx, dy), ux = dx / L, uy = dy / L, nx = -uy, ny = ux;
  const loc = (x, y) => ({ x: A.cx + ux * x + nx * y, y: A.cy + uy * x + ny * y });
  const S = { x: A.cx, y: A.cy }, E = { x: B.cx, y: B.cy };
  const obst = stars.filter((d) => d.id !== A.id && d.id !== B.id).map((d) => ({ x: d.cx, y: d.cy + d.size * 0.25, r: d.size / 2 + 62, name: d.name }));
  const ok = (dn) => dn.every((p) => p.x > -200 && p.x < WORLD.w + 200 && p.y > -200 && p.y < WORLD.h + 200 && obst.every((o) => Math.hypot(p.x - o.x, p.y - o.y) >= o.r - 2));
  const crs = (pts, per) => {
    const P = [{ x: 2 * pts[0].x - pts[1].x, y: 2 * pts[0].y - pts[1].y }, ...pts, { x: 2 * pts[pts.length - 1].x - pts[pts.length - 2].x, y: 2 * pts[pts.length - 1].y - pts[pts.length - 2].y }];
    const out = [];
    for (let i = 1; i < P.length - 2; i++) {
      for (let k = 0; k < per; k++) {
        const t = k / per, t2 = t * t, t3 = t2 * t;
        const f = (a, b, c, d) => 0.5 * ((2 * b) + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
        out.push({ x: f(P[i - 1].x, P[i].x, P[i + 1].x, P[i + 2].x), y: f(P[i - 1].y, P[i].y, P[i + 1].y, P[i + 2].y) });
      }
    }
    out.push(pts[pts.length - 1]);
    return out;
  };
  const hits = [];
  obst.forEach((o) => {
    const t = (o.x - A.cx) * ux + (o.y - A.cy) * uy, d = (o.x - A.cx) * nx + (o.y - A.cy) * ny;
    if (t > -o.r * 0.3 && t < L + o.r * 0.3 && Math.abs(d) < o.r + 14) hits.push({ o, t, d });
  });
  hits.sort((a, b) => a.t - b.t);

  let dense = null, style = 'STRAIGHT SHOT';
  if (hits.length) {
    const modes = hits.map(() => { const r = rand(); return r < 0.4 ? 'over' : r < 0.8 ? 'under' : 'near'; });
    for (const flip of [false, true]) {
      const sides = hits.map((h, i) => {
        let s;
        if (modes[i] === 'near') s = Math.abs(h.d) < 10 ? (ny >= 0 ? -1 : 1) : -Math.sign(h.d);
        else if (Math.abs(ny) < 0.25) s = rand() < 0.5 ? -1 : 1;
        else s = modes[i] === 'over' ? -Math.sign(ny) : Math.sign(ny);
        return flip ? -s : s;
      });
      let extra = 28 + rand() * 50;
      for (let it = 0; it < 9 && !dense; it++) {
        const wps = hits.map((h, i) => ({ x: h.o.x + sides[i] * nx * (h.o.r + extra), y: h.o.y + sides[i] * ny * (h.o.r + extra) }));
        const dn = crs([S, ...wps, E], 30);
        if (ok(dn)) dense = dn;
        extra += 22;
      }
      if (dense) {
        style = hits.map((h, i) => (Math.abs(ny) < 0.25 ? 'AROUND ' : sides[i] * ny < 0 ? 'OVER ' : 'UNDER ') + h.o.name).join(' + ');
        break;
      }
    }
  } else {
    const s = rand() < 0.5 ? -1 : 1;
    const kinds = {
      'ARC': () => crs([S, loc(L * 0.5, s * L * (0.13 + rand() * 0.15)), E], 30),
      'S-CURVE': () => { const a = L * (0.12 + rand() * 0.08); return crs([S, loc(L * 0.33, s * a), loc(L * 0.67, -s * a), E], 30); },
      'LOOP-THE-LOOP': () => {
        const r = 50 + rand() * 30 + L * 0.035, x0 = L * (0.3 + rand() * 0.15), pts = [S, loc(x0 * 0.5, 0)];
        for (let k = 0; k <= 8; k++) { const f = (2 * Math.PI * k) / 8; pts.push(loc(x0 + r * Math.sin(f) + (k === 8 ? 6 : 0), s * r * (1 - Math.cos(f)))); }
        pts.push(loc(Math.min(L * 0.85, x0 + r * 2.2), 0), E);
        return crs(pts, 16);
      },
      'HOOK SHOT': () => crs([S, loc(L * 0.5, s * L * (0.22 + rand() * 0.1)), loc(L * 0.92, s * L * 0.07), E], 30),
      'STRAIGHT SHOT': () => [S, E],
    };
    const r = rand();
    const first = r < 0.3 ? 'ARC' : r < 0.55 ? 'S-CURVE' : r < 0.72 ? 'LOOP-THE-LOOP' : r < 0.9 ? 'HOOK SHOT' : 'STRAIGHT SHOT';
    for (const k of [first, 'ARC', 'STRAIGHT SHOT']) {
      const dn = kinds[k]();
      if (ok(dn)) { dense = dn; style = k; break; }
    }
  }
  if (!dense) dense = [S, E];

  const cum = [0];
  for (let i = 1; i < dense.length; i++) cum.push(cum[i - 1] + Math.hypot(dense[i].x - dense[i - 1].x, dense[i].y - dense[i - 1].y));
  const total = cum[cum.length - 1], N = 110, pts = [];
  let j = 1;
  for (let i = 0; i <= N; i++) {
    const target = (total * i) / N;
    while (j < cum.length - 1 && cum[j] < target) j++;
    const seg = cum[j] - cum[j - 1] || 1, f = (target - cum[j - 1]) / seg;
    pts.push({ x: dense[j - 1].x + (dense[j].x - dense[j - 1].x) * f, y: dense[j - 1].y + (dense[j].y - dense[j - 1].y) * f });
  }
  const tans = pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(N, i + 1)], l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    return { x: (b.x - a.x) / l, y: (b.y - a.y) / l };
  });
  return { pts, tans, total, N, via: hits.map((h) => h.o.name), style, A: A.id, B: B.id };
}

/** The point and heading at fraction f (0..1) of the route's length. */
export function at(rt, f) {
  const x = Math.min(1, Math.max(0, f)) * rt.N, i = Math.min(rt.N - 1, Math.floor(x)), k = x - i;
  const a = rt.pts[i], b = rt.pts[i + 1], ta = rt.tans[i], tb = rt.tans[i + 1];
  const tx = ta.x + (tb.x - ta.x) * k, ty = ta.y + (tb.y - ta.y) * k, l = Math.hypot(tx, ty) || 1;
  return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, tx: tx / l, ty: ty / l, angle: Math.atan2(ty, tx) };
}

/** Signed curvature (1/px) at fraction f, from the heading change over a short step. */
export function curvature(rt, f, step = 2) {
  const i = Math.min(rt.N - step, Math.max(step, Math.round(f * rt.N)));
  const a = Math.atan2(rt.tans[i - step].y, rt.tans[i - step].x), b = Math.atan2(rt.tans[i + step].y, rt.tans[i + step].x);
  let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
  return d / ((2 * step * rt.total) / rt.N);
}

/**
 * The flight's speed profile: speeds up over the first 20%, cruises to 60%, then eases off to about 12% of cruise speed
 * (it does not stop dead). `ease(t)` maps time fraction to path fraction, `speed(t)` is the speed 0..1, `timeAt(f)` inverts ease.
 */
export function flightEase() {
  const a = 0.2, b = 0.6, vEnd = 0.12, M = 120;
  const ss = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
  const v = (t) => (t < a ? ss(t / a) : t < b ? 1 : vEnd + (1 - vEnd) * ss((1 - t) / (1 - b)));
  const P = [0];
  for (let k = 1; k <= M; k++) P.push(P[k - 1] + v((k - 0.5) / M) / M);
  const Pn = P.map((p) => p / P[M]);
  const ease = (t) => { t = Math.min(1, Math.max(0, t)); const x = t * M, i = Math.min(M - 1, Math.floor(x)); return Pn[i] + (Pn[i + 1] - Pn[i]) * (x - i); };
  const timeAt = (f) => { let lo = 0, hi = M; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (Pn[m] < f) lo = m; else hi = m; } const span = Pn[hi] - Pn[lo] || 1e-9; return (lo + (f - Pn[lo]) / span) / M; };
  return { ease, speed: (t) => v(Math.min(1, Math.max(0, t))), timeAt };
}

/** Bank angle in degrees (-60..60) for a flight at speed v (0..1) over a bend: 60 * tanh(0.12 * v^2 * curvature * route length). */
export const bankOf = (rt, f, v) => 60 * Math.tanh(0.12 * v * v * curvature(rt, f) * rt.total);

/** The camera's world point and zoom at an overall warp time u (0..1): charge 0-.28, flight .28-.72, land .72-1. */
export const PHASE = { charge: 0.28, flightEnd: 0.72 };
