// Run with: npm test
const assert = require('node:assert');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { after, before, beforeEach, test } = require('node:test');
const { createApp } = require('../src/app');
const { createShare } = require('../src/lib/share');

const base = fs.mkdtempSync(path.join(os.tmpdir(), 'landrop-test-'));
const root = path.join(base, 'shared');
const configFile = path.join(base, 'config.json');
let share; let server; let url; let port;
let picked = null;

before(async () => {
  fs.mkdirSync(path.join(root, 'sub'), { recursive: true });
  share = createShare({ configFile, envFolder: null });
  const pickFolder = async () => picked;
  const app = createApp({ share, storageFolder: base, pickFolder });
  await new Promise((r) => { server = app.listen(0, '127.0.0.1', r); });
  port = server.address().port;
  url = `http://127.0.0.1:${port}`;
});
after(() => { server.close(); server.closeAllConnections(); fs.rmSync(base, { recursive: true, force: true }); });
beforeEach(() => { if (share.folder() !== root) share.set(root); });

const get = (p, headers) => fetch(url + p, { headers });
const json = async (p) => { const r = await get(p); return { status: r.status, ...(await r.json()) }; };
const post = (p, body, headers = {}) => fetch(url + p, { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json', ...headers } });
/** fetch cannot set Host, so this uses the raw way. */
const raw = (options) => new Promise((resolve, reject) => {
  const r = http.request({ host: '127.0.0.1', port, ...options }, (res) => { const parts = []; res.on('data', (d) => parts.push(d)); res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(parts) })); });
  r.on('error', reject); r.end(options.body);
});
let n = 0;
const uploadOf = (name, size, extra = {}) => { n += 1; return new URLSearchParams({ uploadId: `test-id-${n}-aaaa`, run: 'r1', name, size, path: '', share: share.id(), ...extra }); };
const piece = async (q, offset, data) => { const r = await fetch(`${url}/api/upload/chunk?${q}&offset=${offset}`, { method: 'POST', body: data }); return { status: r.status, ...(await r.json()) }; };
const text = (name) => fs.readFileSync(path.join(root, name), 'utf8');

test('a file in pieces arrives complete', async () => {
  const q = uploadOf('two.txt', 10);
  assert.deepStrictEqual(await piece(q, 0, 'AAAAA'), { status: 200, received: 5 });
  assert.deepStrictEqual(await piece(q, 5, 'BBBBB'), { status: 200, done: true, name: 'two.txt' });
  assert.strictEqual(text('two.txt'), 'AAAAABBBBB');
  assert.ok(!fs.existsSync(path.join(root, '.landrop-uploads')));
});

test('a piece that is sent twice does not damage the file', async () => {
  const q = uploadOf('twice.txt', 10);
  await piece(q, 0, 'AAAAA');
  await piece(q, 0, 'AAAAA');
  await piece(q, 5, 'BBBBB');
  assert.strictEqual(text('twice.txt'), 'AAAAABBBBB');
  assert.deepStrictEqual(await piece(q, 5, 'BBBBB'), { status: 200, done: true, name: 'twice.txt' });
  assert.ok(!fs.existsSync(path.join(root, 'twice (1).txt')));
});

test('a missing piece is noticed, and the upload knows where to continue', async () => {
  const q = uploadOf('gap.txt', 10);
  await piece(q, 0, 'AAA');
  assert.deepStrictEqual(await piece(q, 5, 'BBBBB'), { status: 200, received: 3 });
  const s = await json(`/api/upload/status?${q}`);
  assert.strictEqual(s.received, 3);
  await piece(q, 3, 'aaBBBBB');
  assert.strictEqual(text('gap.txt'), 'AAAaaBBBBB');
});

test('ten identical last pieces at the same time make one file', async () => {
  const q = uploadOf('race.txt', 4);
  const all = await Promise.all(Array.from({ length: 10 }, () => piece(q, 0, 'RACE')));
  assert.ok(all.every((a) => a.done && a.name === 'race.txt'));
  assert.deepStrictEqual(fs.readdirSync(root).filter((f) => f.startsWith('race')), ['race.txt']);
});

test('many devices with the same file name never overwrite each other', async () => {
  const all = await Promise.all(Array.from({ length: 12 }, (_, i) => piece(uploadOf('photo.jpg', 2), 0, String(10 + i))));
  assert.strictEqual(new Set(all.map((a) => a.name)).size, 12);
  assert.strictEqual(new Set(all.map((a) => text(a.name))).size, 12);
});

test('empty files and names in Bangla work', async () => {
  assert.strictEqual((await piece(uploadOf('empty.txt', 0), 0, '')).done, true);
  assert.strictEqual(fs.statSync(path.join(root, 'empty.txt')).size, 0);
  assert.strictEqual((await piece(uploadOf('আমার ছবি.txt', 2), 0, 'ok')).name, 'আমার ছবি.txt');
  const r = await get(`/api/download?path=${encodeURIComponent('আমার ছবি.txt')}`);
  assert.match(r.headers.get('content-disposition'), /filename\*=UTF-8''%E0%A6%86/);
});

test('an upload stops when the shared folder was changed, or is wrong', async () => {
  assert.strictEqual((await piece(uploadOf('x.txt', 1, { share: 'otherfolder1' }), 0, 'x')).status, 409);
  assert.strictEqual((await piece(uploadOf('x.txt', 1, { path: '../' }), 0, 'x')).status, 400);
  assert.strictEqual((await piece(uploadOf('x.txt', 1, { path: 'nothing' }), 0, 'x')).status, 404);
  assert.strictEqual((await piece(uploadOf('x.txt', 1), 0, 'too long')).status, 400);
  assert.strictEqual((await piece(uploadOf('x.txt', 1, { uploadId: '../../evil' }), 0, 'x')).status, 400);
  assert.strictEqual((await piece(uploadOf('../../escape.txt', 1), 0, 'x')).name, 'escape.txt');
});

