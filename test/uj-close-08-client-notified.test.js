'use strict';
// ============================================================================
// UJ-CLOSE-08 — إشعار العميل بالإقفال
//   القديم: notify.js STAGE_STAFF_ONLY = ['مقفلة مالياً'] كان بيحجب الإقفال عن العميل
//   عن قصد، فماكانش بيوصله أي إشعار إن رحلته اتقفلت.
//   الجديد: الستاف بياخد النص المالي الداخلي، والعميل بياخد نص إقفال مخصص (من غير أرقام).
//   node test/uj-close-08-client-notified.test.js
// ============================================================================
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else { pass++; console.log('✓ ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-uj-close-08-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { if (process.env.DZ_TEST_VERBOSE) console.log('skip: ' + e.message); }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { if (process.env.DZ_TEST_VERBOSE) console.log('skip: ' + e.message); }

const D = require(path.join(ROOT, 'db'));
const NT = require(path.join(ROOT, 'notify'));
const db = D.db;
try { db.exec('ALTER TABLE users ADD COLUMN review_account INTEGER DEFAULT 0'); } catch (e) { }

db.prepare("INSERT INTO parties(code,name,type,status,approval) VALUES('CL-8','عميل بند ٨','عميل مباشر','نشط','معتمد')").run();
db.prepare("INSERT INTO parties(code,name,type,status,approval) VALUES('SP-8','مورد بند ٨','مورد','نشط','معتمد')").run();
const mkUser = (name, role, party) => { const h = D.hashPw('pw'); return Number(db.prepare('INSERT INTO users(username,name,role,party,salt,hash,active,must_change) VALUES(?,?,?,?,?,?,1,0)').run(name, name, role, party || null, h.salt, h.hash).lastInsertRowid); };
const uOps = mkUser('opsm8', 'ops_mgr');
const uClient = mkUser('cl8', 'portal', 'CL-8');
const uSupplier = mkUser('sp8', 'portal', 'SP-8');
const uActor = mkUser('actor8', 'operations');
const CPath = require.resolve(path.join(ROOT, 'compute'));
require.cache[CPath] = { id: CPath, filename: CPath, loaded: true, exports: { computeAll: () => ({ maps: { ops: new Map([['OP-8', { client: 'CL-8', supplier: 'SP-8', from_place: 'القاهرة', to_place: 'أسوان' }]]) } }) } };

const rowsFor = (uid) => db.prepare('SELECT * FROM notifications WHERE user_id=?').all(uid);
const all = () => db.prepare('SELECT * FROM notifications').all();

// ١) الإقفال: العميل لازم يوصله إشعار
NT.tripStage('OP-8', 'مقفلة مالياً', { id: uActor });
const c = rowsFor(uClient);
ok(c.length === 1, 'UJ-CLOSE-08: العميل وصله إشعار واحد عند الإقفال', c.length);
const n0 = c[0] || {};
ok(/اتقفلت/.test(String(n0.title || '')), 'نص الإشعار للعميل بيقول إن الرحلة اتقفلت', n0.title);
ok(n0.kind === 'stage_close' && n0.ref_type === 'operations' && n0.ref_code === 'OP-8', 'الإشعار متسجل بنوع stage_close ومرجع النقلة', [n0.kind, n0.ref_type, n0.ref_code].join('|'));
ok(String(n0.url || '').includes('/client/#/shipment/OP-8'), 'الإشعار بيفتح شاشة الشحنة بتاعة العميل', n0.url);
ok(!/\d{3,}/.test(String(n0.body || '').replace(/OP-8/g, '')), 'جسم الإشعار مافيهوش أي أرقام مالية', n0.body);
ok(!!n0.body_en && /closed/i.test(String(n0.body_en)), 'الإشعار له نسخة إنجليزية', n0.body_en);

// ٢) الستاف بياخد النص الداخلي زي ما هو
const ops = rowsFor(uOps);
ok(ops.length === 1 && /مالياً/.test(String(ops[0].title || '')), 'الستاف وصله نص الإقفال الداخلي', ops.map((x) => x.title).join(' | '));

// ٣) المورد ما بياخدش إشعار إقفال
ok(rowsFor(uSupplier).length === 0, 'المورد ما وصلهوش إشعار إقفال', rowsFor(uSupplier).length);

// ٤) تفضيل «تحديثات الرحلات» مقفول عند العميل = مفيش إشعار إقفال
const before = rowsFor(uClient).length;
NT.setPref(uClient, 'trip', false);
NT.tripStage('OP-8', 'مقفلة مالياً', { id: uActor });
ok(rowsFor(uClient).length === before, 'تفضيل الرحلات المقفول بيوقف إشعار الإقفال كمان', before + '→' + rowsFor(uClient).length);
NT.setPref(uClient, 'trip', true);

// ٥) المراحل العادية ما اتغيرتش: العميل لسه بياخد إشعار المرحلة
db.prepare('DELETE FROM notifications WHERE user_id>0').run();
NT.tripStage('OP-8', 'تم التسليم', { id: uActor });
const st = rowsFor(uClient);
ok(st.length === 1 && st[0].kind === 'stage', 'المراحل العادية لسه بتوصل للعميل بنوع stage', JSON.stringify(st.map((x) => [x.kind, x.title])));
ok(all().every((x) => x.kind !== 'stage_close' || x.ref_code === 'OP-8'), 'مفيش إشعار إقفال بنقلة تانية');

console.log((fail ? 'FAIL' : 'OK') + ' — ✓' + pass + ' ✗' + fail);
process.exit(fail ? 1 : 0);
