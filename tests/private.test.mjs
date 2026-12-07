// Section 4 (private space): the People log and the full review log. Made-up names and dates only.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as Pp from '../js/private/people.js';
import { flatten, applyEntries } from '../js/life/entries.js';
import { reviewLog } from '../js/review/build.js';
import { makeEvent } from '../js/events.js';

const L0 = () => ({ meals: [], weights: [], workouts: [], cindy: [], skills: [], housing: [], tracked: [], tasks: [], people: [], targets: {}, plan: {}, tax: { transactions: [], defaultRate: 27.5, budgets: {}, taxStart: 1 } });

test('birthdays: the ways people type them', () => {
  assert.equal(Pp.cleanBirthday('07-14'), '07-14');
  assert.equal(Pp.cleanBirthday('7/4'), '07-04');
  assert.equal(Pp.cleanBirthday('2001-07-14'), '2001-07-14');
  assert.equal(Pp.cleanBirthday('7/14/2001'), '2001-07-14');
  assert.equal(Pp.cleanBirthday('July 14'), '07-14');
  assert.equal(Pp.cleanBirthday('feb 29'), '02-29');
  assert.equal(Pp.cleanBirthday('13/40'), '');
  assert.equal(Pp.cleanBirthday('soon'), '');
});

test('people: add, notes, gifts, edit, remove; blanks refused', () => {
  const L = L0();
  assert.equal(Pp.addPerson(L, { name: '  ' }), null);
  const a = Pp.addPerson(L, { name: 'Sam Example', birthday: 'March 3' }, 1000);
  assert.equal(a.birthday, '03-03');
  assert.ok(Pp.addNote(L, a.id, 'likes  green tea', 2000));
  assert.equal(a.notes[0].text, 'likes green tea');
  const g = Pp.addGift(L, a.id, { what: 'A scarf', date: '2026-12-01' });
  assert.equal(g.date, '2026-12-01');
  assert.equal(Pp.addGift(L, a.id, { what: '' }), null);
  Pp.editPerson(L, a.id, { birthday: '2000-03-04' });
  assert.equal(a.birthday, '2000-03-04');
  assert.ok(Pp.removeItem(L, a.id, 'gift', g.id));
  assert.equal(a.gifts.length, 0);
  assert.ok(Pp.removePerson(L, a.id));
  assert.equal(L.people.length, 0);
});

test('people: by month, and upcoming birthdays with ages across the new year', () => {
  const L = L0();
  Pp.addPerson(L, { name: 'Bee', birthday: '2000-12-20' });
  Pp.addPerson(L, { name: 'Ann', birthday: '01-02' });
  Pp.addPerson(L, { name: 'Cal', birthday: '07-01' });
  Pp.addPerson(L, { name: 'Dee' });
  assert.deepEqual(Pp.inMonth(L, 7).map((p) => p.name), ['Cal']);
  const up = Pp.upcoming(L, '2026-12-19', 14);
  assert.deepEqual(up.map((u) => [u.name, u.in]), [['Bee', 1], ['Ann', 14]]);
  assert.equal(up[0].turns, 26);
  assert.equal(Pp.daysUntil('02-29', '2027-02-27'), 1, 'Feb 29 falls on Feb 28 in other years');
  assert.equal(Pp.whenLabel(0), 'TODAY');
});

test('people sync like Life: one entry per person', () => {
  const L = L0();
  const a = Pp.addPerson(L, { name: 'Sam Example' });
  const flat = flatten(L);
  assert.ok(flat[`people/${a.id}`]);
  const other = L0();
  assert.deepEqual(applyEntries(other, { [`people/${a.id}`]: a }), ['people']);
  assert.equal(other.people[0].name, 'Sam Example');
});

test('review log: each work day newest first with time, goals, why and gains', () => {
  const T = (s) => Date.parse(s);
  let n = 0; const rnd = () => (n++ % 97) / 97;
  const ev = (s, mins) => makeEvent({ device: 'lap-t', at: T(s) + mins * 6e4, kind: 'focus', room: 'writing', start: T(s), end: T(s) + mins * 6e4 }, rnd);
  const log = reviewLog({ events: [ev('2026-12-01T10:00', 60), ev('2026-12-02T23:30', 90)], goalDays: [{ day: '2026-12-01', items: [{ text: 'x', done: true }] }], why: { '2026-12-02': 'tired' }, today: '2026-12-09' });
  assert.deepEqual(log.map((d) => d.day), ['2026-12-02', '2026-12-01']);
  assert.equal(log[0].total, 90);
  assert.equal(log[0].why, 'tired');
  assert.equal(log[1].goalsDone, 1);
  assert.ok(log[1].gains.xp > 0);
});

test('review birthday line: masked unless the lock is open', async () => {
  const { birthdayLine } = await import('../js/review/build.js');
  assert.equal(birthdayLine([], false), '');
  assert.equal(birthdayLine([{ name: 'Sam', in: 3 }], false), 'A BIRTHDAY IN 3 DAYS');
  assert.equal(birthdayLine([{ name: 'Sam', in: 0 }, { name: 'Bo', in: 5 }], false), '2 BIRTHDAYS THIS WEEK · THE FIRST TODAY');
  assert.equal(birthdayLine([{ name: 'Sam', in: 1 }], true), "SAM'S BIRTHDAY TOMORROW");
});

test('4.3: a room item opens in its room; a cabinet item as its cabinet; a link as itself', async () => {
  const { moonHref, KIND } = await import('../js/stars/model.js');
  const star = { id: 'hobbies' };
  assert.equal(moonHref(star, { kind: KIND.ROOM, vault: 'tv' }, { id: 'n1' }), '#/v/tv/n1');
  assert.equal(moonHref(star, { kind: KIND.CABINET }, { id: 'n2' }), '#/s/hobbies'); // no vault of its own: the star's page
  assert.equal(moonHref(star, { kind: KIND.ROOM }, { id: 'n3', href: '#/life/201' }), '#/life/201');
});
