// The YouTube dialogs from board Y5: NEW CABINET (name, default channel, keep in the ranking) and PLAN A VIDEO (span, goes live,
// whether it fits the week). The cabinet page draws them in place; the star page opens the same new-cabinet form as a box.
import { esc } from '../ui.js';
import { YT_CHANNELS } from '../stars/cabinets.js';

export const CH_NAME = { Scribbles: 'SCRIBBLES', Anovelty: 'ANOVELTY', LostInThoughtMindAdrift: 'MIND ADRIFT' };
export const chName = (c) => CH_NAME[c] || 'NO CHANNEL';
export const chOptions = (cur, none = 'NO CHANNEL') => `<option value="">${esc(none)}</option>${YT_CHANNELS.map((c) => `<option value="${esc(c)}"${c === cur ? ' selected' : ''}>${esc(chName(c))}</option>`).join('')}`;

/** The NEW CABINET fields (a genre: Horror shorts, Longform anime breakdown). */
export function newCabHtml() {
  return `<div class="ui-k yf-h">NEW CABINET</div>
    <label class="yf-fld"><span>NAME · A GENRE, E.G. HORROR SHORTS</span><input name="name" maxlength="40" autocomplete="off" required></label>
    <label class="yf-fld"><span>DEFAULT CHANNEL · NEW VIDEOS IN IT TAKE THIS</span><select name="channel">${chOptions('Scribbles')}</select></label>
    <label class="yf-fld"><span>KEEP IN THE RANKING</span><select name="rank"><option value="auto">AUTO · NO FOR SCRIBBLES (PORTFOLIO)</option><option value="yes">YES</option><option value="no">NO · PORTFOLIO</option></select></label>`;
}
/** What the form says: { name, channel, rank } (rank undefined = auto). */
export function readNewCab(form) {
  const f = new FormData(form);
  const rank = f.get('rank') === 'yes' ? true : f.get('rank') === 'no' ? false : undefined;
  return { name: String(f.get('name') || '').trim(), channel: String(f.get('channel') || '') || null, rank };
}

/** The new-cabinet form as a box over the page. Resolves { name, channel, rank } or null. */
export function askNewCab(host = document.body) {
  return new Promise((resolve) => {
    const box = document.createElement('form');
    box.className = 'pg-ask yf-box';
    box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'New cabinet');
    box.innerHTML = `${newCabHtml()}<div class="yf-row"><button class="ui-btn pri" type="submit">MAKE CABINET</button><button class="ui-btn" type="button" data-x>CANCEL</button></div>`;
    const done = (v) => { box.remove(); resolve(v); };
    box.addEventListener('submit', (e) => { e.preventDefault(); const v = readNewCab(box); if (v.name) done(v); });
    box.querySelector('[data-x]').addEventListener('click', () => done(null));
    box.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); done(null); } });
    host.appendChild(box); box.querySelector('input').focus();
  });
}
