import { BadGatewayException, BadRequestException } from '@nestjs/common';

// Writes files to the website's repository in one commit. Cloudflare then tests and publishes the website by itself.
// Only the two folders below can ever be written, whatever the caller asks for.
const REPO = 'https://api.github.com/repos/openinkhub/openinkhub.io';
const BRANCH = 'main';
const ALLOWED = /^(content\/engine\/(article|guest-post|business-profile)\/[a-z0-9-]{3,80}\.json|static\/images\/engine\/[a-z0-9-]{3,80}\.webp)$/;
export interface SiteFile { path: string; content: Buffer | null } // null = delete

async function gh(token: string, method: string, path: string, body?: unknown): Promise<{ status: number; data: any }> {
  let res: Response;
  try {
    res = await fetch(REPO + path, { method, headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'openink-engine', ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(20000) });
  } catch { throw new BadGatewayException('GitHub did not answer. Nothing was published. Try again in a minute.'); }
  return { status: res.status, data: await res.json().catch(() => ({})) };
}

function need(r: { status: number; data: any }, what: string): any {
  if (r.status < 300) return r.data;
  if (r.status === 401) throw new BadRequestException('GitHub refused the access token. It may have expired. Make a new one and save it in Global API Settings.');
  if (r.status === 403 || r.status === 404) throw new BadRequestException('The GitHub token may not write to the website. It needs the repository openinkhub.io with "Contents: Read and write".');
  throw new BadGatewayException(`GitHub could not ${what} (HTTP ${r.status}).`);
}

// Creates an unused scrap of text in the repository: that proves the token may write, and changes nothing on the website.
export async function testSiteToken(token: string): Promise<void> {
  need(await gh(token, 'POST', '/git/blobs', { content: 'token test', encoding: 'utf-8' }), 'test the token');
}

export async function commitSiteFiles(token: string, files: SiteFile[], message: string): Promise<string> {
  for (const f of files) if (!ALLOWED.test(f.path)) throw new BadRequestException('That file may not be written to the website.');
  const blobs = new Map<string, string>();
  for (const f of files) if (f.content) blobs.set(f.path, need(await gh(token, 'POST', '/git/blobs', { content: f.content.toString('base64'), encoding: 'base64' }), 'store the file').sha);
  for (let i = 0; i < 4; i++) {
    const head = need(await gh(token, 'GET', `/git/ref/heads/${BRANCH}`), 'read the website').object.sha;
    const base = need(await gh(token, 'GET', `/git/commits/${head}`), 'read the website').tree.sha;
    const tree: any[] = [];
    for (const f of files) {
      if (f.content) tree.push({ path: f.path, mode: '100644', type: 'blob', sha: blobs.get(f.path) });
      else { // deleting a file that is not there is an error for GitHub
        const r = await gh(token, 'GET', `/contents/${f.path}?ref=${head}`);
        if (r.status !== 404) { need(r, 'read the website'); tree.push({ path: f.path, mode: '100644', type: 'blob', sha: null }); }
      }
    }
    if (!tree.length) return head;
    const t = need(await gh(token, 'POST', '/git/trees', { base_tree: base, tree }), 'prepare the change').sha;
    const who = { name: 'Openinkhub', email: 'noreply@openinkhub.io' };
    const c = need(await gh(token, 'POST', '/git/commits', { message, tree: t, parents: [head], author: who, committer: who }), 'save the change').sha;
    const u = await gh(token, 'PATCH', `/git/refs/heads/${BRANCH}`, { sha: c, force: false });
    if (u.status < 300) return c;
    if (u.status !== 409 && u.status !== 422) need(u, 'publish the change');
    await new Promise((r) => setTimeout(r, 400 * (i + 1))); // someone else changed the website at the same moment: start again from their version
  }
  throw new BadGatewayException('The website was being changed at the same time. Nothing was published. Try again in a minute.');
}
