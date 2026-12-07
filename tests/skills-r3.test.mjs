// Board R3: five skills with their own levels, what raises them, the last 30 days, and the Blasphemy cards.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stageAt, minutesBySkill, gainsOf, skillsView, rankOf, SKILLS, CARDS } from '../js/review/skills.js';

const at = (day, h = 10, m = 0) => new Date(`${day}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00`).getTime();
const vid = (id, log, meta = {}) => ({ id, title: id, createdAt: at('2026-12-01'), updatedAt: at('2026-12-05'), meta: { stage: log.length ? log[log.length - 1].s : 'idea', log, ...meta } });
const focus = (room, ref, day, h, mins) => ({ id: `f${day}${h}${room}`, kind: 'focus', room, ref, start: at(day, h), end: at(day, h) + mins * 60000, at: at(day, h) });
const sw = (goal, day, h, mins, ref) => ({ id: `s${day}${h}`, kind: 'stopwatch', goal, ...(ref ? { ref } : {}), start: at(day, h), end: at(day, h) + mins * 60000, at: at(day, h) });

test('a video\'s stage at a moment comes from its log', () => {
  const v = vid('v', [{ s: 'script', at: at('2026-12-02') }, { s: 'edit', at: at('2026-12-04') }]);
  assert.equal(stageAt(v, at('2026-12-01')), 'idea');
  assert.equal(stageAt(v, at('2026-12-03')), 'script');
  assert.equal(stageAt(v, at('2026-12-05')), 'edit');
});

test('time counts toward the skill of what you were doing; focus under a stopwatch is not counted twice', () => {
  const v = vid('v', [{ s: 'script', at: at('2026-12-02', 8) }, { s: 'edit', at: at('2026-12-04', 8) }]);
  const events = [focus('youtube', 'v', '2026-12-03', 10, 60), focus('youtube', 'v', '2026-12-04', 10, 90), focus('writing', 'w', '2026-12-04', 14, 30),
    sw('edit', '2026-12-04', 10, 30), focus('music', 's', '2026-12-05', 9, 20)];
  const m = minutesBySkill({ events, notes: { youtube: [v] }, extra: [{ day: '2026-12-05', skill: 'editing', minutes: 15 }] });
  assert.equal(m.scripting['2026-12-03'], 60);
  assert.equal(m.editing['2026-12-04'], 90, '30 stopwatch + 60 focus that is not under it');
  assert.equal(m.editing['2026-12-05'], 15, 'hours logged in Life count');
  assert.equal(m.writing['2026-12-04'], 30);
  assert.equal(m.songwriting['2026-12-05'], 20);
});

test('gains: time, a long edit day, script done, ready, out on time or late, words, songs', () => {
  const v = vid('v', [{ s: 'script', at: at('2026-12-01') }, { s: 'edit', at: at('2026-12-02') }, { s: 'ready', at: at('2026-12-03') }, { s: 'posted', at: at('2026-12-05') }], { postDate: '2026-12-04' });
  const events = [sw('edit', '2026-12-02', 8, 360), { id: 'w1', kind: 'words', ref: 'p', n: 500, at: at('2026-12-03') }];
  const writing = [{ id: 'p', title: 'Story', createdAt: at('2026-12-03', 6), meta: { cabinet: true } }];
  const music = [{ id: 's', title: 'Song', updatedAt: at('2026-12-04'), meta: { kind: 'song', stage: 'demo' } }];
  const g = gainsOf({ events, notes: { youtube: [v], writing, music }, today: '2026-12-06' });
  const find = (k) => g.filter((x) => x.k === k);
  assert.equal(find('time')[0].xp, 360);
  assert.equal(find('long')[0].xp, 150, '60 min past 5 H = 3 × 50');
  assert.equal(find('script').length, 1);
  assert.equal(find('ready').length, 1);
  assert.equal(find('late')[0].xp, 75, 'posted after its date still counts, at half');
  assert.equal(find('words')[0].xp, 50);
  assert.deepEqual(find('lyrics').concat(find('demo')).map((x) => x.skill), ['songwriting', 'songwriting']);
  assert.ok(!find('sdone').length);
});

test('levels, overall, rank, and what raises each skill', () => {
  const events = [sw('edit', '2026-12-02', 8, 600)];
  const v = skillsView({ events, notes: { youtube: [] }, today: '2026-12-06' });
  assert.deepEqual(v.skills.map((s) => s.id), SKILLS.map((s) => s.id));
  const ed = v.skills.find((s) => s.id === 'editing');
  assert.ok(ed.level > 1 && ed.pct >= 0 && ed.pct < 100);
  assert.equal(v.overall.level, Math.round(v.sum / 5));
  assert.equal(ed.raisers.length, 4); assert.ok(ed.raisers.every((r) => r.dots >= 0 && r.dots <= 10));
  assert.equal(rankOf(9), 'E'); assert.equal(rankOf(24), 'D'); assert.equal(rankOf(26), 'C'); assert.equal(rankOf(120), 'S');
  assert.equal(v.stats.hours, 10); assert.equal(v.stats.longestEdit, 600);
});

test('cards: earned at the goal, kept forever once earned, seals fill toward the goal', () => {
  const done = (id) => ({ id, title: id, updatedAt: at('2026-12-04'), meta: { kind: 'song', stage: 'done', cab: 'EP 01' } });
  const v = skillsView({ notes: { music: [done('a'), done('b')] }, kept: { 'wr-first-story': '2026-11-29' }, today: '2026-12-06' });
  const card = (id) => v.cards.find((c) => c.id === id);
  assert.equal(v.cards.length, CARDS.length);
  assert.ok(card('mu-first-song').earned); assert.equal(v.newlyEarned['mu-first-song'], '2026-12-06');
  assert.equal(card('mu-first-ep').seals, 2, '2 of 4 songs');
  assert.ok(card('wr-first-story').earned, 'a kept card stays earned even with no data');
  assert.equal(card('wr-first-story').day, '2026-11-29'); assert.ok(!v.newlyEarned['wr-first-story']);
  assert.ok(!card('yt-1000-subs').earned);
});
