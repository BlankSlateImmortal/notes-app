// Music under the story. A chapter's text holds cue lines, [[music: name]]; the song of the last cue you scrolled past plays, low and
// looping, and songs fade into each other. The files are the user's own: imported with the story, kept as private attachments.
export const MUSIC_NOTE = 'log-music'; // the attachments' noteId, so they sync through the private repo like any other sound

/** The cue in force: the last one whose top is above the line. tops: [{ name, top }] in page order. */
export function cueAt(tops, line) {
  let name = null;
  for (const c of tops) { if (c.top > line && name !== null) break; name = c.name; }
  return name === 'none' ? null : name;
}

/** cues() -> elements with data-cue, in order; urlFor(name) -> a playable address or ''. Returns { update, set, stop }. */
export function score({ cues, urlFor, level = 0.4, fade = 2500 }) {
  let on = true, want = null, cur = null, seq = 0, timer = 0;
  const at = new Map(); // where each song was, so it carries on when it returns
  const ramp = (a, to, ms, done) => {
    clearInterval(a.ramp); const from = a.volume, t0 = Date.now();
    a.ramp = setInterval(() => { const k = Math.min(1, (Date.now() - t0) / ms); a.volume = from + (to - from) * k; if (k === 1) { clearInterval(a.ramp); done?.(); } }, 50);
  };
  const drop = (ms = fade) => { const old = cur; cur = null; if (old) ramp(old.a, 0, ms, () => { at.set(old.name, old.a.currentTime); old.a.pause(); }); };
  async function go(name, ms) {
    if (name === want && (cur || !name)) return;
    want = name; const k = ++seq; drop(ms);
    if (!name) return;
    const url = await Promise.resolve(urlFor(name)).catch(() => '');
    if (k !== seq || !url) return;
    const a = new Audio(url); a.loop = true; a.volume = 0; a.currentTime = at.get(name) || 0;
    try { await a.play(); } catch { if (k === seq) want = null; return; } // no tap on the page yet: the next one starts it
    if (k !== seq) { a.pause(); return; }
    cur = { name, a }; ramp(a, level, fade);
  }
  const now = () => { const els = cues(); go(on && !document.hidden && els.length ? cueAt(els.map((e) => ({ name: e.dataset.cue, top: e.getBoundingClientRect().top })), innerHeight * 0.6) : null, document.hidden ? 300 : fade); };
  const update = () => { clearTimeout(timer); timer = setTimeout(now, 400); };
  const nudge = () => { if (!cur) now(); };
  document.addEventListener('scroll', update, true); document.addEventListener('visibilitychange', now);
  document.addEventListener('pointerup', nudge); document.addEventListener('keydown', nudge);
  return {
    update: now, set(v) { on = v; now(); }, playing: () => cur?.name || null,
    stop() { clearTimeout(timer); on = false; go(null, 600); document.removeEventListener('scroll', update, true); document.removeEventListener('visibilitychange', now); document.removeEventListener('pointerup', nudge); document.removeEventListener('keydown', nudge); },
  };
}
