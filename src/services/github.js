// GitHub, for any number of accounts, each with its own personal access token.
const API = 'https://api.github.com';

async function gh(token, method, path, body) {
  const res = await fetch(API + path, {
    method,
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'Jarvis-desktop', ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined
  });
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`GitHub ${res.status}: ${data.message || 'request failed'}`);
  return data;
}

async function test(token) { const u = await gh(token, 'GET', '/user'); return { ok: true, login: u.login, name: u.name }; }

// What needs attention: review requests, your open PRs, assigned issues, unread notifications.
async function overview(token) {
  const q = s => gh(token, 'GET', `/search/issues?per_page=10&q=${encodeURIComponent(s)}`).then(r => r.items || []).catch(() => []);
  const [reviews, mine, assigned, notes] = await Promise.all([
    q('is:open is:pr review-requested:@me archived:false'),
    q('is:open is:pr author:@me archived:false'),
    q('is:open is:issue assignee:@me archived:false'),
    gh(token, 'GET', '/notifications?per_page=20').catch(() => [])
  ]);
  const item = i => ({ repo: i.repository_url.split('/repos/')[1], number: i.number, title: i.title, url: i.html_url, updated: i.updated_at });
  return {
    reviews: reviews.map(item), myPRs: mine.map(item), assigned: assigned.map(item),
    notifications: (notes || []).map(n => ({ repo: n.repository.full_name, title: n.subject.title, type: n.subject.type, reason: n.reason }))
  };
}

// Changes, always behind the user's OK.
async function act(token, { kind, repo, number, title, body }) {
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo || '')) throw new Error('Say which repository, as owner/name');
  switch (kind) {
    case 'comment': await gh(token, 'POST', `/repos/${repo}/issues/${number}/comments`, { body }); return `Commented on ${repo}#${number}.`;
    case 'issue': { const r = await gh(token, 'POST', `/repos/${repo}/issues`, { title, body }); return `Opened issue #${r.number} in ${repo}.`; }
    case 'merge': await gh(token, 'PUT', `/repos/${repo}/pulls/${number}/merge`, { merge_method: 'squash' }); return `Merged pull request #${number} in ${repo}.`;
    case 'close': await gh(token, 'PATCH', `/repos/${repo}/issues/${number}`, { state: 'closed' }); return `Closed ${repo}#${number}.`;
    default: throw new Error('Unknown GitHub action');
  }
}

// Every repository this account can see (its own, collaborations, its organisations), most recently pushed first.
async function repos(token, { pages = 3 } = {}) {
  const out = [];
  for (let page = 1; page <= pages; page++) {
    const list = await gh(token, 'GET', `/user/repos?per_page=100&page=${page}&sort=pushed&affiliation=owner,collaborator,organization_member`);
    out.push(...(list || []).map(r => ({ full: r.full_name, name: r.name, description: r.description || '', private: Boolean(r.private), pushed: r.pushed_at, url: r.html_url, branch: r.default_branch || 'main' })));
    if (!list || list.length < 100) break;
  }
  return out;
}

// Files whose contents match, in this account's own repositories and its organisations'.
async function searchCode(token, query, owners = []) {
  const scope = owners.filter(o => /^[\w.-]+$/.test(o)).map(o => `user:${o}`).join(' ');
  const r = await gh(token, 'GET', `/search/code?per_page=10&q=${encodeURIComponent(`${query} ${scope}`.trim())}`);
  return (r.items || []).map(i => ({ repo: i.repository.full_name, path: i.path, url: i.html_url }));
}

// What's new in one repository: latest commits, open pull requests, the last release and the last test run.
async function repoNews(token, full) {
  if (!/^[\w.-]+\/[\w.-]+$/.test(full || '')) throw new Error('Say which repository, as owner/name');
  const soft = p => gh(token, 'GET', p).catch(() => null);
  const [commits, pulls, release, runs] = await Promise.all([
    soft(`/repos/${full}/commits?per_page=5`), soft(`/repos/${full}/pulls?state=open&per_page=10`),
    soft(`/repos/${full}/releases/latest`), soft(`/repos/${full}/actions/runs?per_page=1`)
  ]);
  const run = runs && runs.workflow_runs && runs.workflow_runs[0];
  return {
    commits: (commits || []).map(c => ({ message: String(c.commit.message || '').split('\n')[0], author: (c.commit.author || {}).name || (c.author || {}).login || '', date: (c.commit.author || {}).date || '' })),
    pulls: (pulls || []).map(p => ({ number: p.number, title: p.title, author: (p.user || {}).login || '' })),
    release: release && release.tag_name ? { tag: release.tag_name, date: release.published_at } : null,
    run: run ? { name: run.name, status: run.status, conclusion: run.conclusion, branch: run.head_branch, date: run.created_at } : null
  };
}

module.exports = { test, overview, act, repos, searchCode, repoNews };
