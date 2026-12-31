const assert = require('node:assert');
const { test } = require('node:test');
const { cleanName, attachment } = require('../src/lib/names');
const { sortAddresses } = require('../src/lib/network');
const { showNumber } = require('../src/lib/sheet');
const { decode, parseTable } = require('../src/lib/text');
const { markdownToHtml } = require('../src/lib/renderers');

test('file names are safe on Windows and stay the same elsewhere', () => {
  assert.strictEqual(cleanName('a:b?.txt', 'win32'), 'a_b_.txt');
  assert.strictEqual(cleanName('a:b?.txt', 'linux'), 'a:b?.txt');
  assert.strictEqual(cleanName('CON.txt', 'win32'), '_CON.txt');
  assert.strictEqual(cleanName('end. ', 'win32'), 'end');
  assert.strictEqual(cleanName('..', 'linux'), 'file');
  assert.strictEqual(cleanName('.env', 'linux'), '_.env');
  assert.strictEqual(cleanName('C:\\x\\y.txt', 'linux'), 'y.txt');
  const long = cleanName(`${'আ'.repeat(200)}.pdf`, 'linux');
  assert.ok(Buffer.byteLength(long) <= 240 && long.endsWith('.pdf'));
  assert.ok(!/[\r\n"]/.test(attachment('a"\r\nb.txt').replace(/filename="[^"]*"/, '')));
});

test('the Wi-Fi address wins from virtual network cards', () => {
  const v4 = (address, mac = '3c:00:00:00:00:01') => [{ family: 'IPv4', internal: false, address, mac }];
  const list = sortAddresses({
    'VirtualBox Host-Only Network': v4('192.168.56.1', '0a:00:27:00:00:0b'), 'Ethernet 3': v4('192.168.99.1', '00:50:56:c0:00:08'),
    'vEthernet (WSL)': v4('172.20.0.1'), 'Wi-Fi': v4('192.168.0.105'), Bluetooth: v4('169.254.1.2'),
  }, null);
  assert.strictEqual(list[0].address, '192.168.0.105');
});

test('CSV with quotes, other separators and line breaks', () => {
  assert.deepStrictEqual(parseTable('a,b\r\n"x, ""y""","1\n2"\r\n', 10).rows, [['a', 'b'], ['x, "y"', '1\n2']]);
  assert.deepStrictEqual(parseTable('a;b,c;d\n1;2;3', 10).rows, [['a', 'b,c', 'd'], ['1', '2', '3']]);
  const t = parseTable('a\n1\n2\n3', 2);
  assert.strictEqual(t.rows.length, 2); assert.strictEqual(t.more, true);
});

test('text in different encodings, and no text at all', () => {
  assert.strictEqual(decode(Buffer.from('\ufeffhi', 'utf16le')), 'hi');
  assert.strictEqual(decode(Buffer.from([0x63, 0x61, 0x66, 0xe9])), 'café');
  assert.strictEqual(decode(Buffer.from([1, 0, 2, 200]), { sure: false }), null);
  assert.strictEqual(decode(Buffer.from('আ').subarray(0, 2), { sure: false, cut: true }), '');
});

test('Markdown', () => {
  assert.match(markdownToHtml('---\ntitle: x\n---\n# Hi'), /^<h1>Hi/);
});

test('numbers from Excel keep every digit', () => {
  assert.strictEqual(showNumber('8801712345678', '', false), '8801712345678'); // a phone number
  assert.strictEqual(showNumber('0.30000000000000004', '', false), '0.3');
  assert.strictEqual(showNumber('46387', 'yyyy-mm-dd', false), '2026-12-31');
});
