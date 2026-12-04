// Tests for the flight routes (plan 3.3 / 3.5). Made-up layout only.
//   node --test tests/route.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { route, at, curvature, flightEase, bankOf, LAYOUT, WORLD } from '../js/stars/route.js';

const NAMES = { life: 'LIFE', youtube: 'YOUTUBE', writing: 'WRITING', business: 'BUSINESS', hobbies: 'HOBBIES' };
const stars = Object.keys(NAMES).map((id) => ({ id, name: NAMES[id], ...LAYOUT[id] }));
const seeded = (seed) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

test('every flight starts at the source star and ends at the target', () => {
  for (const A of stars) for (const B of stars) {
    if (A === B) continue;
    const rt = route(A, B, stars, seeded(7));
    assert.deepEqual([rt.pts[0].x, rt.pts[0].y], [A.cx, A.cy]);
    assert.ok(Math.hypot(rt.pts[rt.N].x - B.cx, rt.pts[rt.N].y - B.cy) < 1e-6);
    assert.equal(rt.pts.length, rt.N + 1);
    assert.ok(rt.total >= Math.hypot(B.cx - A.cx, B.cy - A.cy) - 1);
  }
});

test('no route clips another star or leaves the world, over 400 random flights', () => {
  let clips = 0;
  for (let n = 0; n < 400; n++) {
    const rand = seeded(n + 1);
    const A = stars[Math.floor(rand() * stars.length)];
    let B = stars[Math.floor(rand() * stars.length)];
    if (B === A) B = stars[(stars.indexOf(A) + 1) % stars.length];
    const rt = route(A, B, stars, rand);
    stars.filter((s) => s !== A && s !== B).forEach((o) => {
      const r = o.size / 2 + 62 - 2;
      if (rt.pts.some((p) => Math.hypot(p.x - o.cx, p.y - (o.cy + o.size * 0.25)) < r)) clips++;
    });
    assert.ok(rt.pts.every((p) => p.x > -200 && p.x < WORLD.w + 200 && p.y > -200 && p.y < WORLD.h + 200));
  }
  assert.equal(clips, 0);
});

test('a star in the way bends the route round it and names it', () => {
  const yt = stars.find((s) => s.id === 'youtube'), bz = stars.find((s) => s.id === 'business');
  const rt = route(yt, bz, stars, seeded(3));
  assert.deepEqual(rt.via, ['LIFE']);
  assert.match(rt.style, /LIFE/);
});

test('at() interpolates the point and heading along the route', () => {
  const rt = route(stars[1], stars[2], stars, seeded(5));
  const a = at(rt, 0), b = at(rt, 1), m = at(rt, 0.5);
  assert.ok(Math.hypot(a.x - stars[1].cx, a.y - stars[1].cy) < 1e-6);
  assert.ok(Math.hypot(b.x - stars[2].cx, b.y - stars[2].cy) < 1e-6);
  assert.ok(Math.abs(Math.hypot(m.tx, m.ty) - 1) < 1e-9);
});

test('the speed profile starts at 0, ends at 1, never goes backwards, and eases off at the end', () => {
  const e = flightEase();
  assert.equal(e.ease(0), 0);
  assert.ok(Math.abs(e.ease(1) - 1) < 1e-9);
  let prev = 0;
  for (let t = 0; t <= 1.0001; t += 0.01) { const p = e.ease(t); assert.ok(p >= prev - 1e-12); prev = p; }
  assert.ok(e.speed(0.5) > 0.99);
  assert.ok(e.speed(1) < 0.15 && e.speed(1) > 0.1);
  assert.ok(e.ease(0.65) < 0.9); // about 85% is flown in the last third: the slow arrival
  for (const f of [0.1, 0.5, 0.9]) assert.ok(Math.abs(e.ease(e.timeAt(f)) - f) < 1e-3);
});

test('a straight route does not bank; a bend does, and the sign follows the side', () => {
  const lone = [{ id: 'a', name: 'A', cx: 400, cy: 400, size: 80 }, { id: 'b', name: 'B', cx: 2400, cy: 400, size: 80 }];
  const straight = route(lone[0], lone[1], lone, () => 0.95); // STRAIGHT SHOT
  assert.equal(straight.style, 'STRAIGHT SHOT');
  assert.ok(Math.abs(bankOf(straight, 0.5, 1)) < 1e-6);
  const curved = route(lone[0], lone[1], lone, () => 0.1); // ARC
  assert.equal(curved.style, 'ARC');
  assert.ok(Math.abs(bankOf(curved, 0.5, 1)) > 5);
  assert.ok(Math.abs(curvature(curved, 0.5)) > 0);
  assert.ok(Math.abs(bankOf(curved, 0.5, 0.2)) < Math.abs(bankOf(curved, 0.5, 1))); // slower, less lean
});
