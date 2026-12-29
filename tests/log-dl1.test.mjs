// Board DL1: the design log split into entries, read on the phone. Made-up text only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { entriesFrom, chaptersOf, diff, roundOf, blocksOf, changelog, waiting, search, canvasLink, mdHtml } from '../js/log/model.js';
import { flatten, applyEntries } from '../js/life/entries.js';

const QA = `# Log\n\n## 2026-12-04, round 1 (phone, home)\nUser: Phone first?\nA: Yes.\n\n## Round 2 · 2026-12-05 · One look\nUser: Same everywhere.\nBuilt (abc, tag x): Rings.\nOpen: Ranking rule.\n- Build order.`;
const files = [{ name: 'qa-log.md', text: QA }, { name: 'story.md', text: 'Hi.\n\n## Side door\nOne.\n\n## Two\nTwo.' }, { name: 'decisions.md', text: '# D\n- x' }, { name: 'notes.txt', text: 'ignored' }];

test('files split into one entry per round and chapter; both round heading styles read', () => {
  const E = entriesFrom(files, 5);
  assert.deepEqual(E.map((e) => e.id), ['qa:1', 'qa:2', 'story:1-side-door', 'story:2-two', 'story:0-intro', 'decisions']);
  assert.deepEqual([roundOf(E[0]).num, roundOf(E[0]).date, roundOf(E[0]).name], [1, '2026-12-04', 'phone, home']);
  assert.deepEqual([roundOf(E[1]).num, roundOf(E[1]).date, roundOf(E[1]).name], [2, '2026-12-05', 'One look']);
});

test('labelled lines become blocks; the newest round\'s open lines wait for you; DONE lines make the changelog', () => {
  const E = entriesFrom(files);
  assert.deepEqual(blocksOf('User: a\nmore\nBuilt (h1): b').map((b) => [b.label, b.note, b.text]), [['YOU ASKED', '', 'a\nmore'], ['DONE', 'h1', 'b']]);
  assert.deepEqual(waiting(E), ['Ranking rule.', 'Build order.']);
  assert.deepEqual(changelog(E).map((c) => [c.round, c.note, c.text]), [[2, 'abc, tag x', 'Rings.']]);
});

test('a re-import sends only what changed; search finds a line; the canvas link is found in the notes', () => {
  const a = entriesFrom(files, 1), b = entriesFrom([{ name: 'qa-log.md', text: QA.replace('Rings.', 'Rings, cards.') }, files[1]], 2);
  const d = diff(a.filter((e) => e.doc !== 'decisions'), b);
  assert.deepEqual(d.add.map((e) => e.id), ['qa:2']); assert.deepEqual(d.drop, []);
  assert.equal(search(a, 'ranking')[0].id, 'qa:2');
  assert.equal(canvasLink([{ text: 'see https://claude.ai/artifact/AbC-1 now' }]), 'https://claude.ai/artifact/AbC-1');
});

test('markdown is escaped before it is shown', () => {
  assert.equal(mdHtml('**b** <script>x</script>\n- `c`'), '<p><b>b</b> &lt;script&gt;x&lt;/script&gt;</p><ul><li><code>c</code></li></ul>');
});

test('the log travels with Life\'s sync, one entry at a time', () => {
  const L = { meals: [], weights: [], workouts: [], cindy: [], skills: [], housing: [], tracked: [], tax: { transactions: [] }, targets: {}, plan: {}, log: entriesFrom(files, 1) };
  assert.ok('log/qa:2' in flatten(L));
  const touched = applyEntries(L, { 'log/qa:9': { id: 'qa:9', doc: 'qa', n: 9, title: 'Round 9', text: 't' } });
  assert.deepEqual(touched, ['log']); assert.ok(L.log.some((e) => e.id === 'qa:9'));
});

test('a story\'s Sources section is not a chapter', () => {
  const E = entriesFrom([{ name: 'story.md', text: '# T\n\nIntro.\n\n## Chapter 1: Side Door\nOne.\n\n## Sources and what was taken from them\n- x' }]);
  assert.deepEqual(chaptersOf(E).map((e) => e.title), ['Chapter 1: Side Door']);
  assert.equal(E.find((e) => e.part === 'sources').id, 'story:sources');
});

test('a chapter\'s epigraph, italics and scene breaks are shown, still escaped', () => {
  assert.equal(mdHtml('> *Q: a*\n>\n> The Log\n\nHe *did* <go>.\n\n* * *\n\n- *Book* x'),
    '<blockquote><p><i>Q: a</i></p><p class="att">The Log</p></blockquote><p>He <i>did</i> &lt;go&gt;.</p><hr><ul><li><i>Book</i> x</li></ul>');
});

test('a system panel keeps its groups apart and is not given an attribution line', () => {
  assert.equal(mdHtml('> *Violet Star.*\n>\n> *Lie: **[a]***\n> *Hold: [Bright].*\n>\n> *Lie: **[b]***'),
    '<blockquote class="sys"><p><i>Violet Star.</i></p><p class="gap"></p><p><i>Lie: <b>[a]</b></i></p><p><i>Hold: [Bright].</i></p><p class="gap"></p><p><i>Lie: <b>[b]</b></i></p></blockquote>');
});

test('ticked lines stay on their own lines; a music cue is a marker, not text, and search skips it', async () => {
  assert.equal(mdHtml('☑ One\n☐ Two'), '<p class="tick">☑ One</p><p class="tick">☐ Two</p>');
  assert.equal(mdHtml('[[music: calm]]\n\nHi.'), '<span data-cue="calm"></span><p>Hi.</p>');
  assert.deepEqual(search([{ id: 'a', doc: 'story', title: 'T', text: '[[music: calm]]\nHi.' }], 'calm'), []);
  const { cueAt } = await import('../js/log/music.js'), tops = [{ name: 'a', top: -50 }, { name: 'none', top: 300 }, { name: 'b', top: 900 }];
  assert.deepEqual([cueAt(tops, 200), cueAt(tops, 400), cueAt(tops, 1000), cueAt([{ name: 'a', top: 500 }], 100), cueAt([], 100)], ['a', null, 'b', 'a', null]);
});
