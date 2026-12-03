// The Sync sheet (docs/plans/sync.md 2.1): connect this device to the private data repo, see what the last run did, sync now.
// Opened from the SYNC tag on the cabinet and from the header line on the home. Repo + token are the same ones School -> Edit
// uses ('unf-sync' setting), so a device is set up once.
import { bus, pendingCount, getSetting, setSetting, saveNote } from './store.js';
import { getSync, setSync, isSetUp } from './unf-sync.js';
import { syncNow, syncStatus } from './sync-run.js';
import { latestBackup, previewSync, MEDIA_MODE_KEY } from './sync.js';
import { storageReport, requestPersistence, fetchAllStubs } from './media-fetch.js';
import { mb } from './media-store.js';
import { lifeSummary } from './life/sync.js';
import * as db from './db.js';
import { esc } from './ui.js';

const when = (iso) => (iso ? new Date(iso).toLocaleString() : 'never');
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

/** One short line for a run's result, e.g. "2 notes in, 1 out · 1 attachment sent". */
export function summaryLine(s) {
  if (!s || s.status !== 'synced') return '';
  const parts = [];
  if (s.pulled) parts.push(`${plural(s.pulled, 'note')} received`);
  if (s.pushed) parts.push(`${plural(s.pushed, 'note')} sent`);
  if (s.blobsDown) parts.push(`${plural(s.blobsDown, 'attachment')} received`);
  if (s.blobsUp) parts.push(`${plural(s.blobsUp, 'attachment')} sent`);
  if (s.blobsLazy) parts.push(`${plural(s.blobsLazy, 'song')} left in the repo until played`);
  if (s.blobsFailed) parts.push(`${plural(s.blobsFailed, 'attachment')} could not be fetched yet (it will try again)`);
  for (const t of s.tooBig || []) parts.push(t);
  if (s.life && (s.life.pushed || s.life.pulled || s.life.backups?.length || s.life.tracked)) parts.push(lifeSummary(s.life));
  if (s.lifeError) parts.push(`Life data could not sync: ${s.lifeError}`);
  if (s.conflicts) parts.push(`${plural(s.conflicts, 'note')} edited on both sides: the older version was kept as "(other version)"`);
  return parts.length ? parts.join(' · ') : 'Nothing new on either side.';
}

/** The words for the header / tag: { text, tone } with tone off | busy | ok | wait | bad. */
export function describe(state, pending, cfg) {
  if (!isSetUp(cfg)) return { text: 'Sync: off', tone: 'off' };
  if (state.status === 'running') return { text: state.progress && state.progress.total ? `Syncing… ${state.progress.done}/${state.progress.total} attachments` : 'Syncing…', tone: 'busy' };
  if (state.status === 'error') return { text: 'Sync problem', tone: 'bad' };
  if (state.status === 'offline' || (typeof navigator !== 'undefined' && navigator.onLine === false)) return { text: pending ? `Offline · ${pending} waiting` : 'Offline', tone: 'wait' };
  if (pending) return { text: `${plural(pending, 'change')} waiting`, tone: 'wait' };
  return { text: 'Synced', tone: 'ok' };
}

let openSheet = null;

