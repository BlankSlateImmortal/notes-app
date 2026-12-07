// A thin bar over an open Writing or Business note (plan 5.1, 5.2): which orbit it is on, whether it is a project (a moon with a
// cabinet of four parts), and the way into that cabinet. No data moves: it only sets meta.orbit and meta.cabinet.
import { esc } from '../ui.js';
import { starById, orbitChoices, orbitOfNote, putOnOrbit, projectFields, cabinetDrawer } from './model.js';
import { customOrbits } from './data.js';

/** Insert the bar into `host` (before its first child, or after `after`). `patch(fields)` merges into the note's meta and saves. */
export async function mountProjectBar(host, starId, note, patch, { after = null } = {}) {
  const star = starById(starId);
  if (!star?.tag || !host || !note) return null;
  const choices = orbitChoices(star, (await customOrbits())[starId] || []);
  const cur = orbitOfNote(note, star);
  const list = choices.includes(cur) ? choices : [...choices, cur].filter(Boolean);
  const bar = document.createElement('div');
  bar.className = 'pj-bar';
  const draw = () => {
    const on = !!note.meta?.cabinet;
    bar.innerHTML = `<span class="pj-k">${esc(star.name.toUpperCase())} · ORBIT</span>
      <select class="pj-sel" aria-label="Orbit">${list.map((o) => `<option value="${esc(o)}"${o === (orbitOfNote(note, star) || cur) ? ' selected' : ''}>${esc(o)}</option>`).join('')}</select>
      <button class="pj-btn${on ? ' is-on' : ''}" type="button" data-pj="project" aria-pressed="${on}" title="A project gets a moon on its orbit and a cabinet of four parts">${on ? '■' : '□'} PROJECT</button>
      ${on ? `<a class="pj-link" href="${cabinetDrawer(star.id, orbitOfNote(note, star) || cur)}">OPEN CABINET → <small>${star.parts.map(esc).join(' · ')}</small></a>` : '<span class="pj-hint">Make it a project to give it a cabinet.</span>'}`;
  };
  draw();
  bar.addEventListener('change', (e) => { if (e.target.matches('.pj-sel')) { Object.assign(note.meta = note.meta || {}, putOnOrbit(star, e.target.value)); patch(putOnOrbit(star, e.target.value)); } });
  bar.addEventListener('click', (e) => {
    if (!e.target.closest('[data-pj="project"]')) return;
    const f = projectFields(!note.meta?.cabinet);
    note.meta = { ...(note.meta || {}), ...f };
    patch(f); draw();
  });
  if (after) after.insertAdjacentElement('afterend', bar); else host.prepend(bar);
  return bar;
}
