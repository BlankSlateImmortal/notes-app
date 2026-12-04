// Canvas notes (plan 1.5): the pure parts, kept apart so tests can run without a browser.

/** All the words on a canvas, for search. */
export function canvasText(c) {
  return (c?.cards || []).map((k) => [k.text, k.title, k.line, k.shot, ...(k.items || []).map((i) => i.t)].filter(Boolean).join(' ')).join('\n');
}

/** Frames in play order: by group (left to right), then left to right, then top to bottom. */
export function frameOrder(c) {
  const cards = c?.cards || [];
  const groups = cards.filter((k) => k.type === 'group');
  const groupOf = (f) => groups.find((g) => f.x >= g.x && f.y >= g.y && f.x + f.w <= g.x + g.w && f.y + f.h <= g.y + g.h);
  return cards.filter((k) => k.type === 'frame').map((f) => ({ f, g: groupOf(f) }))
    .sort((a, b) => ((a.g?.x ?? a.f.x) - (b.g?.x ?? b.f.x)) || (a.f.x - b.f.x) || (a.f.y - b.f.y)).map((o) => o.f);
}

/** The side of each card an arrow leaves and enters, from where the cards sit relative to each other. */
export function route(a, b) {
  const ac = { x: a.x + a.w / 2, y: a.y + a.h / 2 };
  const bc = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
  const dx = bc.x - ac.x;
  const dy = bc.y - ac.y;
  if (Math.abs(dx) * (a.h + b.h) >= Math.abs(dy) * (a.w + b.w)) {
    const s = Math.sign(dx) || 1;
    return { x1: ac.x + s * a.w / 2, y1: ac.y, x2: bc.x - s * b.w / 2, y2: bc.y, h: true, s };
  }
  const s = Math.sign(dy) || 1;
  return { x1: ac.x, y1: ac.y + s * a.h / 2, x2: bc.x, y2: bc.y - s * b.h / 2, h: false, s };
}

/* ---------- storyboard frame status (plan 4.3) ---------- */
// A frame moves drawn -> shot -> in cut. A frame with no status counts as drawn (it is on the board). Progress is the share that is
// IN CUT; when every frame is in the cut the canvas's linked intention is done (js/intent/model.js applyFrameLink).
export const FRAME_STATUS = ['drawn', 'shot', 'cut'];
export const STATUS_LABEL = { drawn: 'DRAWN', shot: 'SHOT', cut: 'IN CUT' };
export const frameStatus = (f) => (FRAME_STATUS.includes(f?.status) ? f.status : 'drawn');
export const nextFrameStatus = (s) => FRAME_STATUS[(FRAME_STATUS.indexOf(s) + 1) % FRAME_STATUS.length] || 'drawn';

/** Counts and percent for a canvas: { total, drawn, shot, cut, pct, secs, cutSecs }. `drawn` here means "not shot yet". */
export function framesProgress(c) {
  const frames = (c?.cards || []).filter((k) => k.type === 'frame');
  const out = { total: frames.length, drawn: 0, shot: 0, cut: 0, pct: 0, secs: 0, cutSecs: 0 };
  frames.forEach((f) => {
    const s = frameStatus(f);
    out[s]++;
    out.secs += +f.secs || 3;
    if (s === 'cut') out.cutSecs += +f.secs || 3;
  });
  out.pct = out.total ? Math.round((out.cut / out.total) * 100) : 0;
  return out;
}
