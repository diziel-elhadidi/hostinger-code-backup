'use strict';
// test/uj-owner-13-5-sharp.test.js — UJ-OWNER-13-5
// تحديث بيانات المالك: مستحق كل ٦ شهور (١٨٢ يوم) أو فورًا لما حالة المالك تتغير.
const fs = require('node:fs'), path = require('node:path'), Module = require('node:module');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (c) { pass++; console.log('PASS ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' — ' + x : '')); } };

const DIR = '/home/sandbox/dz-test-owner135-' + process.pid;
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
function stub(f, ex) { try { const p = require.resolve(path.join(ROOT, f)); const m = new Module(p); m.filename = p; m.loaded = true; m.exports = ex; require.cache[p] = m; } catch (e) { } }
stub('envguard', { ROOTS: {}, TEST_ALLOW_ENV: 'X', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => true, testAllowOn: () => true, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) });
stub('procsafe', { alert: () => { }, note: () => { }, warn: () => { }, install: () => { } });

const D = require(path.join(ROOT, 'db'));
const OR = (() => { try { return require(path.join(ROOT, 'ownerrefresh')); } catch (e) { return null; } })();
const day = 86400000;
const iso = (d) => new Date(Date.now() - d * day).toISOString();
const st = (c) => (OR && OR.stateOf ? OR.stateOf(c) : null) || {};

function mkOwner(code, name, status, createdDaysAgo) {
  D.db.prepare("INSERT INTO parties(code,name,type,status,created_at,is_test) VALUES(?,?,?,?,?,0)")
    .run(code, name, 'مالك فرد', status, iso(createdDaysAgo));
}
mkOwner('OW-OLD', 'مالك قديم', 'نشط', 300);
mkOwner('OW-NEW', 'مالك جديد', 'نشط', 10);

ok('موديول مراجعة الملاك موجود', !!OR && typeof OR.stateOf === 'function');
ok('السياسة ٦ شهور / ١٨٢ يوم', !!OR && OR.MONTHS === 6 && OR.DAYS === 182, OR ? OR.MONTHS + '/' + OR.DAYS : '—');

const oldOne = st('OW-OLD');
ok('مالك من ٣٠٠ يوم بلا مراجعة = مستحق', oldOne.due === true, JSON.stringify(oldOne.reasons));
ok('السبب مكتوب (مفيش مراجعة)', (oldOne.reasons || []).some((r) => r.includes('مفيش مراجعة')), (oldOne.reasons || []).join(' · '));

const newOne = st('OW-NEW');
ok('مالك جديد من ١٠ يوم = مش مستحق', newOne.due === false, JSON.stringify(newOne.reasons));

const mk = (OR && OR.mark) ? OR.mark({ party: 'OW-OLD', by: 'admin', note: 'مراجعة دورية' }) : null;
ok('المراجعة اتسجلت', !!mk && mk.ok === true && mk.id > 0, JSON.stringify(mk));
ok('بعد المراجعة مش مستحق', st('OW-OLD').due === false, JSON.stringify(st('OW-OLD').reasons));

D.db.prepare("UPDATE parties SET status='موقوف' WHERE code='OW-OLD'").run();
const after = st('OW-OLD');
ok('تغيير الحالة بيخلي المراجعة مستحقة فورًا', after.due === true, JSON.stringify(after.reasons));
ok('السبب بيذكر تغيير الحالة', (after.reasons || []).some((r) => r.includes('حالة المالك اتغيرت')), (after.reasons || []).join(' · '));

const L = (OR && OR.list) ? OR.list() : null;
ok('القايمة بتعدّ المستحقين', !!L && L.total >= 2 && L.due >= 1, L && (L.due + '/' + L.total));
ok('السياسة معلنة في القايمة (also_on_status_change)', !!L && !!L.policy && L.policy.also_on_status_change === true, L && JSON.stringify(L.policy));

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
process.exit(fail ? 1 : 0);
