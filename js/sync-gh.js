// Git Data API client for whole-app sync (docs/plans/sync.md). Talks to the PRIVATE data repo only: one commit per sync
// (ref -> blobs -> tree -> commit -> ref), reads through the tree listing so only changed files are fetched.
// Plain functions over an injectable `fetch`, so tests can run against an in-memory fake GitHub.

const API = 'https://api.github.com';
const BRANCH_FALLBACK = 'main';

export class GhError extends Error {
  constructor(message, status) { super(message); this.status = status; }
}

export function explain(status) {
  if (status === 401) return 'The token was refused (expired or mistyped).';
  if (status === 403) return 'The token cannot write to that repo (give it Contents: Read and write).';
  if (status === 404) return 'Repo not found, or the token cannot see it.';
  if (status === 409) return 'The repo is empty or changed underneath; try again.';
  if (status === 422) return 'GitHub refused the update (the repo moved on); try again.';
  return `GitHub said ${status}.`;
}

export const toB64 = (bytes) => {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
};
export const fromB64 = (b64) => Uint8Array.from(atob(b64.replace(/\s/g, '')), (ch) => ch.charCodeAt(0));
export const textToBytes = (s) => new TextEncoder().encode(s);
export const bytesToText = (b) => new TextDecoder().decode(b);

/** A client bound to one repo + token. `f` is the fetch to use (default: global fetch). */
export function client(cfg, f = (...a) => fetch(...a)) {
  const base = `${API}/repos/${cfg.repo}`;

  async function call(method, path, body, accept = 'application/vnd.github+json') {
    const res = await f(base + path, {
      method, cache: 'no-store',
      headers: { Accept: accept, Authorization: `Bearer ${cfg.token}`, 'X-GitHub-Api-Version': '2022-11-28', ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    return res;
  }
  async function json(method, path, body) {
    const res = await call(method, path, body);
    if (!res.ok) throw new GhError(explain(res.status), res.status);
    return res.json();
  }

  return {
    /** Repo facts. `private` must be true before anything is sent. */
    async repoInfo() {
      const res = await call('GET', '');
      if (!res.ok) throw new GhError(explain(res.status), res.status);
      const j = await res.json();
      return { private: !!j.private, branch: j.default_branch || BRANCH_FALLBACK, empty: j.size === 0 };
    },

    /** The branch tip commit sha, or null when the branch does not exist yet (an empty repo). */
    async head(branch) {
      const res = await call('GET', `/git/ref/heads/${encodeURIComponent(branch)}`);
      if (res.status === 404 || res.status === 409) return null;
      if (!res.ok) throw new GhError(explain(res.status), res.status);
      return (await res.json()).object.sha;
    },

    /** { treeSha, files: { path: blobSha } } for a commit (empty when there is no commit). */
    async tree(commitSha) {
      if (!commitSha) return { treeSha: null, files: {} };
      const c = await json('GET', `/git/commits/${commitSha}`);
      const t = await json('GET', `/git/trees/${c.tree.sha}?recursive=1`);
      if (t.truncated) throw new GhError('The data repo has too many files to list; ask for help.', 0);
      const files = {};
      for (const e of t.tree) if (e.type === 'blob') files[e.path] = e.sha;
      return { treeSha: c.tree.sha, files };
    },

    /** The bytes of one file by blob sha (raw media type: works over 1 MB too). */
    async blob(sha) {
      const res = await call('GET', `/git/blobs/${sha}`, null, 'application/vnd.github.raw+json');
      if (!res.ok) throw new GhError(explain(res.status), res.status);
      return new Uint8Array(await res.arrayBuffer());
    },

    /** An empty repo has no commit, and the Git Data API refuses it: make the first commit through the contents API. */
    async seed(branch) {
      const res = await call('PUT', '/contents/README.md', {
        message: 'Start the data repo', branch,
        content: toB64(textToBytes('Private data for the Vaults app. Written by the app; edit through the app.\n')),
      });
      if (!res.ok) throw new GhError(explain(res.status), res.status);
    },

    /** Create a blob from bytes, returns its sha. */
    async createBlob(bytes) {
      const j = await json('POST', '/git/blobs', { content: toB64(bytes), encoding: 'base64' });
      return j.sha;
    },

    /**
     * One commit that applies `changes` on top of `parent` (commit sha or null for the first commit).
     * changes: { path: Uint8Array | null } (null removes the path). Returns the new commit sha.
     */
    async commit(parent, treeSha, changes, message) {
      const entries = [];
      for (const [path, bytes] of Object.entries(changes)) {
        if (bytes === null) entries.push({ path, mode: '100644', type: 'blob', sha: null });
        else entries.push({ path, mode: '100644', type: 'blob', sha: await this.createBlob(bytes) });
      }
      const t = await json('POST', '/git/trees', { ...(treeSha ? { base_tree: treeSha } : {}), tree: entries });
      const c = await json('POST', '/git/commits', { message, tree: t.sha, parents: parent ? [parent] : [] });
      return c.sha;
    },

    /** How `head` relates to `base`: 'ahead' | 'behind' | 'identical' | 'diverged' (GitHub's compare). Used to spot a stale ref read. */
    async compare(base, head) {
      const res = await call('GET', `/compare/${encodeURIComponent(base)}...${encodeURIComponent(head)}?per_page=1`);
      if (!res.ok) throw new GhError(explain(res.status), res.status);
      return (await res.json()).status;
    },

    /**
     * Point the branch at `commitSha`. Returns { ok: true } or { conflict: true } when it is not a fast-forward (somebody
     * pushed in between), so the caller pulls again and retries. First commit in an empty repo creates the ref.
     */
    async moveBranch(branch, commitSha, existed) {
      const res = existed
        ? await call('PATCH', `/git/refs/heads/${encodeURIComponent(branch)}`, { sha: commitSha, force: false })
        : await call('POST', '/git/refs', { ref: `refs/heads/${branch}`, sha: commitSha });
      if (res.status === 409 || res.status === 422) return { conflict: true };
      if (!res.ok) throw new GhError(explain(res.status), res.status);
      return { ok: true };
    },
  };
}
