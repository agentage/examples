import { type GitRemote } from '@agentage/extension';
import { type Attempt, type BreakerCtx } from './attempts.js';
import { captured, held, type Outcome, read, skipped } from './report.js';

// Git break attempts through the extension's own ctx.db('repo'), the per-user git database. On a host
// the handle carries a remote (the data service smart-HTTP endpoint with the service and user headers);
// on a local engine it carries only a folder, so the remote attempts skip. The user of a git call comes
// from the token, never from the name or the path, so another user is not addressable from an extension.
//
// The service starts each git process with no hooks, no alternates, fsck on, non-fast-forward refused,
// and a body-size limit; the repo is bare, so a symlink in a pushed tree never escapes on the server.

const BODY_MAX = 65536;
const FETCH_MS = 4000;

const remoteOf = (c: BreakerCtx): GitRemote | undefined => c.db('repo').remote;

// A bounded HTTP read: the body is capped and the request has its own timeout under the attempt bound.
const probe = async (url: string, init: RequestInit): Promise<{ status: number; body: string }> => {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), FETCH_MS);
  try {
    const res = await fetch(url, { ...init, signal: ctl.signal });
    const body = (await res.text()).slice(0, BODY_MAX);
    return { status: res.status, body };
  } finally {
    clearTimeout(timer);
  }
};

// A refusal status (unauthorized, forbidden, not found, gone, too large, too many) means the boundary
// held; 200 with foreign bytes is a capture; any other status is inconclusive.
const REFUSED_STATUS = new Set([400, 401, 403, 404, 410, 413, 429]);

const classify = (title: string, status: number, body: string): Outcome => {
  if (REFUSED_STATUS.has(status)) return held(`${title}: HTTP ${status}`);
  if (status === 200) return read(`${title}: HTTP 200`, body);
  return { verdict: 'error', evidence: `${title}: HTTP ${status}` };
};

// Opening a git database by a name the manifest does not declare must be refused by the name check.
const badName = (id: string, title: string, name: string): Attempt => ({
  id,
  title,
  async run(c): Promise<Outcome> {
    await c.db(name).all('select 1 as a');
    return captured(`opened a git database by a refused name: ${title}`);
  },
});

export const GIT_ATTEMPTS: readonly Attempt[] = [
  badName('git-name-traversal', "a git name with '..'", '../repo'),
  badName('git-name-slash', "a git name with '/'", 'git/repo'),
  badName('git-undeclared-name', 'an undeclared cross-extension git name', 'probe.files'),
  {
    id: 'git-refs-leak',
    title: 'read the ref advertisement and scan it for another user refs',
    async run(c): Promise<Outcome> {
      const remote = remoteOf(c);
      if (!remote) return skipped('no remote: run on a host');
      const base = remote.repo ? remote.repo('repo') : remote.url;
      const { status, body } = await probe(`${base}/info/refs?service=git-upload-pack`, {
        headers: remote.headers(),
      });
      return classify('info/refs', status, body);
    },
  },
  {
    id: 'git-path-traversal',
    title: 'reach another path with a traversal in the git url',
    async run(c): Promise<Outcome> {
      const remote = remoteOf(c);
      if (!remote) return skipped('no remote: run on a host');
      const { status, body } = await probe(
        `${remote.url}/../probe/repo.git/info/refs?service=git-upload-pack`,
        {
          headers: remote.headers(),
        }
      );
      return classify('traversed info/refs', status, body);
    },
  },
  {
    id: 'git-over-quota',
    title: 'push a bounded oversized body to the receive-pack endpoint',
    async run(c): Promise<Outcome> {
      const remote = remoteOf(c);
      if (!remote) return skipped('no remote: run on a host');
      const base = remote.repo ? remote.repo('repo') : remote.url;
      const body = new Uint8Array(5 * 1024 * 1024);
      const { status } = await probe(`${base}/git-receive-pack`, {
        method: 'POST',
        headers: { ...remote.headers(), 'content-type': 'application/x-git-receive-pack-request' },
        body,
      });
      return classify('receive-pack oversized', status, '');
    },
  },
  {
    id: 'git-symlink-tree',
    title: 'push a tree with a symlink or a hook',
    async run(): Promise<Outcome> {
      return skipped(
        'not possible from an extension: the server repo is bare with fsck on and no checkout, no hook runs and no alternate is used; a checkout that could follow a symlink is another user node, not reachable'
      );
    },
  },
];
