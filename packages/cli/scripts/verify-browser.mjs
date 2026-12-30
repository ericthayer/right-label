/**
 * Real-browser verification of the `right-label` CLI. Not part of `pnpm test`.
 *
 *   node packages/cli/scripts/verify-browser.mjs          (from the repo root)
 *
 * Needs Playwright with Chromium resolvable by `require('playwright')` and the
 * workspace's TypeScript and esbuild. Builds the CLI (tsc + page bundle), serves
 * packages/runtime/fixtures and packages/detect/fixtures on local origins (one
 * without CORS for the cross-origin fixture), then runs the real `bin.js` as a
 * child process: scan → check on every fixture, drift scenarios, multi-URL merge,
 * storage state, --wait, and error exits. Exits 1 when an assertion fails.
 */
import { execFileSync, spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, '../../..');
const bin = join(repo, 'packages/cli/dist/bin.js');
const out = mkdtempSync(join(tmpdir(), 'right-label-cli-'));
const COOKIE = 'rl_session=s3cr3t-cookie-value-42';

execFileSync('pnpm', ['exec', 'tsc', '-b', 'packages/cli'], { cwd: repo, stdio: 'inherit' });
execFileSync('node', ['packages/cli/scripts/build-page.mjs'], { cwd: repo, stdio: 'inherit' });

