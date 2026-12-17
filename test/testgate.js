'use strict';
// اختبار بوابة التيست ومفتاح الجهاز — على نسخة مؤقتة من الملفين، من غير سيرفر ولا قاعدة.
const assert = require('node:assert'), fs = require('node:fs'), path = require('node:path'), os = require('node:os'), crypto = require('node:crypto');
const { execFileSync, spawnSync } = require('node:child_process');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tg-'));
fs.mkdirSync(path.join(tmp, 'scripts'));
for (const f of ['testgate.js', 'scripts/testgate-device.js']) fs.copyFileSync(path.join(__dirname, '..', f), path.join(tmp, f));
fs.writeFileSync(path.join(tmp, '.testgate-token'), 'browser-token\n');
const TG = require(path.join(tmp, 'testgate.js'));
const cli = (...a) => execFileSync(process.execPath, [path.join(tmp, 'scripts/testgate-device.js'), ...a]).toString().trim();

let n = 0;
function run(url, headers) {
  const h = Object.assign({ host: 'test.diziel.app' }, headers || {});
  const req = { url, headers: h, rawHeaders: Object.entries(h).flat() };
  let status = 0;
  const handled = TG.check(req, { writeHead: (s) => { status = s; }, end: () => {} });
  return { pass: handled === false && !status, status, req };
}
function is(expected, label, url, headers) { n++; assert.strictEqual(run(url, headers).pass, expected, label); }

const a = cli('add', 'phone-a'), b = cli('add', 'phone-b');
assert.ok(a.length >= 43 && a !== b);
assert.ok(!fs.readFileSync(TG.DEVICES_FILE, 'utf8').includes(a), 'المفتاح نفسه مش متخزن');
const H = (k, extra) => Object.assign({ 'x-dz-device-key': k }, extra || {});
const cookie = 'dzgate=' + crypto.createHmac('sha256', 'browser-token').update('diziel-test-gate-v1').digest('hex');

is(true, 'device key on api', '/api/login', H(a));
is(true, 'https forwarded', '/api/portal/home?x=1', H(a, { 'x-forwarded-proto': 'https' }));
is(false, 'no header', '/api/login');
is(false, 'wrong key', '/api/login', H('nope'));
is(false, 'browser token is not a device key', '/api/login', H('browser-token'));
is(false, 'hash is not a key', '/api/login', H(TG.sha256(a)));
for (const u of ['/', '/index.html', '/api', '/apix/y', '/__gate', '/api/../index.html', '/api/%2e%2e/index.html', '/api\\..\\index.html', '//api/login', '/api/coord/inbox', '/api//coord/inbox', '/api/x/../coord/send']) is(false, 'outside scope ' + u, u, H(a));
for (const host of ['test.diziel.app.evil.com', 'xtest.diziel.app', 'dashboard.diziel.app', '']) is(false, 'host ' + host, '/api/login', H(a, { host }));
is(false, 'plain http', '/api/login', H(a, { 'x-forwarded-proto': 'http' }));
is(true, 'browser cookie still works', '/index.html', { cookie });

for (const [u, k] of [['/api/login', a], ['/index.html', a], ['/api/login', 'nope']]) {
  const r = run(u, H(k)); n++;
  assert.ok(!('x-dz-device-key' in r.req.headers) && !JSON.stringify(r.req.rawHeaders).includes('x-dz-device-key'), 'header scrubbed');
}

cli('revoke', 'phone-a');
is(false, 'revoked', '/api/login', H(a));
is(true, 'other device unaffected', '/api/login', H(b));
is(true, 'browser unaffected', '/api/login', { cookie });
assert.strictEqual(spawnSync(process.execPath, [path.join(tmp, 'scripts/testgate-device.js'), 'add', 'phone-a']).status, 1);
fs.writeFileSync(TG.DEVICES_FILE, 'broken');
is(false, 'broken file fails closed', '/api/login', H(b));
is(true, 'broken file keeps browser', '/api/login', { cookie });

fs.rmSync(tmp, { recursive: true, force: true });
console.log('testgate OK (' + n + ' cases)');