test('nothing outside the shared folder and no hidden file can be opened', async () => {
  fs.writeFileSync(path.join(base, 'secret.txt'), 'secret');
  fs.writeFileSync(path.join(root, '.hidden'), 'secret');
  for (const p of ['../secret.txt', 'sub/../../secret.txt', '/../secret.txt', '.hidden', 'sub/../.hidden', '.landrop-uploads/x']) {
    for (const route of ['files', 'preview', 'stream', 'download']) assert.ok((await get(`/api/${route}?path=${encodeURIComponent(p)}`)).status >= 400, `${route} ${p}`);
  }
  assert.ok((await raw({ path: '/api/page/..%2fsecret.txt' })).status >= 400);
  assert.ok((await raw({ path: '/api/page/.hidden' })).status >= 400);
  assert.ok(!(await json('/api/files')).items.some((i) => i.name.startsWith('.')));
});

test('a broken shortcut does not break the list', { skip: process.platform === 'win32' }, async () => {
  fs.symlinkSync('/nowhere/at/all', path.join(root, 'broken'));
  const list = await json('/api/files');
  assert.strictEqual(list.status, 200);
  assert.ok(!list.items.some((i) => i.name === 'broken'));
});

test('parts of a file, for videos', async () => {
  fs.writeFileSync(path.join(root, 'v.mp4'), '0123456789');
  const r = await get('/api/stream?path=v.mp4', { Range: 'bytes=2-4' });
  assert.strictEqual(r.status, 206);
  assert.strictEqual(r.headers.get('content-type'), 'video/mp4');
  assert.strictEqual(await r.text(), '234');
  assert.strictEqual(await (await get('/api/stream?path=v.mp4', { Range: 'bytes=5-9999' })).text(), '56789');
  assert.strictEqual(await (await get('/api/stream?path=v.mp4', { Range: 'bytes=-3' })).text(), '789');
  assert.strictEqual((await get('/api/stream?path=empty.txt')).status, 200);
});

test('other websites cannot use LANDrop', async () => {
  const send = (headers) => raw({ method: 'POST', path: '/api/host/folder', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify({ path: root }) });
  assert.strictEqual((await send({ Origin: 'http://evil.test' })).status, 403);
  assert.strictEqual((await send({ Origin: 'null' })).status, 403);
  assert.strictEqual((await send({ Origin: url })).status, 200);
  assert.strictEqual((await raw({ path: '/api/files', headers: { Host: 'evil.test' } })).status, 403);
  assert.strictEqual((await raw({ path: '/api/files', headers: { Host: `my-pc.local:${port}` } })).status, 200);
  assert.strictEqual((await raw({ path: '/api/files', headers: { Host: 'my-pc:3000' } })).status, 200);
});

test('a web page from the shared folder is cut off from LANDrop', async () => {
  fs.writeFileSync(path.join(root, 'page.html'), '<script>1</script>');
  fs.writeFileSync(path.join(root, 'pic.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>');
  for (const p of ['/api/stream?path=page.html', '/api/page/page.html', '/api/stream?path=pic.svg']) {
    const rules = (await get(p)).headers.get('content-security-policy');
    assert.match(rules, /sandbox/); assert.doesNotMatch(rules, /same-origin/);
  }
  assert.match((await get('/')).headers.get('content-security-policy'), /script-src 'self';/);
});

test('choosing the folder', async () => {
  const other = path.join(base, 'other'); fs.mkdirSync(other);
  const before = share.id();
  assert.strictEqual((await (await post('/api/host/folder', { path: other })).json()).done, true);
  assert.notStrictEqual(share.id(), before);
  assert.strictEqual((await json('/api/state')).name, 'other');
  assert.strictEqual(createShare({ configFile, envFolder: null }).folder(), other, 'remembered after a restart');
  assert.ok((await (await post('/api/host/folder', { path: os.homedir() })).json()).warning);
  assert.ok((await (await post('/api/host/folder', { path: path.parse(base).root })).json()).warning);
  assert.strictEqual(share.folder(), other, 'a warning alone changes nothing');
  assert.strictEqual((await post('/api/host/folder', { path: path.join(base, 'nope') })).status, 404);
  assert.strictEqual((await post('/api/host/folder', { path: 'relative' })).status, 400);
  assert.strictEqual((await post('/api/host/folder', { path: path.join(base, 'secret.txt') })).status, 400);
  picked = root;
  assert.strictEqual((await (await post('/api/host/pick', {})).json()).path, root);
  fs.rmdirSync(other); // like a USB drive that was taken out
  const s = await json('/api/state');
  assert.strictEqual(s.ready, false); assert.strictEqual(s.missing, other);
  assert.strictEqual((await get('/api/files')).status, 409);
});

test('another device cannot choose the folder or see its path', { skip: process.platform === 'win32' }, async () => {
  // Comes through another server, so it does not count as this computer.
  const h = { 'X-Forwarded-For': '192.168.0.50' };
  assert.strictEqual((await post('/api/host/folder', { path: base }, h)).status, 403);
  assert.strictEqual((await get('/api/host/folders?path=/', h)).status, 403);
  assert.strictEqual((await get('/api/host/places', h)).status, 403);
  const s = await (await get('/api/state', h)).json();
  assert.strictEqual(s.isHost, false); assert.ok(!('folder' in s));
});
