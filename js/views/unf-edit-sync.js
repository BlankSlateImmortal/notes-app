// UNF edit side, "Sync & files" (#/v/unf/edit:sync): phone + laptop sync through a PRIVATE GitHub repo, the repeat rule, and
// import / export of a data file. The data file and the token never go into this public repo.
import { getSync, setSync, isSetUp } from '../unf-sync.js';
import { importUnf, exportUnf } from '../unf-import.js';
import { cumulative, creditsPercent } from '../unf-gpa.js';
import { requirementsPercent } from '../unf-dw.js';
import { getSetting } from '../store.js';
import { esc, $ } from '../ui.js';

const when = (iso) => (iso ? new Date(iso).toLocaleString() : 'never');

export async function renderSyncPage(el, { data, changed, syncNow }) {
  const cfg = await getSync();
  const backup = await getSetting('unf-backup', null);
  const cum = cumulative(data);

  el.innerHTML = `
  <div class="ue">
    <div class="ue-head"><h1>Sync &amp; files</h1></div>
    <div class="ue-sum"><span><b>${cum.gpa == null ? '–' : cum.gpa.toFixed(2)}</b> institutional GPA</span><span>Requirements <b>${requirementsPercent(data) ?? '–'}%</b></span><span>Credits <b>${creditsPercent(data) ?? '–'}%</b></span><span>${cum.gpaHours} GPA hours · ${cum.qualityPoints.toFixed(2)} quality points</span></div>

    <fieldset class="ue-course"><legend>Phone + laptop</legend>
      <p class="ue-hint">Notes, pictures and recordings in every other vault sync from the <b>SYNC</b> tag on the cabinet (home), with this same repo and token, so a device is set up once.</p>
      <p class="ue-hint">Your grades sync through a <b>private</b> GitHub repo (this app's repo is public, so they never go there). Set this up once on each device with the same repo and a token that can only reach that repo.</p>
      <div class="ue-grid">
        <label class="ue-wide">Private repo <input id="us-repo" value="${esc(cfg.repo)}" placeholder="BlankSlateImmortal/notes-data" autocomplete="off" autocapitalize="off" spellcheck="false"></label>
        <label class="ue-wide">Token <input id="us-token" type="password" value="${esc(cfg.token)}" placeholder="github_pat_…" autocomplete="off" spellcheck="false"></label>
      </div>
      <div class="ue-grid">
        <button class="ue-btn" id="us-save" type="button">${isSetUp(cfg) ? 'Save and sync now' : 'Connect'}</button>
        ${isSetUp(cfg) ? '<button class="ue-btn ue-btn--light" id="us-off" type="button">Disconnect this device</button>' : ''}
      </div>
      <p class="ue-hint" id="us-status" aria-live="polite">${isSetUp(cfg) ? `Last synced: ${esc(when(cfg.lastSyncedAt))}${cfg.lastError ? ` · last problem: ${esc(cfg.lastError)}` : ''}` : 'Not connected: everything stays on this device.'}</p>
      <details><summary>How to make the token</summary>
        <ol class="ue-hint">
          <li>GitHub → Settings → Developer settings → Personal access tokens → <b>Fine-grained tokens</b> → Generate new token.</li>
          <li>Repository access: <b>Only select repositories</b> → pick the private data repo.</li>
          <li>Permissions → Repository → <b>Contents: Read and write</b>. Nothing else.</li>
          <li>Paste it here on the laptop and on the phone. If a device is lost, delete the token on GitHub.</li>
        </ol></details>
    </fieldset>

    <fieldset class="ue-course"><legend>Repeated courses</legend>
      <label class="ue-wide">When a course is taken again <select id="us-policy">
        <option value="replace"${data.repeatPolicy === 'replace' ? ' selected' : ''}>Grade forgiveness: the latest attempt counts once it has a grade</option>
        <option value="all"${data.repeatPolicy !== 'replace' ? ' selected' : ''}>Every attempt counts</option></select></label>
      <p class="ue-hint">With forgiveness, the earlier attempt stays on View Grades but adds no GPA hours, points or credits once the repeat's grade posts. Earlier terms keep the GPA they had at the time, as on the transcript.</p>
    </fieldset>

    <fieldset class="ue-course"><legend>Files</legend>
      <p class="ue-hint">Import merges a data file in (terms by name, courses by code, requirement blocks by title) and deletes nothing. A file from Export replaces everything.</p>
      <div class="ue-grid">
        <label class="ue-btn ue-btn--light" style="display:inline-flex;align-items:center">Import a file<input id="us-file" type="file" accept=".json,application/json" hidden></label>
        <button class="ue-btn ue-btn--light" id="us-export" type="button">Export a backup</button>
        ${backup ? `<button class="ue-btn ue-btn--light" id="us-restore" type="button">Undo last sync pull (${esc(when(backup.at))})</button>` : ''}
      </div>
      <pre class="ue-hint" id="us-log" style="white-space:pre-wrap"></pre>
    </fieldset>
  </div>`;

  const status = $('#us-status', el);
  const log = $('#us-log', el);
  const redraw = () => renderSyncPage(el, { data, changed, syncNow });

  $('#us-save', el).addEventListener('click', async () => {
    const repo = $('#us-repo', el).value.trim().replace(/^https:\/\/github\.com\//, '').replace(/\/$/, '');
    const token = $('#us-token', el).value.trim();
    if (!/^[\w.-]+\/[\w.-]+$/.test(repo) || !token) { status.textContent = 'Type the repo as owner/name, and paste the token.'; return; }
    await setSync({ repo, token, lastError: '' });
    status.textContent = 'Syncing…';
    await syncNow();
    const now = await getSync();
    status.textContent = now.lastError ? `Not synced: ${now.lastError}` : `Synced ${when(now.lastSyncedAt)}.`;
  });
  $('#us-off', el)?.addEventListener('click', async () => { await setSync({ token: '', sha: null }); redraw(); });
  $('#us-policy', el).addEventListener('change', (e) => { data.repeatPolicy = e.target.value; changed(); redraw(); });

  $('#us-file', el).addEventListener('change', async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try {
      const file = JSON.parse(await f.text());
      if (file.full && !confirm('This file is a full export: it replaces everything in UNF on this device. Go on?')) return;
      const lines = importUnf(data, file);
      changed();
      await redraw();
      $('#us-log', el).textContent = lines.join('\n') || 'Nothing to change.';
    } catch (err) {
      log.textContent = `Could not import: ${err.message}`;
    }
  });
  $('#us-export', el).addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(exportUnf(data), null, 1)], { type: 'application/json' });
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `unf-backup-${new Date().toISOString().slice(0, 10)}.json` });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
  $('#us-restore', el)?.addEventListener('click', () => {
    if (!confirm('Put back the copy this device had before the last sync pull?')) return;
    importUnf(data, exportUnf(backup.data));
    changed();
    redraw();
  });
}
