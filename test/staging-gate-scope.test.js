'use strict';
// بوابة التيست: التلات حالات — بيئة مش تيست من غير فلاج (مفتوح) · تيست من غير فلاج (مقفول) · تيست + فلاج صالح (مفتوح)
const fs = require('fs'), path = require('path'), os = require('os');
const ROOT = path.join(__dirname, '..');
const src = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
const start = src.indexOf('const STAGING_FLAG');
const gStart = src.indexOf('function stagingGate(req) {');
const gEnd = src.indexOf('\n}\n', src.indexOf('return val.ok', gStart) > 0 ? src.indexOf('return val.ok', gStart) : gStart);
const block = src.slice(start, gEnd + 3);
let pass = 0, fail = 0;
function ok(name, cond, extra) { if (cond) { pass++; console.log('PASS ' + name); } else { fail++; console.log('FAIL ' + name + (extra ? ' :: ' + extra : '')); } }

function load(env) {
  const D = { audit: () => {} };
  const proc = { env: Object.assign({}, env) };
  const fn = new Function('fs', 'process', 'D', 'require', 'module', block + '\nreturn { stagingGate: stagingGate, isTest: _sgIsTestEnv };');
  return fn(fs, proc, D, require, {});
}
const req = { headers: {}, socket: { remoteAddress: '127.0.0.1' } };

// 1) بيئة مش تيست (زي برود) من غير فلاج → مفتوح
const prod = load({ DATA_DIR: '/home/u203575446/domains/dashboard.diziel.app/ops-data', DZ_STAGING_FLAG: '/tmp/definitely-absent-flag-' + Date.now() });
ok('بيئة مش تيست من غير فلاج = مفتوح', prod.stagingGate(req).ok === true, JSON.stringify(prod.stagingGate(req)));

// 2) بيئة تيست من غير فلاج → مقفول
const testNoFlag = load({ DATA_DIR: '/home/u203575446/domains/test.diziel.app/ops-data', DZ_STAGING_FLAG: '/tmp/absent-test-flag-' + Date.now() });
ok('بيئة تيست من غير فلاج = مقفول', testNoFlag.stagingGate(req).ok === false, JSON.stringify(testNoFlag.stagingGate(req)));

// 3) بيئة تيست + فلاج صالح → مفتوح
const flag = path.join(os.tmpdir(), 'dz-gate-test-' + process.pid + '.json');
fs.writeFileSync(flag, JSON.stringify({ until: new Date(Date.now() + 3600000).toISOString(), ips: ['127.0.0.1'], by: 'test', note: 'test' }), { mode: 0o600 });
fs.chmodSync(flag, 0o600);
const testFlag = load({ DATA_DIR: '/home/u203575446/domains/test.diziel.app/ops-data', DZ_STAGING_FLAG: flag });
ok('بيئة تيست + فلاج صالح = مفتوح', testFlag.stagingGate(req).ok === true, JSON.stringify(testFlag.stagingGate(req)));

// 4) بيئة تيست + فلاج منتهي → مقفول (تأكيد إن fail-closed لسه شغال في التيست)
fs.writeFileSync(flag, JSON.stringify({ until: new Date(Date.now() - 60000).toISOString(), ips: ['127.0.0.1'], by: 'test' }), { mode: 0o600 });
const expired = load({ DATA_DIR: '/home/u203575446/domains/test.diziel.app/ops-data', DZ_STAGING_FLAG: flag });
ok('بيئة تيست + فلاج منتهي = مقفول', expired.stagingGate(req).ok === false, JSON.stringify(expired.stagingGate(req)));
try { fs.unlinkSync(flag); } catch (e) {}

console.log('\nبوابة التيست: ' + pass + ' نجح، ' + fail + ' فشل');
process.exit(fail ? 1 : 0);
