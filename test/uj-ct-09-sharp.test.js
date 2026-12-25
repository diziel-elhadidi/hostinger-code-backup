'use strict';
// uj-ct-09-sharp.test.js — UJ-CT-09 «إشعار انتهاء العقد»
// عقد مفتوح: الاستحقاق = نهاية العقد − مدة الإشعار اللي على صف العقد نفسه.
// عقد موقّع: المهلة من الإعدادات؛ من غير الإعداد مفيش تنبيه مخترع — الشاشة تقول «محتاج إعداد».
const path = require('node:path'), fs = require('node:fs'), os = require('node:os');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('PASS ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };
const DIR = path.join(os.homedir(), '.dz-test-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
const D = require(path.join(ROOT, 'db'));
const C = require(path.join(ROOT, 'contractexpiry'));
C.ensure();
const day = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const insOC = (code, end, nd) => {
  const cols = D.db.prepare('PRAGMA table_info(open_contracts)').all().map((c) => c.name);
  const row = { code, client: null, start_date: day(-100), end_date: end, notice_days: nd, status: 'active' };
  const ks = Object.keys(row).filter((k) => cols.includes(k));
  D.db.prepare('INSERT INTO open_contracts(' + ks.join(',') + ') VALUES(' + ks.map(() => '?').join(',') + ')').run(...ks.map((k) => row[k]));
};
insOC('OC-SOON', day(10), 30);   // استحقاق الإشعار = النهاردة − ٢٠ → مستحق
insOC('OC-FAR', day(100), 5);    // استحقاق بعد ٩٥ يوم → مش مستحق
const d1 = C.due();
const rows1 = d1.rows || d1.notices || [];
const soon = rows1.find((r) => r.ref === 'OC-SOON' || r.code === 'OC-SOON');
ok(!!soon, 'العقد اللي دخل في مدة الإشعار ظهر في المستحق', rows1.map((r) => r.ref));
ok(soon && soon.notice_on === day(-20), 'تاريخ الإشعار = النهاية − ٣٠ يوم (من صف العقد)', soon && soon.notice_on);
ok(soon && soon.days_left === 10, 'وفاضل ١٠ أيام على نهاية العقد', soon && soon.days_left);
ok(!rows1.find((r) => (r.ref === 'OC-FAR' || r.code === 'OC-FAR')), 'العقد البعيد مش مستحق', rows1.map((r) => r.ref));

// العقود الموقّعة: من غير إعداد المهلة → «محتاج إعداد» ومفيش صف مخترع
ok(d1.skipped && d1.skipped.code === 'NEED_SETTING', 'من غير إعداد مهلة العقد الموقّع: مفيش تنبيه مخترع', d1.skipped);
try { D.setSetting('contract_expiry_lead_days', 30, 'test'); } catch (e) { D.db.prepare("INSERT INTO settings(k,v) VALUES('contract_expiry_lead_days',?) ON CONFLICT(k) DO UPDATE SET v=excluded.v").run(JSON.stringify(30)); try { D.bump(); } catch (x) { } }
const nap = () => { const t = Date.now() + 1100; while (Date.now() < t) { } }; nap();
ok(C.leadDays() === 30, 'المهلة بتتقرا من الإعدادات (٣٠ يوم)', C.leadDays());
const cc = D.db.prepare('PRAGMA table_info(client_contracts)').all();
const row = { contract_no: 'SC-1', party_code: 'OWN-1', valid_until: day(20), status: 'موقّع', kind: 'عقد', created_at: new Date().toISOString() };
const ks = cc.filter((c) => !c.pk).map((c) => c.name).filter((k) => k in row || (cc.find((c) => c.name === k).notnull && !cc.find((c) => c.name === k).dflt_value));
D.db.prepare('INSERT INTO client_contracts(' + ks.join(',') + ') VALUES(' + ks.map(() => '?').join(',') + ')').run(...ks.map((k) => (k in row ? row[k] : '')));
const d2 = C.due();
const rows2 = d2.rows || d2.notices || [];
const sc = rows2.find((r) => r.ref === 'SC-1' || r.contract_no === 'SC-1');
ok(!!sc, 'العقد الموقّع اللي فاضل له ٢٠ يوم دخل في المستحق بعد ضبط المهلة', rows2.map((r) => r.ref || r.contract_no));
console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
