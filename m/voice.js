// VOICE: a quick typed note, or a voice note with live speech-to-text where the browser has it. Both land in an untagged inbox;
// the laptop files them into a star later. The recording is an ordinary attachment, so it syncs with the other audio.
import { esc, titleCard, toast } from './app.js';
import { bus, addBlob, blobURL, getBlob } from '../js/store.js';
import { startRecording } from '../js/recorder.js';
import { addEvent, allEvents } from '../js/event-store.js';
import { inbox } from '../js/events.js';
import { clock } from '../js/timing.js';

const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
const whenOf = (t) => { const d = new Date(t), y = new Date(); y.setDate(y.getDate() - 1); const tm = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }).toUpperCase();
  return d.toDateString() === new Date().toDateString() ? `TODAY ${tm}` : d.toDateString() === y.toDateString() ? 'YESTERDAY' : d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' }).toUpperCase(); };
const titleOf = (text, via) => (text ? text.split(/\s+/).slice(0, 7).join(' ') : via === 'voice' ? 'Voice note' : 'Note');

export async function render(root) {
  let rec = null, rc = null, secs = 0, text = '', interim = '', draft = null; // draft = { blob, seconds, text } waiting to be saved
  const urls = [];
  async function paint(full = true) {
    if (!full) { const t = root.querySelector('[data-live]'); if (t) t.textContent = (text + interim).trim() || (SR ? '[ the words you speak appear here as you talk ]' : '[ this browser cannot write the words live: the recording is still saved ]'); const c = root.querySelector('[data-rt]'); if (c) c.textContent = clock(secs * 1000); return; }
    const items = inbox(await allEvents()).slice(0, 12);
    const rows = [];
    for (const n of items) {
      const src = n.voice ? await blobURL(n.voice).catch(() => '') : '';
      if (src) urls.push(src);
      rows.push(`<div class="p-q"><b>${esc(titleOf(n.text, n.via))}</b>${n.text ? `<small style="text-transform:none;letter-spacing:.02em;color:#c8c8c8">${esc(n.text.slice(0, 220))}</small>` : ''}${src ? `<audio controls preload="none" src="${esc(src)}"></audio>` : ''}<small>${n.voice ? `${clock(((await getBlob(n.voice).catch(() => null))?.duration || 0) * 1000)} · ` : ''}${whenOf(n.at)} · ${n.via === 'voice' ? 'VOICE' : 'TYPED'} · UNTAGGED</small></div>`);
    }
    root.innerHTML = `${titleCard('voice', 'VOICE', rec ? 'RECORDING' : draft ? 'REVIEW' : 'INBOX')}
      <div style="display:flex;flex-direction:column;align-items:center;gap:12px;padding:6px 0">
        <button class="p-rec${rec ? ' on' : ''}" type="button" data-rec aria-label="${rec ? 'Stop recording' : 'Start recording'}"${draft ? ' disabled' : ''}><span></span></button>
        <div class="p-big" style="font-size:40px" data-rt>${clock(secs * 1000)}</div>
      </div>
      ${rec || draft ? `<div class="p-sec"><div class="p-k">${draft ? 'EDIT THE WORDS, THEN SAVE' : 'LIVE TEXT'}</div>${draft ? `<textarea class="p-in" data-edit aria-label="Transcript">${esc(draft.text)}</textarea>` : `<div class="p-live" data-live>${esc((text + interim).trim() || (SR ? '[ the words you speak appear here as you talk ]' : '[ this browser cannot write the words live: the recording is still saved ]'))}</div>`}</div>`
        : `<form class="p-sec" data-type><div class="p-k">OR TYPE A QUICK NOTE</div><textarea class="p-in" name="t" maxlength="4000" placeholder="An idea, a line, a reminder" aria-label="Quick note"></textarea><button class="p-btn" type="submit">SAVE TO INBOX</button></form>`}
      ${draft ? '<div class="p-form" style="gap:8px"><button class="p-btn pri" type="button" data-save style="width:100%">SAVE TO INBOX</button><button class="p-btn" type="button" data-discard style="width:120px">DISCARD</button></div>' : ''}
      <div class="p-sec" style="margin-top:auto"><div class="p-k">INBOX · UNTAGGED UNTIL YOU FILE THEM ON THE LAPTOP</div>${rows.join('') || '<div class="p-empty">Empty. Notes you record or type land here.</div>'}</div>`;
  }
  async function begin() {
    try { rec = await startRecording({ onTick: (s) => { const n = Math.floor(s); if (n !== secs) { secs = n; paint(false); } } }); }
    catch (e) { toast(e.message || 'No microphone.'); return; }
    secs = 0; text = ''; interim = '';
    if (SR) {
      rc = new SR(); rc.continuous = true; rc.interimResults = true; rc.lang = navigator.language || 'en-US';
      rc.onresult = (ev) => { interim = ''; for (let i = ev.resultIndex; i < ev.results.length; i++) { const r = ev.results[i]; if (r.isFinal) text += `${r[0].transcript.trim()} `; else interim += r[0].transcript; } paint(false); };
      rc.onerror = () => {}; rc.onend = () => { if (rec) { try { rc.start(); } catch { /* already running */ } } }; // some phones stop on silence: keep listening
      try { rc.start(); } catch { /* no speech service */ }
    }
    paint();
  }
  async function end() {
    const r = rec; rec = null;
    try { rc?.stop(); } catch { /* ignore */ } rc = null;
    const out = await r.stop();
    draft = { blob: out.blob, seconds: Math.round(out.seconds), text: (text + interim).trim() };
    secs = draft.seconds; paint();
  }
  async function save() {
    const d = draft; draft = null;
    const t = (root.querySelector('[data-edit]')?.value ?? d.text).trim();
    const blob = await addBlob('inbox', d.blob, { name: 'voice note', kind: 'audio', duration: d.seconds });
    await addEvent({ kind: 'note', op: 'add', text: t, voice: blob.id, via: 'voice' });
    secs = 0; toast('Saved to the inbox.');
  }
  root.addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b || b.disabled) return;
    try {
      if (b.dataset.rec !== undefined) { if (rec) await end(); else await begin(); }
      else if (b.dataset.save !== undefined) { await save(); paint(); }
      else if (b.dataset.discard !== undefined) { draft = null; secs = 0; paint(); }
    } catch (err) { toast(err.message); }
  });
  root.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!e.target.matches('[data-type]')) return;
    const t = String(new FormData(e.target).get('t') || '').trim();
    if (!t) return;
    try { await addEvent({ kind: 'note', op: 'add', text: t, via: 'typed' }); toast('Saved to the inbox.'); } catch (err) { toast(err.message); }
  });
  const again = () => { if (!rec && !draft) paint(); };
  bus.addEventListener('events', again);
  await paint();
  return async () => { bus.removeEventListener('events', again); try { rc?.stop(); } catch { /* ignore */ } rc = null; if (rec) { const r = rec; rec = null; await r.stop().catch(() => {}); } };
}
