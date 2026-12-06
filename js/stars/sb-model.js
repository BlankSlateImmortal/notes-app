// The sound bank (board MU4): sounds for videos. Pure: no DOM.
//
// A sound is a note in the Music vault with meta.kind 'sound': a category (background, intro, outro, sting), its rights
// (own, free, licensed, claims), how far you have checked it (found ▸ checked ▸ cleared), and where it came from (a file you
// dropped, a link, a studio song's best take, a library track). A commercial track ("claims") can get a monetised channel a
// claim, so it stays amber, like every warning, until you clear it.
export const CATS = ['BACKGROUND', 'INTRO', 'OUTRO', 'STING'];
export const RIGHTS = ['own', 'free', 'licensed', 'claims'];
export const CHECK = [{ id: 'found', name: '01 FOUND' }, { id: 'checked', name: '02 CHECKED' }, { id: 'cleared', name: '03 CLEARED' }];
export const FROM = { file: 'a file', link: 'a link', studio: 'the studio', library: 'the library' };
export const PAGE = 8;

export const isSound = (n) => !n?.deleted && n?.meta?.kind === 'sound';
export const catOf = (n) => (CATS.includes(n?.meta?.cat) ? n.meta.cat : 'BACKGROUND');
export const rightsOf = (n) => (RIGHTS.includes(n?.meta?.rights) ? n.meta.rights : 'free');
export const stepOf = (n) => Math.max(0, CHECK.findIndex((c) => c.id === n?.meta?.step));
/** Amber: a commercial track not cleared yet. Everything else that is own / free / licensed is safe to use. */
export const warns = (n) => rightsOf(n) === 'claims' && n?.meta?.step !== 'cleared';
export const badge = (n) => (rightsOf(n) === 'claims' ? `▲ ${warns(n) ? 'CLAIMS' : 'CLEARED'}` : `◆ ${rightsOf(n).toUpperCase()}`);
export const dur = (s) => { if (!(s > 0)) return '—'; const v = Math.round(s); return `${Math.floor(v / 60)}:${String(v % 60).padStart(2, '0')}`; };

const WHY = {
  own: (n) => (n.meta?.from === 'studio' ? 'MADE IN THE STUDIO, NOTHING TO CLAIM.' : 'YOURS, NOTHING TO CLAIM.'),
  free: () => 'FREE TO USE. KEEP THE CREDIT LINE IF IT ASKS FOR ONE.',
  licensed: () => 'YOU HOLD A LICENCE FOR IT. KEEP THE RECEIPT WITH THE VIDEO.',
  claims: (n) => (warns(n) ? 'A COMMERCIAL TRACK. A MONETISED CHANNEL CAN GET A CLAIM. CHECK IT, THEN CLEAR IT (OR DON\'T USE IT).' : 'A COMMERCIAL TRACK YOU CLEARED. KEEP HOW YOU CLEARED IT IN THE NOTE.'),
};
/** The words under the name on the screen. */
export function prose(n) {
  const r = rightsOf(n);
  return `${WHY[r](n)}${n.meta?.best ? ` BEST PART ${String(n.meta.best).toUpperCase()}.` : ''}`;
}
/** ">>>>>>> BACKGROUND · CALM · 72 BPM · D MAJOR" */
export const metaLine = (n) => [catOf(n), n.meta?.mood, n.meta?.bpm ? `${n.meta.bpm} BPM` : '', n.meta?.key].filter(Boolean).map((x) => String(x).toUpperCase()).join(' · ');

/** The same little waveform for the same sound every time (the real peaks need the audio decoded). */
export function bars(id, n = 18) {
  let h = 2166136261;
  for (const c of String(id)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return Array.from({ length: n }, (_, i) => { h = Math.imul(h ^ (i + 1), 16777619); return 0.15 + ((h >>> 0) % 1000) / 1000 * 0.85; });
}

/** The vault: counts per category, the sounds in the chosen one (newest first), and the page of 8 around the selected one. */
export function bankView(notes, { cat = 'ALL', sel = null } = {}) {
  const all = notes.filter(isSound).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  const counts = { ALL: all.length }; CATS.forEach((c) => { counts[c] = all.filter((n) => catOf(n) === c).length; });
  const list = cat === 'ALL' ? all : all.filter((n) => catOf(n) === cat);
  const at = Math.max(0, list.findIndex((n) => n.id === sel));
  const page = Math.floor(at / PAGE);
  return { counts, list, total: all.length, index: list.length ? at : -1, page, pages: Math.max(1, Math.ceil(list.length / PAGE)), shown: list.slice(page * PAGE, page * PAGE + PAGE), selected: list[at] || null };
}

/** The meta patch for a new sound. */
export function newSound({ title, cat, rights, from, src = {}, len = 0 }) {
  return {
    title: String(title || '').trim().slice(0, 80) || 'Untitled sound',
    meta: { kind: 'sound', cat: CATS.includes(cat) ? cat : 'BACKGROUND', rights: RIGHTS.includes(rights) ? rights : (from === 'studio' ? 'own' : 'free'), step: from === 'studio' ? 'cleared' : 'found', from: FROM[from] ? from : 'file', src, len: len > 0 ? len : 0, usedIn: [] },
  };
}