export async function openSyncPanel() {
  if (openSheet) { openSheet.querySelector('input')?.focus(); return; }
  const back = document.createElement('div');
  back.className = 'sy-back';
  back.innerHTML = '<div class="sy-sheet" role="dialog" aria-modal="true" aria-labelledby="sy-title"></div>';
  document.body.appendChild(back);
  openSheet = back;
  const sheet = back.firstElementChild;
  const previousFocus = document.activeElement;

  async function draw(keepInputs = null) {
    const cfg = await getSync();
    const st = syncStatus();
    const ss = await getSetting('sync-state', null);
    const backup = latestBackup(await getSetting('sync-backup', []));
    const pending = await pendingCount();
    const d = describe(st, pending, cfg);
    const on = isSetUp(cfg);
    const mode = await getSetting(MEDIA_MODE_KEY, 'auto');
    const sr = await storageReport();
    const line = summaryLine(st.summary);
    sheet.innerHTML = `
      <header><h2 id="sy-title">Sync</h2><button class="sy-x" type="button" data-sy="close" aria-label="Close">✕</button></header>
      <p class="sy-now sy-${d.tone}" aria-live="polite"><i></i><b>${esc(d.text)}</b>${st.status === 'error' ? ` — ${esc(st.message)}` : ''}</p>
      ${on ? `<p class="sy-hint">Last synced: ${esc(when(st.at || ss?.lastSyncedAt))}${line ? `<br>${esc(line)}` : ''}</p>` : '<p class="sy-hint">Not connected: everything stays on this device. Connect a <b>private</b> GitHub repo and your notes, pictures and recordings follow you between phone and laptop, even if you write on both while apart.</p>'}
      <label>Private repo <input id="sy-repo" value="${esc(keepInputs?.repo ?? cfg.repo)}" placeholder="BlankSlateImmortal/notes-data" autocomplete="off" autocapitalize="off" spellcheck="false"></label>
      <label>Token <input id="sy-token" type="password" value="${esc(keepInputs?.token ?? cfg.token)}" placeholder="github_pat_…" autocomplete="off" spellcheck="false"></label>
      <p class="sy-hint" id="sy-msg" aria-live="polite"></p>
      <div class="sy-row">
        <button class="sy-btn" type="button" data-sy="save">${on ? 'Save and sync now' : 'Connect'}</button>
        ${on ? '<button class="sy-btn sy-btn--light" type="button" data-sy="now">Sync now</button><button class="sy-btn sy-btn--light" type="button" data-sy="off">Disconnect this device</button>' : ''}
      </div>
      ${on ? `<label>Big songs on this device
        <select id="sy-media">
          <option value="auto"${mode === 'auto' ? ' selected' : ''}>Automatic: phones fetch a song when first played, computers keep every file</option>
          <option value="all"${mode === 'all' ? ' selected' : ''}>Keep every song here (uses more space)</option>
          <option value="lazy"${mode === 'lazy' ? ' selected' : ''}>Fetch each song when first played</option>
        </select></label>
      <p class="sy-hint">${sr.used != null ? `This app uses ${esc(mb(sr.used))}${sr.quota ? ` of about ${esc(mb(sr.quota))} available` : ''}. ` : ''}${sr.persisted ? 'The browser will keep these files when space runs low.' : sr.persisted === false ? 'The browser may clear these files if the device runs low on space. <button class="sy-btn sy-btn--light" type="button" data-sy="persist">Ask it to keep them</button>' : ''} Songs over 100 MB are not synced.</p>` : ''}
      ${backup ? `<div class="sy-row"><button class="sy-btn sy-btn--light" type="button" data-sy="undo">Undo the last sync's changes to ${plural(backup.notes.length, 'note')} (${esc(when(backup.at))})</button></div>` : ''}
      <details><summary>How to make the token</summary>
        <ol class="sy-hint">
          <li>GitHub → Settings → Developer settings → Personal access tokens → <b>Fine-grained tokens</b> → Generate new token.</li>
          <li>Repository access: <b>Only select repositories</b> → pick the private data repo.</li>
          <li>Permissions → Repository → <b>Contents: Read and write</b>. Nothing else.</li>
          <li>Paste it here on each device. If a device is lost, delete the token on GitHub.</li>
        </ol>
        <p class="sy-hint">The repo must be private: the app refuses to sync to a public one. Grades (School) use the same repo and token, in their own file. Spotify details and device settings never leave this device.</p>
      </details>`;
  }

  const val = () => ({ repo: sheet.querySelector('#sy-repo')?.value ?? '', token: sheet.querySelector('#sy-token')?.value ?? '' });
  const msg = (t) => { const m = sheet.querySelector('#sy-msg'); if (m) m.textContent = t; };

  async function run() {
    msg('Syncing…');
    const r = await syncNow();
    if (r.status === 'error') { await draw(val()); msg(''); }
    else if (r.status === 'offline') msg('No connection right now. It will sync when you are back online.');
    else { await draw(val()); msg(''); }
  }

  const onClick = async (e) => {
    const b = e.target.closest('[data-sy]');
    if (e.target === back) return close();
    if (!b) return;
    const act = b.dataset.sy;
    if (act === 'close') return close();
    if (act === 'save') {
      const repo = val().repo.trim().replace(/^https:\/\/github\.com\//, '').replace(/\.git$/, '').replace(/\/$/, '');
      const token = val().token.trim();
      if (!/^[\w.-]+\/[\w.-]+$/.test(repo) || !token) { msg('Type the repo as owner/name, and paste the token.'); return; }
      await setSync({ repo, token, lastError: '' });
      // A device that already holds notes joining a repo that already holds notes: show what will combine, before anything is written.
      const firstTime = !(await getSetting('sync-state', null));
      if (firstTime && (await db.all('notes')).length) {
        msg('Looking at what is in the repo…');
        let p = null;
        try { p = await previewSync(); } catch (err) { msg(err instanceof TypeError ? 'No connection to GitHub.' : err.message); return; }
        if (p && p.remoteNotes) {
          const lines = [
            `This device has ${plural(p.localNotes, 'note')}; the repo already has ${plural(p.remoteNotes, 'note')}.`,
            `They will be combined: ${p.send} will be sent, ${p.receive} received${p.both ? `, ${p.both} edited on both sides (the older version is kept as "(other version)")` : ''}.`,
            p.blobsUp || p.blobsDown ? `Attachments: ${p.blobsUp} sent, ${p.blobsDown} received.` : '',
            'Nothing is deleted. Go on?',
          ].filter(Boolean);
          if (!confirm(lines.join('\n\n'))) { msg('Not synced yet. Press Connect again when you are ready.'); return; }
        }
      }
      await run();
    } else if (act === 'now') await run();
    else if (act === 'persist') { const ok = await requestPersistence(); await draw(val()); msg(ok ? 'Done: the browser will keep your files.' : 'The browser said no. Installing the app to the home screen usually helps.'); }
    else if (act === 'off') { await setSync({ token: '', sha: null }); await draw(); }
    else if (act === 'undo') {
      const all = await getSetting('sync-backup', []);
      const entry = latestBackup(all);
      if (!entry || !confirm(`Put back the earlier version of ${plural(entry.notes.length, 'note')} that the sync at ${when(entry.at)} replaced? They will then sync to your other devices.`)) return;
      for (const n of entry.notes) await saveNote({ ...n }); // saved as a fresh edit, so it wins on the other device too
      await setSetting('sync-backup', all.slice(1));
      await draw();
      msg(`Put back ${plural(entry.notes.length, 'note')}.`);
    }
  };
  const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  const onBus = () => { if (!sheet.contains(document.activeElement) || document.activeElement === document.body) draw(val()); };

  function close() {
    bus.removeEventListener('sync', onBus);
    document.removeEventListener('keydown', onKey, true);
    back.remove();
    openSheet = null;
    previousFocus?.focus?.();
  }

  const onChange = async (e) => {
    if (e.target.id !== 'sy-media') return;
    await setSetting(MEDIA_MODE_KEY, e.target.value);
    if (e.target.value === 'all') {
      const r = await fetchAllStubs(({ done, total }) => msg(`Downloading songs… ${done}/${total}`));
      msg(r.total ? (r.failed ? `${r.done} songs downloaded, ${r.failed} could not be (try again when online).` : `${r.done} songs downloaded.`) : 'Saved.');
    } else msg('Saved.');
  };
  back.addEventListener('change', onChange);
  back.addEventListener('click', onClick);
  document.addEventListener('keydown', onKey, true);
  bus.addEventListener('sync', onBus);
  await draw();
  sheet.querySelector('input')?.focus();
}
