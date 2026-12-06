// Boards MU2 / MU3 / MU4: a Music cabinet, one song, the sound bank. Lyrics are the studio's own labelled parts.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseLyrics, partsOf, partsPatch, names, lineOf, rail, cabinetView, movePatch, stageIndex, tracklist, fillOf, isHum } from '../js/stars/mu-model.js';
import { bankView, warns, badge, newSound, prose, metaLine, bars } from '../js/stars/sb-model.js';

const at = (d) => new Date(`${d}T12:00:00`).getTime();
const song = (id, meta = {}, html = '', extra = {}) => ({ id, title: id, html, text: '', createdAt: at('2026-11-29'), updatedAt: at('2026-12-01'), meta: { kind: 'song', cabinet: true, cab: 'EP', orbit: 'EP', stage: 'idea', sections: [], ...meta }, ...extra });
const NB = '<p><b>[VERSE 1]</b></p><p>Rain on the window</p><p>Driver says nothing</p><p><b>[CHORUS]</b></p><p>Night bus</p><p><b>[VERSE 2]</b></p><p><br></p><p><b>[BRIDGE]</b></p><p><br></p>';

test('lyrics: the studio\'s [LABEL] parts are the structure; repeated types are numbered', () => {
  const p = parseLyrics(NB);
  assert.deepEqual(p.blocks.map((b) => [b.label, b.lines.length]), [['VERSE 1', 2], ['CHORUS', 1], ['VERSE 2', 0], ['BRIDGE', 0]]);
  assert.deepEqual(names(['VERSE', 'CHORUS', 'VERSE', 'BRIDGE']), ['VERSE 1', 'CHORUS', 'VERSE 2', 'BRIDGE']);
  const parts = partsOf(song('a', { written: [true, false] }, NB));
  assert.deepEqual(parts.map((x) => [x.name, x.state]), [['VERSE 1', 'written'], ['CHORUS', 'writing'], ['VERSE 2', 'empty'], ['BRIDGE', 'empty']]);
});

test('lyrics with no labels go in the first part; editing writes the studio format back', () => {
  const parts = partsOf(song('a', {}, '<p>la la</p><p>lo</p>'));
  assert.deepEqual(parts.map((x) => [x.type, x.text]), [['VERSE', 'la la\nlo']]);
  const n = song('a', {}, NB);
  const P = partsOf(n).map((x) => ({ ...x })); P[1].written = true; P[2].text = 'second verse';
  const patch = partsPatch(n, P);
  assert.match(patch.html, /^<p><b>\[VERSE 1\]<\/b><\/p><p>Rain on the window<\/p>/);
  assert.deepEqual(patch.meta.written, [false, true, false, false]); // VERSE 1 was not marked; an empty part can't be WRITTEN
  assert.deepEqual(partsOf({ ...n, ...patch }).map((x) => x.state), ['writing', 'written', 'writing', 'empty']);
});

test('a song moves by hand; the folder line and the rail read like the boards', () => {
  const n = song('nb', { stage: 'lyrics', bpm: '92', key: 'A minor', written: [true, true], hums: ['t1'] }, NB);
  const takes = [{ id: 't1', duration: 34, createdAt: at('2026-11-29') }];
  assert.equal(lineOf(n, takes), '92 BPM · A MINOR · 2 OF 4 SECTIONS WRITTEN · 1 HUMMED DEMO');
  assert.deepEqual(rail(n, takes).map((s) => [s.state, s.sub]), [['done', 'HUMMED NOV 29'], ['now', '2 OF 4 SECTIONS'], ['later', 'NOT STARTED'], ['later', 'JOINS THE TRACKLIST']]);
  const d = song('d', { stage: 'demo', bpm: '120', key: 'D major', best: 'k3' });
  const four = ['k1', 'k2', 'k3', 'k4'].map((id, i) => ({ id, duration: 180, createdAt: i }));
  assert.equal(lineOf(d, four), '120 BPM · D MAJOR · 4 TAKES · BEST: TAKE 3');
  assert.equal(lineOf(song('i'), [{ id: 'h', createdAt: 0 }]), 'NO BPM YET · NO LYRICS · 1 CLIP');
  assert.equal(isHum(song('v', { voice: 'x' }), { id: 'h' }, 0), true);
  n.meta = movePatch(n, 3, at('2026-12-05'));
  assert.equal(stageIndex(n), 3); assert.equal(n.meta.doneAt, at('2026-12-05')); assert.equal(fillOf(n), 1);
});

test('cabinetView: four slots, the tracklist in the order you set, sections across the cabinet', () => {
  const notes = [song('a', { stage: 'lyrics', written: [true] }, NB), song('b', { stage: 'demo' }), song('c', { stage: 'done', doneAt: 2 }), song('d', { stage: 'done', doneAt: 1 }), song('x', { cab: 'Other', orbit: 'Other' }), { id: 'p', meta: { kind: 'playlist', cabinet: true, cab: 'EP' } }];
  const takes = { b: [{ id: 't', duration: 200 }], c: [{ id: 'u', duration: 192 }] };
  const V = cabinetView({ cab: { id: 'EP', name: 'EP 01' }, notes, takesOf: (id) => takes[id] || [], order: ['c', 'd'] });
  assert.equal(V.used, 2); assert.equal(V.free, 2);
  assert.deepEqual(V.done.map((d) => [d.no, d.title, d.len]), [['01', 'c', '3:12'], ['02', 'd', '']]);
  assert.deepEqual(V.far, { id: 'b', title: 'b', index: 2 });
  assert.equal(V.stats.takes, 2); assert.equal(V.stats.written, 1); assert.equal(V.stats.total, 4);
  assert.deepEqual(tracklist([{ id: 'n', meta: { doneAt: 5 } }, { id: 'o', meta: { doneAt: 1 } }], []).map((x) => x.id), ['o', 'n']);
});

test('sound bank: claims stays amber until cleared; counts, pages of 8 and the screen words', () => {
  const s = (id, meta, t = 0) => ({ id, title: id, createdAt: t, meta: { kind: 'sound', ...meta } });
  const ost = s('ost', { rights: 'claims', step: 'checked', cat: 'BACKGROUND' });
  assert.equal(warns(ost), true); assert.equal(badge(ost), '▲ CLAIMS');
  assert.equal(warns({ ...ost, meta: { ...ost.meta, step: 'cleared' } }), false);
  assert.equal(badge(s('p', { rights: 'own' })), '◆ OWN');
  const pad = s('pad', { rights: 'own', from: 'studio', best: '1:10 – 2:40', mood: 'calm', bpm: '72', key: 'D major' });
  assert.equal(prose(pad), 'MADE IN THE STUDIO, NOTHING TO CLAIM. BEST PART 1:10 – 2:40.');
  assert.equal(metaLine(pad), 'BACKGROUND · CALM · 72 BPM · D MAJOR');
  const many = Array.from({ length: 11 }, (_, i) => s(`s${i}`, { cat: i < 3 ? 'STING' : 'BACKGROUND' }, i));
  const V = bankView([...many, { id: 'song', meta: { kind: 'song' } }], { sel: 's0' });
  assert.equal(V.total, 11); assert.equal(V.counts.STING, 3); assert.equal(V.shown.length, 3); assert.equal(V.page, 1); assert.equal(V.selected.id, 's0');
  assert.equal(bankView(many, { cat: 'STING' }).list.length, 3);
  assert.deepEqual(newSound({ title: 'x', from: 'studio' }).meta.step, 'cleared');
  assert.deepEqual(bars('a'), bars('a'));
});
