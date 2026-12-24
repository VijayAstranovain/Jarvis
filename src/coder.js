// Coder in your own projects (#27).
// "In astraconnect, add a dark mode switch": Jarvis finds the project among his own code folders, makes a
// separate copy of it on a new branch (a git worktree, so his own folder and unsaved work are never touched),
// lets Claude Code make the change there, runs the project's tests, and keeps the result as W1, W2 …
// "Open the pull request" pushes that branch with his own GitHub account and opens a pull request: it always asks first.
// "Show me the changes" opens the copy in VS Code; "throw it away" removes the copy (asks first).
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

const clip = (s, n) => { s = String(s ?? '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1).replace(/\s+\S*$/, '') + '…' : s; };
const joinAnd = l => l.length <= 1 ? (l[0] || '') : l.slice(0, -1).join(', ') + ' and ' + l[l.length - 1];
const plain = s => String(s || '').toLowerCase().replace(/[\s_.-]+/g, '');
const slugOf = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').split('-').slice(0, 6).join('-').slice(0, 40).replace(/-+$/, '') || 'change';

// The usual places people keep code on Windows, under his home folder.
const DEFAULT_ROOTS = ['source/repos', 'Projects', 'projects', 'code', 'Code', 'dev', 'repos', 'src', 'work', 'Documents/GitHub', 'Documents/Projects', 'Desktop'];
const SKIP = /^(node_modules|\.git|\.venv|venv|__pycache__|dist|build|out|bin|obj|vendor|AppData|\$Recycle\.Bin|Windows|Program Files.*)$/i;

// owner/name from a GitHub address (https or ssh); '' for anything else.
function githubRepo(url) {
  const m = String(url || '').trim().match(/github\.com[:/]+([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/i);
  return m ? `${m[1]}/${m[2]}` : '';
}
function originOf(dir) {
  try {
    let gitDir = path.join(dir, '.git');
    if (fs.statSync(gitDir).isFile()) gitDir = path.resolve(dir, fs.readFileSync(gitDir, 'utf8').replace(/^gitdir:\s*/, '').trim(), '..', '..');
    const cfg = fs.readFileSync(path.join(gitDir, 'config'), 'utf8');
    const m = cfg.match(/\[remote "origin"\][^[]*?url\s*=\s*(\S+)/);
    return m ? m[1] : '';
  } catch { return ''; }
}

// Every folder with a .git in it, up to two levels below each root. A project's own folders aren't searched.
function findProjects(roots, { depth = 2 } = {}) {
  const out = [], seen = new Set();
  const walk = (dir, d) => {
    let entries; try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    if (entries.some(e => e.name === '.git')) {
      const key = path.resolve(dir).toLowerCase();
      if (!seen.has(key)) { seen.add(key); const origin = originOf(dir); out.push({ name: path.basename(dir), dir: path.resolve(dir), repo: githubRepo(origin) }); }
      return;
    }
    if (d >= depth) return;
    for (const e of entries) if (e.isDirectory() && !e.name.startsWith('.') && !SKIP.test(e.name)) walk(path.join(dir, e.name), d + 1);
  };
  for (const r of roots) if (r) walk(r, 0);
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

// "astra connect", "AstraConnect", "the astraconnect repo" -> the project.
function matchProject(list, words) {
  const w = plain(String(words || '').replace(/\b(the|my|our|project|repo|repository|app|folder|code)\b/gi, ' '));
  if (!w) return null;
  return list.find(p => plain(p.name) === w) || list.find(p => p.repo && plain(p.repo.split('/')[1]) === w)
    || list.find(p => plain(p.name).includes(w) || w.includes(plain(p.name))) || null;
}

// How this project tests itself, if it does.
function testCommand(dir) {
  const has = f => fs.existsSync(path.join(dir, f));
  if (has('package.json')) {
    try {
      const t = (JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')).scripts || {}).test;
      if (t && !/no test specified/i.test(t)) return { cmd: 'npm', args: ['test'], label: 'npm test', needs: 'node_modules' };
    } catch {}
  }
  if (has('pytest.ini') || has('conftest.py') || (has('pyproject.toml') && /\[tool\.pytest/.test(fs.readFileSync(path.join(dir, 'pyproject.toml'), 'utf8')))) return { cmd: 'python', args: ['-m', 'pytest', '-q'], label: 'pytest' };
  if (has('go.mod')) return { cmd: 'go', args: ['test', './...'], label: 'go test' };
  if (has('Cargo.toml')) return { cmd: 'cargo', args: ['test'], label: 'cargo test' };
  return null;
}

// Runs a program, never through a shell for git; resolves { code, out } (out = stdout + stderr, trimmed).
function runProgram(cmd, args, { cwd, timeoutMs = 120000, env } = {}) {
  return new Promise(resolve => {
    const shell = process.platform === 'win32' && cmd !== 'git';   // npm.cmd, python launchers
    execFile(cmd, args, { cwd, timeout: timeoutMs, windowsHide: true, shell, maxBuffer: 8 * 1024 * 1024, env: env ? { ...process.env, ...env } : process.env },
      (err, stdout, stderr) => resolve({ code: err ? (typeof err.code === 'number' ? err.code : 1) : 0, out: (String(stdout || '') + String(stderr || '')).trim(), missing: Boolean(err && err.code === 'ENOENT'), timedOut: Boolean(err && err.killed) }));
  });
}

// The link to his packages is removed first, so removing the copy can never reach into his own node_modules.
function unlinkModules(dir) { try { const l = path.join(dir, 'node_modules'); if (fs.lstatSync(l).isSymbolicLink()) fs.unlinkSync(l); } catch {} }

function codePrompt(project, branch, task) {
  return [
    `You are working in a copy of his project "${project}" (a separate git worktree on branch ${branch}). His own folder is not touched.`,
    `Task: ${task}`,
    '',
    'Rules:',
    '- Make the change in this folder only, small and in the style the project already uses.',
    "- Don't commit, push, switch branches or change any git settings: Jarvis does that after you.",
    '- Never read or change secrets: .env files, keys, tokens, passwords.',
    '- If the project has tests, run them and fix anything your change broke.',
    'When done, reply with one or two plain spoken sentences saying what you changed. No code, no list of files.'
  ].join('\n');
}

// deps: roots() -> folders to look in; stateFile; workRoot (where the copies go); claude(prompt, dir) -> summary;
// run(cmd, args, opts) -> { code, out }; githubToken(owner) -> his token or ''; api(token, method, path, body);
// pushUrl(job) -> where to push (GitHub normally); openEditor(dir); openExternal(url); now()
// remote(name) -> { full: 'owner/name', name, token } for a repository on his GitHub that isn't on this PC yet;
// cloneRoot: where such a repository is downloaded (once; later asks find it there).
function createCoder({ remote = async () => null, cloneRoot = '', roots = () => [], stateFile, workRoot, claude, run = runProgram, githubToken = () => '', api = null, pushUrl = job => `https://github.com/${job.repo}.git`, openEditor = async () => false, openExternal = async () => {}, now = () => Date.now() }) {
  const load = () => { try { const l = JSON.parse(fs.readFileSync(stateFile, 'utf8')); return Array.isArray(l) ? l : []; } catch { return []; } };
  const save = l => { fs.mkdirSync(path.dirname(stateFile), { recursive: true }); fs.writeFileSync(stateFile, JSON.stringify(l.slice(-40), null, 1)); };
  const projects = () => findProjects(roots());
  // A new project of his: a folder with git and a first commit, so every change after it can be made and undone.
  async function create(name) {
    const clean = String(name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50);
    if (!clean) throw new Error('What should the project be called?');
    const have = matchProject(projects(), clean);
    if (have && plain(have.name) === plain(clean)) return `${have.name} is already there, in ${have.dir}.`;
    const base = cloneRoot || roots()[0]; if (!base) throw new Error('I have no folder for new projects.');
    const dir = path.join(base, clean);
    if (fs.existsSync(dir)) throw new Error(`there is already a folder called ${clean}`);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'README.md'), `# ${String(name).trim()}\n`);
    await git(['init', '-q'], dir); await git(['config', 'jarvis.own', 'true'], dir); await git(['add', '-A'], dir);
    await git(['-c', 'user.name=Jarvis', '-c', 'user.email=jarvis@localhost', 'commit', '-q', '-m', 'Start'], dir);
    return `The project ${clean} is ready, in ${dir}.`;
  }
  async function git(args, cwd, env) {
    const r = await run('git', args, { cwd, timeoutMs: 120000, env });
    if (r.missing) throw new Error('I need Git for this. Install Git for Windows (git-scm.com), then ask me again.');
    if (r.code !== 0) throw new Error(`Git said: ${clip(r.out.split('\n').filter(Boolean).pop() || 'it failed', 160)}`);
    return r.out;
  }
  // Removes a copy and (unless it went to GitHub) its branch. On Windows a file can be held for a moment
  // (a virus scan of the new files): then the folder is removed with retries and git is told it is gone.
  async function removeCopy(projectDir, dir, branch) {
    unlinkModules(dir);
    const r = await run('git', ['worktree', 'remove', '--force', dir], { cwd: projectDir });
    try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 }); } catch {}
    if (r.code !== 0) await run('git', ['worktree', 'prune'], { cwd: projectDir });
    if (branch) await run('git', ['branch', '-D', branch], { cwd: projectDir });
  }
  // A repository from his GitHub, downloaded with his own token (sent as a header, never kept in the folder's settings).
  async function fetchRepo(r) {
    if (!cloneRoot) return null;
    const dir = path.join(cloneRoot, r.name.replace(/[^\w.-]+/g, '-'));
    const env = { GIT_TERMINAL_PROMPT: '0', GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'http.extraHeader', GIT_CONFIG_VALUE_0: 'AUTHORIZATION: basic ' + Buffer.from('x-access-token:' + r.token).toString('base64') };
    if (fs.existsSync(path.join(dir, '.git'))) {
      await run('git', ['pull', '--ff-only', '--quiet'], { cwd: dir, timeoutMs: 180000, env });   // up to date if it can be; fine if not
    } else {
      fs.mkdirSync(cloneRoot, { recursive: true });
      const c = await run('git', ['clone', '--quiet', `https://github.com/${r.full}.git`, dir], { timeoutMs: 600000, env });
      if (c.missing) throw new Error('I need Git for this. Install Git for Windows (git-scm.com), then ask me again.');
      if (c.code !== 0) throw new Error(`I couldn't download ${r.full} from GitHub: ${clip((c.out.split('\n').filter(Boolean).pop() || '').split(r.token).join('…'), 160)}`);
    }
    return { name: path.basename(dir), dir, repo: r.full, cloned: true };
  }
  const find = (list, ref) => {
    const r = String(ref || '').trim().toLowerCase();
    const open = list.filter(j => j.status === 'ready' || j.status === 'pr');
    if (!r || /^(that|it|this|the last one|last|latest|the change|my change|the changes)$/.test(r)) return open[open.length - 1] || null;
    return list.find(j => j.id.toLowerCase() === r) || [...open].reverse().find(j => plain(j.project) === plain(r) || plain(j.project).includes(plain(r))) || null;
  };
  const describeJob = j => `${j.id} · ${j.project} · “${clip(j.task, 60)}” · ${j.tests === 'passed' ? 'tests pass' : j.tests === 'failed' ? 'tests FAIL' : 'no tests run'} · ${j.status === 'pr' ? 'pull request #' + j.prNumber : j.status}`;

  return { create,
    projects,
    jobs: load,
    // Before his OK: the card says which change, what it touched and how the tests went.
    expand(list) {
      return (list || []).map(a => {
        if (!a || (a.type !== 'code_pr' && a.type !== 'code_discard')) return a;
        const j = find(load(), a.ref);
        if (!j) return a;
        return { ...a, ref: j.id, detail: `${j.project}: ${clip(j.task, 160)}\n${j.files.length === 1 ? '1 file' : j.files.length + ' files'} changed · ${j.tests === 'passed' ? 'tests pass' : j.tests === 'failed' ? 'tests FAIL' : 'no tests run'}${a.type === 'code_pr' && j.repo ? ` · to ${j.repo} (${j.base})` : ''}` };
      });
    },
    context: () => load().filter(j => j.status === 'ready' || j.status === 'pr').slice(-6).map(describeJob).join('\n'),

    list() {
      const p = projects(), open = load().filter(j => j.status === 'ready' || j.status === 'pr');
      if (!p.length) return 'I found no code projects yet. Add your code folder in Settings › Projects.';
      const names = p.slice(0, 8).map(x => x.name);
      return `${p.length === 1 ? 'One project' : p.length + ' projects'}: ${joinAnd(names)}${p.length > 8 ? `, and ${p.length - 8} more` : ''}.` +
        (open.length ? ` Waiting: ${joinAnd(open.slice(-3).map(j => `${j.id} in ${j.project}${j.status === 'pr' ? ' (pull request open)' : ''}`))}.` : '');
    },

    async change({ project = '', task = '' } = {}) {
      task = clip(task, 4000);
      if (!task) throw new Error('Tell me what to change, sir.');
      const list = projects();
      let p = matchProject(list, project) || (list.length === 1 && !project ? list[0] : null);
      // Not on this PC: find it on his GitHub and download it first.
      if (!p && project) { const r = await remote(project).catch(() => null); if (r) p = await fetchRepo(r); }
      if (!p) throw new Error(list.length ? `I couldn't find a project called ${project || 'that'}. Your projects: ${joinAnd(list.slice(0, 6).map(x => x.name))}.` : 'I found no code projects. Add your code folder in Settings › Projects.');
      if (!claude) throw new Error('Claude Code is not connected. Connect the brain in Settings › Brain first.');
      const base = (await git(['rev-parse', '--abbrev-ref', 'HEAD'], p.dir)).trim();
      if (!base || base === 'HEAD') throw new Error(`${p.name} isn't on a branch right now. Switch it to one, then ask me again.`);
      let slug = slugOf(task), branch = `jarvis/${slug}`, n = 1;
      while ((await run('git', ['rev-parse', '--verify', '--quiet', 'refs/heads/' + branch], { cwd: p.dir })).code === 0) branch = `jarvis/${slug}-${++n}`;
      const dir = path.join(workRoot, `${p.name}-${branch.slice(7)}`);
      fs.mkdirSync(workRoot, { recursive: true });
      unlinkModules(dir); fs.rmSync(dir, { recursive: true, force: true });   // a copy left over from an interrupted run
      await git(['worktree', 'add', '-b', branch, dir, 'HEAD'], p.dir);
      const drop = () => removeCopy(p.dir, dir, branch);
      // His installed packages are shared with the copy (a link), so its tests can run without installing anything.
      try { if (fs.existsSync(path.join(p.dir, 'node_modules')) && !fs.existsSync(path.join(dir, 'node_modules'))) fs.symlinkSync(path.join(p.dir, 'node_modules'), path.join(dir, 'node_modules'), 'junction'); } catch {}
      let summary;
      try { summary = clip(await claude(codePrompt(p.name, branch, task), dir), 400); }
      catch (e) { await drop(); throw new Error(`Claude Code couldn't finish that: ${clip(e.message, 200)}`); }
      // The output is trimmed, so the first line may have lost its leading space: the status letters are matched, not cut by position.
      const changed = (await git(['status', '--porcelain', '--untracked-files=all'], dir)).split('\n').map(l => l.replace(/^\s*[MADRCU?!]{1,2}\s+/, '').trim().replace(/^"|"$/g, '')).filter(f => f && !/^node_modules(\/|$)/.test(f));
      if (!changed.length) { await drop(); return `Claude Code looked at ${p.name} but changed nothing${summary ? ': ' + summary : '.'}`; }
      // Staged before the tests, so nothing they leave behind is sent. The link to his packages is never added
      // (git refuses an exclude for a path it already ignores, so the exclude is only given when needed).
      const ignored = (await run('git', ['check-ignore', '-q', 'node_modules'], { cwd: dir })).code === 0;
      await git(ignored ? ['add', '-A'] : ['add', '-A', '--', '.', ':(exclude)node_modules'], dir);
      // Its tests, run by Jarvis himself (whatever Claude Code said).
      let tests = 'none', testTail = '';
      const t = testCommand(dir);
      if (t && t.needs && !fs.existsSync(path.join(dir, t.needs))) { tests = 'none'; testTail = `Not run: install ${p.name}'s packages first (npm install).`; }
      else if (t) {
        const r = await run(t.cmd, t.args, { cwd: dir, timeoutMs: 300000, env: { CI: '1' } });
        tests = r.missing ? 'none' : r.code === 0 ? 'passed' : 'failed';
        testTail = r.missing ? `Not run: ${t.cmd} isn't installed.` : `${t.label}: ${r.timedOut ? 'took over 5 minutes. ' : ''}${r.out.split('\n').slice(-12).join('\n')}`.slice(-1500);
      }
      const who = (await run('git', ['config', 'user.email'], { cwd: dir })).code === 0 ? [] : ['-c', 'user.name=Jarvis', '-c', 'user.email=jarvis@localhost'];
      await git([...who, 'commit', '-q', '-m', `${clip(task, 72)}\n\n${task}\n\nMade by Jarvis with Claude Code.`], dir);
      const jobs = load();
      const id = 'W' + (jobs.reduce((m, j) => Math.max(m, Number(String(j.id).slice(1)) || 0), 0) + 1);
      const job = { id, project: p.name, projectDir: p.dir, repo: p.repo, dir, branch, base, task, summary, files: changed.slice(0, 30), tests, testTail, status: 'ready', at: new Date(now()).toISOString() };
      save(jobs.concat(job));
      const files = changed.length === 1 ? `changed ${path.basename(changed[0])}` : `changed ${changed.length} files`;
      // A project Jarvis started himself: a change that isn't broken goes straight in, so the next part builds on it.
      if (tests !== 'failed' && !p.repo && (await run('git', ['config', '--get', 'jarvis.own'], { cwd: p.dir })).out.trim() === 'true' && (await run('git', ['merge', '--ff-only', branch], { cwd: p.dir })).code === 0) {
        await removeCopy(p.dir, dir, branch); save(load().filter(j => j.id !== id));
        return `${p.name}: ${files}${tests === 'passed' ? ', its tests pass' : ''}, and it's in. ${summary}`.trim();
      }
      const verdict = tests === 'passed' ? ', and its tests pass' : tests === 'failed' ? ', but its tests fail, so have a look first' : ', and there are no tests I could run';
      return `${id} is ready in ${p.name}: ${files}${verdict}. ${summary ? summary + ' ' : ''}Say "show me the changes", or "open the pull request" to send it to GitHub.`.replace(/\s+/g, ' ').trim();
    },

    async show({ ref = '' } = {}) {
      const j = find(load(), ref);
      if (!j) throw new Error('There is no change waiting. Ask me to change one of your projects first.');
      if (!fs.existsSync(j.dir)) throw new Error(`The copy for ${j.id} is gone; it was probably removed.`);
      const opened = await openEditor(j.dir);
      return `${opened ? 'Opened' : 'Here is'} ${j.id} in ${j.project}${opened ? ' in VS Code' : ''}: ${joinAnd(j.files.slice(0, 4).map(f => path.basename(f)))}${j.files.length > 4 ? ` and ${j.files.length - 4} more` : ''}.`;
    },

    // Pushes the branch with his own GitHub account and opens a pull request. Behind his OK (code_pr is risky).
    async pr({ ref = '' } = {}) {
      const jobs = load(), j = find(jobs, ref);
      if (!j) throw new Error('There is no change waiting to send.');
      if (j.status === 'pr') { await openExternal(j.prUrl); return `${j.id} already has pull request #${j.prNumber}; I've opened it.`; }
      if (!j.repo) throw new Error(`${j.project} isn't on GitHub (no GitHub address), so I've kept the change on its branch ${j.branch}.`);
      const owner = j.repo.split('/')[0];
      const token = githubToken(owner);
      if (!token) throw new Error('Add your GitHub account in Settings › GitHub first, then say "open the pull request" again.');
      if (!api) throw new Error('GitHub is not available here.');
      // The token goes to git as a header for this one push: never in the address, the project's settings or the log.
      const env = { GIT_TERMINAL_PROMPT: '0', GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'http.extraHeader', GIT_CONFIG_VALUE_0: 'AUTHORIZATION: basic ' + Buffer.from('x-access-token:' + token).toString('base64') };
      const r = await run('git', ['push', '--quiet', pushUrl(j), `${j.branch}:refs/heads/${j.branch}`], { cwd: j.dir, timeoutMs: 180000, env });
      if (r.code !== 0) throw new Error(/403|denied|permission/i.test(r.out) ? `GitHub refused the push: your account can't write to ${j.repo}.` : `The push to GitHub failed: ${clip(r.out.split('\n').filter(Boolean).pop() || '', 160).split(token).join('…')}`);
      const body = [
        j.task, '',
        j.summary ? `**What changed:** ${j.summary}` : '',
        `**Files:** ${j.files.map(f => '`' + f + '`').join(', ')}`,
        `**Tests:** ${j.tests === 'passed' ? 'pass' : j.tests === 'failed' ? 'FAIL, needs a look' : 'none run'}`,
        j.testTail ? '\n```\n' + j.testTail.split(token).join('…').slice(-1200) + '\n```' : '',
        '', '_Made by Jarvis with Claude Code, from a spoken request._'
      ].filter(x => x !== '').join('\n');
      let pull;
      try { pull = await api(token, 'POST', `/repos/${j.repo}/pulls`, { title: clip(j.task.charAt(0).toUpperCase() + j.task.slice(1), 72), head: j.branch, base: j.base, body }); }
      catch (e) {
        if (!/already exists/i.test(e.message)) throw new Error(`GitHub didn't open the pull request: ${clip(e.message, 160)}`);
        [pull] = await api(token, 'GET', `/repos/${j.repo}/pulls?state=open&head=${encodeURIComponent(owner + ':' + j.branch)}`);
      }
      Object.assign(j, { status: 'pr', prNumber: pull.number, prUrl: pull.html_url });
      save(jobs);
      await openExternal(pull.html_url);
      return `Pull request #${pull.number} is open on ${j.repo}${j.tests === 'failed' ? ', marked as failing its tests' : ''}. I've opened it for you.`;
    },

    // Removes Jarvis's copy (and the branch, unless it went to GitHub). Behind his OK (code_discard is risky).
    async discard({ ref = '' } = {}) {
      const jobs = load(), j = find(jobs, ref);
      if (!j) throw new Error('There is no change to throw away.');
      await removeCopy(j.projectDir, j.dir, j.status === 'pr' ? '' : j.branch);
      j.status = 'discarded'; save(jobs);
      return `${j.id} is gone; ${j.project} is as it was.`;
    }
  };
}

module.exports = { createCoder, findProjects, matchProject, githubRepo, testCommand, codePrompt, slugOf, runProgram, DEFAULT_ROOTS };