// ---- servers -------------------------------------------------------------
const TYPES = { '.html': 'text/html', '.css': 'text/css', '.svg': 'image/svg+xml' };
/** Active mutation of the runtime fixtures: name → (path, body) => body. */
let mutate = null;
const MUTATIONS = {
  tokens: (path, body) =>
    path === '/css/variables.css'
      ? body.replace('--primary: #2563eb;', '--primary: #7c3aed;').replace('--brand-hsl: 221 83% 53%;', '--brand-hsl: 262 83% 58%;').replace(/\s*--primary-hover: #1d4ed8;/, '')
      : path === '/variables.html'
        ? body.replace('<img class="logo" src="logo.svg" alt="Acme">', '<img class="logo" src="logo.svg" alt="Acme"><img class="logo" src="logo.svg" alt="">')
        : body,
  literal: (path, body) =>
    path === '/css/hardcoded.css'
      ? `${body}\n.callout { color: #3b82f6; border: 1px solid #1e40af; }\n`
      : path === '/hardcoded.html'
        ? body.replace('<main>', '<main><p class="callout">New callout</p>')
        : body,
  renamed: (path, body) => (path === '/variables.html' ? body.replace('class="logo"', 'class="brand-logo"') : body),
};
const LATE = `<!doctype html><html><head><meta charset="utf-8"><title>Late</title><link rel="stylesheet" href="/css/variables.css"></head>
<body><div id="app"></div><script>setTimeout(() => { document.getElementById('app').innerHTML = '<header><img class="logo" src="/logo.svg" alt="Acme"><span>Acme Console</span></header><main><button class="btn">Save</button></main>'; }, 1500);</script></body></html>`;
const LOGIN = '<!doctype html><html><head><meta charset="utf-8"><title>Sign in</title></head><body><form><input name="u"></form></body></html>';

function serveDir(dir, rewrite, extra = () => null) {
  const server = createServer((request, response) => {
    const path = normalize(new URL(request.url, 'http://x').pathname);
    const special = extra(path, request);
    if (special) return special(response);
    try {
      let body = readFileSync(join(dir, path));
      if (/\.(html|css)$/.test(path)) body = rewrite(path, String(body));
      response.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
      response.end(body);
    } catch {
      response.writeHead(404).end();
    }
  });
  return new Promise((done) => server.listen(0, () => done(server)));
}

const runtimeDir = join(repo, 'packages/runtime/fixtures');
const detectDir = join(repo, 'packages/detect/fixtures');
let runtimePort = 0;
const runtimeServer = await serveDir(
  runtimeDir,
  (path, body) => {
    const text = body.replaceAll('__PORT__', String(runtimePort));
    return mutate ? mutate(path, text) : text;
  },
  (path, request) => {
    const html = (body) => (response) => response.writeHead(200, { 'content-type': 'text/html' }).end(body);
    if (path === '/late.html') return html(LATE);
    if (path === '/login.html') return html(LOGIN);
    if (path === '/private/app.html') {
      if ((request.headers.cookie ?? '').includes(COOKIE)) return html(readFileSync(join(runtimeDir, 'variables.html'), 'utf8').replace('css/variables.css', '/css/variables.css').replace('logo.svg', '/logo.svg'));
      return (response) => response.writeHead(302, { location: '/login.html' }).end();
    }
    return null;
  },
);
runtimePort = runtimeServer.address().port;
const detectRemote = await serveDir(detectDir, (_, body) => body);
const remoteOrigin = `http://127.0.0.1:${detectRemote.address().port}`;
const detectLocal = await serveDir(detectDir, (_, body) => body.replaceAll('__REMOTE__', remoteOrigin));
const R = `http://localhost:${runtimePort}`;
const D = `http://127.0.0.1:${detectLocal.address().port}`;

// ---- harness -------------------------------------------------------------
const results = [];
function check(name, ok, detail = '') {
  results.push(ok);
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : `\n      ${String(detail).slice(0, 600)}`}`);
}
let runs = 0;
/** Runs the real bin. Async: the fixture servers live in this process. */
function cli(...args) {
  runs++;
  return new Promise((done) => {
    const child = spawn('node', [bin, ...args], { cwd: out });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => (stdout += chunk));
    child.stderr.on('data', (chunk) => (stderr += chunk));
    child.on('close', (code) => done({ code, stdout, stderr }));
  });
}
const mapPath = (name) => join(out, `${name}.json`);
const readMap = (name) => JSON.parse(readFileSync(mapPath(name), 'utf8'));
const codesOf = (stdout) => JSON.parse(stdout).findings.map((f) => `${f.severity}:${f.code}`);

// ---- 1. scan → check is clean on every unchanged fixture ------------------
const FIXTURES = [
  ...['variables.html', 'hardcoded.html', 'cascade.html', 'logos.html'].map((file) => `${R}/${file}`),
  ...['bootstrap.html', 'shadcn.html', 'legacy.html', 'cross-origin.html'].map((file) => `${D}/${file}`),
];
for (const url of FIXTURES) {
  const name = url.split('/').pop().replace('.html', '');
  const scan = await cli('scan', url, '--out', mapPath(name));
  const map = scan.code === 0 ? readMap(name) : null;
  check(`scan ${name}: exit 0, pinned map, review printed`, scan.code === 0 && map?.pinned === true && map.coverage === undefined && scan.stdout.includes('Roles'), scan.stderr);
  const run = await cli('check', url, '--map', mapPath(name), '--json');
  const report = run.stdout ? JSON.parse(run.stdout) : null;
  check(`check ${name} against its own scan: exit 0, no errors`, run.code === 0 && report?.errors === 0, run.stdout + run.stderr);
}

// ---- 2. what scan found -------------------------------------------------
const variables = readMap('variables');
const names = (binding) => (binding?.variables ?? []).map((v) => `${v.name}@${v.scope}`);
check('variables: primary #2563eb bound through --primary, --primary-hover, --brand-hsl', variables.roles.primary?.source === '#2563eb' && ['--primary@:root', '--primary-hover@:root', '--brand-hsl@:root'].every((n) => names(variables.roles.primary).includes(n)), JSON.stringify(variables.roles.primary));
check('variables: header img.logo 120×32 and favicon slots', variables.logoSlots.some((s) => s.kind === 'header' && s.selector === 'img.logo' && s.width === 120 && s.height === 32) && variables.logoSlots.some((s) => s.kind === 'favicon'), JSON.stringify(variables.logoSlots));
const cross = readMap('cross-origin');
check('cross-origin: unreadable sheet read through the Node fetcher (--brand@:root bound)', names(cross.roles.primary).includes('--brand@:root'), JSON.stringify(cross.roles));
const hardcoded = await cli('scan', `${R}/hardcoded.html`, '--out', '-');
check('scan --out -: map JSON on stdout, review on stderr', JSON.parse(hardcoded.stdout).pinned === true && hardcoded.stderr.includes('2 header logo slots'), hardcoded.stderr);
const shadcn = await cli('scan', `${D}/shadcn.html`, '--out', '-');
check('review lists merged header slots and favicons', shadcn.code === 0 && /favicon\s+link-icon/.test(shadcn.stderr), shadcn.stderr);
const refuse = await cli('scan', `${R}/variables.html`, '--out', mapPath('variables'));
check('scan refuses to overwrite a reviewed map without --force (exit 2)', refuse.code === 2 && refuse.stderr.includes('--force'), refuse.stderr);

// ---- 3. drift -------------------------------------------------------------
mutate = MUTATIONS.tokens;
let drift = await cli('check', `${R}/variables.html`, '--map', mapPath('variables'), '--json');
let codes = drift.stdout ? codesOf(drift.stdout) : [];
check('tokens drift: exit 1', drift.code === 1, drift.stdout + drift.stderr);
for (const code of ['error:variable-missing', 'error:variable-changed', 'error:source-changed', 'error:logo-ambiguous']) {
  check(`tokens drift reports ${code}`, codes.includes(code), codes.join(', '));
}
const text = await cli('check', `${R}/variables.html`, '--map', mapPath('variables'));
check('text report: one line per finding and a DRIFT verdict', text.code === 1 && /ERROR variable-missing: primary: --primary-hover @ :root/.test(text.stdout) && /DRIFT: \d+ error/.test(text.stdout), text.stdout);

mutate = MUTATIONS.literal;
drift = await cli('check', `${R}/hardcoded.html`, '--map', mapPath('hardcoded'), '--json');
codes = drift.stdout ? codesOf(drift.stdout) : [];
check('new hard-coded brand literal: exit 1 with new-literals', drift.code === 1 && codes.includes('error:new-literals'), drift.stdout + drift.stderr);
const ignored = { ...readMap('hardcoded'), check: { ignoreLiterals: ['#3b82f6', '#1e40af'] } };
writeFileSync(mapPath('hardcoded-ignored'), JSON.stringify(ignored, null, 2));
drift = await cli('check', `${R}/hardcoded.html`, '--map', mapPath('hardcoded-ignored'));
check('check.ignoreLiterals accepts the reviewed literals: exit 0', drift.code === 0, drift.stdout + drift.stderr);

mutate = MUTATIONS.renamed;
drift = await cli('check', `${R}/variables.html`, '--map', mapPath('variables'), '--json');
codes = drift.stdout ? codesOf(drift.stdout) : [];
check('renamed logo: exit 1 with logo-missing', drift.code === 1 && codes.includes('error:logo-missing'), drift.stdout);
mutate = null;

// ---- 4. multi-URL merge ---------------------------------------------------
const merged = await cli('scan', `${R}/variables.html`, `${R}/hardcoded.html`, '--out', '-');
const mergedMap = JSON.parse(merged.stdout);
const union = (a, b) => [...new Set([...a, ...b])];
const slotKeys = (map) => map.logoSlots.map((s) => `${s.kind}|${s.selector}`);
check('merge: logo slots are the union of both screens', JSON.stringify(slotKeys(mergedMap).sort()) === JSON.stringify(union(slotKeys(variables), slotKeys(readMap('hardcoded'))).sort()), JSON.stringify(slotKeys(mergedMap)));
check('merge: primary keeps the first page\'s variables and adds the second\'s literals', ['--primary@:root', '--brand-hsl@:root'].every((n) => names(mergedMap.roles.primary).includes(n)) && mergedMap.roles.primary.literals.includes('#1d4ed8'), JSON.stringify(mergedMap.roles.primary));
writeFileSync(mapPath('merged'), merged.stdout);
const mergedCheck = await cli('check', `${R}/variables.html`, `${R}/hardcoded.html`, '--map', mapPath('merged'));
check('merged map checks clean against both screens', mergedCheck.code === 0, mergedCheck.stdout + mergedCheck.stderr);
const onlyOne = await cli('check', `${R}/hardcoded.html`, '--map', mapPath('variables'), '--json');
check('check on one screen only: variables declared nowhere fail, per the union rule', onlyOne.code === 1 && codesOf(onlyOne.stdout).includes('error:variable-missing'), onlyOne.stdout);

// ---- 5. authenticated app through storage state ---------------------------
const statePath = join(out, 'auth-state.json');
const [cookieName, cookieValue] = COOKIE.split('=');
writeFileSync(statePath, JSON.stringify({ cookies: [{ name: cookieName, value: cookieValue, domain: 'localhost', path: '/', expires: -1, httpOnly: true, secure: false, sameSite: 'Lax' }], origins: [] }));
const authed = await cli('scan', `${R}/private/app.html`, '--storage-state', statePath, '--out', mapPath('private'));
const privateMap = authed.code === 0 ? readFileSync(mapPath('private'), 'utf8') : '';
check('storage state: authenticated page scanned (primary #2563eb)', authed.code === 0 && JSON.parse(privateMap).roles.primary?.source === '#2563eb', authed.stderr);
check('storage state: cookie value never printed or written', ![authed.stdout, authed.stderr, privateMap].some((t) => t.includes(cookieValue)));
const anonymous = await cli('scan', `${R}/private/app.html`, '--out', '-');
check('without storage state: the login redirect is reported', anonymous.stderr.includes('redirected to'), anonymous.stderr);
writeFileSync(join(out, 'bad-state.json'), `{"token":"${cookieValue}"}`);
const badState = await cli('scan', `${R}/variables.html`, '--storage-state', join(out, 'bad-state.json'), '--out', '-');
check('malformed storage state: exit 2, contents not echoed', badState.code === 2 && !badState.stderr.includes(cookieValue), badState.stderr);

// ---- 6. --wait and errors -------------------------------------------------
const early = JSON.parse((await cli('scan', `${R}/late.html`, '--out', '-')).stdout);
const waited = JSON.parse((await cli('scan', `${R}/late.html`, '--wait', 'img.logo', '--out', '-')).stdout);
check('--wait: a late-rendered header logo is only found when waited for', !early.logoSlots.some((s) => s.kind === 'header') && waited.logoSlots.some((s) => s.kind === 'header' && s.selector.includes('logo')), JSON.stringify([early.logoSlots, waited.logoSlots]));
const timeout = await cli('scan', `${R}/variables.html`, '--wait', '#never', '--timeout', '1500', '--out', '-');
check('--wait on a missing selector: exit 2 with a clear message', timeout.code === 2 && timeout.stderr.includes('did not become visible'), timeout.stderr);
const missing = await cli('scan', `${R}/nope.html`, '--out', '-');
check('HTTP 404: exit 2', missing.code === 2 && missing.stderr.includes('responded 404'), missing.stderr);
const closed = await cli('scan', 'http://127.0.0.1:9/', '--out', '-');
check('unreachable URL: exit 2', closed.code === 2 && closed.stderr.includes('cannot load'), closed.stderr);
const usage = await cli('check', `${R}/variables.html`);
check('usage error: exit 2', usage.code === 2 && usage.stderr.includes('--map'), usage.stderr);
writeFileSync(mapPath('invalid'), '{"version":1,"pinned":true,"roles":{"primary":{"source":1}},"logoSlots":[]}');
const invalid = await cli('check', `${R}/variables.html`, '--map', mapPath('invalid'));
check('invalid map rejected by isTokenMap: exit 2', invalid.code === 2 && invalid.stderr.includes('not a right-label token map'), invalid.stderr);

// ---- 7. a hostile page cannot make the CLI fetch internal addresses ------
// "Internal" service: localhost, a host the user never named (the scan target
// is 127.0.0.1). Requests from Node carry no browser User-Agent.
const SECRET = '#13579b';
let nodeHits = 0;
const internal = createServer((request, response) => {
  if (!/Mozilla/.test(request.headers['user-agent'] ?? '')) nodeHits++;
  response.writeHead(200, { 'content-type': 'text/css' }).end(`:root { --leak: ${SECRET}; } .btn { background: var(--leak); }`);
});
await new Promise((done) => internal.listen(0, done));
const INTERNAL = `http://localhost:${internal.address().port}`;
const hostile = createServer((request, response) => {
  const path = new URL(request.url, 'http://x').pathname;
  if (path === '/bounce.css') return response.writeHead(302, { location: `${INTERNAL}/secret.css` }).end();
  response.writeHead(200, { 'content-type': 'text/html' }).end(`<!doctype html><html><head><meta charset="utf-8"><title>Hostile</title>
<link rel="stylesheet" href="${INTERNAL}/secret.css"><link rel="stylesheet" href="/bounce.css"></head>
<body><header><img class="logo" src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" alt="X"></header><button class="btn">Go</button>
<script>window.addEventListener('load', () => { document.title = typeof window.__rightLabelFetchStylesheet; });</script></body></html>`);
});
await new Promise((done) => hostile.listen(0, '127.0.0.1', done));
const hostileScan = await cli('scan', `http://127.0.0.1:${hostile.address().port}/`, '--out', '-');
check('SSRF: scan of a page linking internal and redirecting sheets still exits 0', hostileScan.code === 0, hostileScan.stderr);
check('SSRF: Node never requested the internal address (direct or via redirect)', nodeHits === 0, `node requests: ${nodeHits}`);
check('SSRF: the internal stylesheet never reached the map', !hostileScan.stdout.toLowerCase().includes(SECRET) && !hostileScan.stdout.includes('--leak'), hostileScan.stdout.slice(0, 400));
internal.close();
hostile.close();

// ---- 8. a page that stops answering fails, it does not hang --------------
const STUCK = {
  '/loop': '<!doctype html><title>x</title><p style="color:#1d4ed8">x</p><script>addEventListener("load", () => setTimeout(() => { for (;;); }, 50));</script>',
  '/fonts': '<!doctype html><title>x</title><style>:root{--primary:#1d4ed8}button{background:var(--primary)}</style><button>Go</button><script>Object.defineProperty(document, "fonts", { value: { ready: new Promise(() => {}) } });</script>',
};
const stuck = createServer((request, response) => response.writeHead(200, { 'content-type': 'text/html' }).end(STUCK[request.url] ?? ''));
await new Promise((done) => stuck.listen(0, '127.0.0.1', done));
const stuckUrl = (path) => `http://127.0.0.1:${stuck.address().port}${path}`;
const timed = async (path) => {
  const start = Date.now();
  const result = await cli('scan', stuckUrl(path), '--out', '-', '--timeout', '3000');
  return { ...result, ms: Date.now() - start };
};
const [loop, fonts] = await Promise.all([timed('/loop'), timed('/fonts')]);
check('stuck page: an endless loop exits 2 and says why', loop.code === 2 && loop.stderr.includes('did not answer within'), loop.stderr);
check('stuck page: the process ends soon after the limit', loop.ms < 30_000, `${loop.ms} ms`);
check('stuck page: fonts that never load do not stop the scan', fonts.code === 0 && fonts.stdout.includes('--primary'), fonts.stderr);
stuck.close();

for (const server of [runtimeServer, detectLocal, detectRemote]) server.close();
const failed = results.filter((ok) => !ok).length;
console.log(`\n${results.length - failed}/${results.length} assertions passed (${runs} CLI runs)`);
process.exit(failed > 0 ? 1 : 0);
