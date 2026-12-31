'use strict';
// ============================================================================
// UJ-TRUCK-08 — الحفظ والموافقات: حفظ الإسناد
//   القاعدة: لحظة ما الإسناد يتحفظ على النقلة (عربية + سواق)، وقت الإسناد ومين أسنده بيتكتبوا.
//   قبل كده كان الوقت بيتكتب بس لما العربية تتغير؛ فلو العربية كانت متسجلة والسواق هو اللي اتسند،
//   الحقول كانت تفضل فاضية والنقلة تبان من غير إسناد في معايير القياس.
// التشغيل: node test/uj-truck-08.test.cjs
// ============================================================================
const fs = require('node:fs'); const path = require('node:path'); const os = require('node:os');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-uj-truck-08');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => ({ ok: true }), assertNotProdWrite: () => true, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}

const D = require('../db'); const MET = require('../metrics');
const db = D.db;
const U = { username: 'ops1', name: 'محمود' };
const NOW = '2026-12-21T00:30:00.000Z';

let st = MET.assignStamp(null, { truck: 'TR-1', driver: 'DR-1' }, U, NOW);
ok(!!st && st.assigned_at === NOW && st.assigned_by === 'ops1', 'أول إسناد (عربية + سواق): الوقت والمين بيتكتبوا', st);
ok(st.assigned_source === 'staff', 'مصدر الإسناد = ستاف', st.assigned_source);

st = MET.assignStamp({ code: 'OP-1', truck: 'TR-1', driver: '', assigned_at: null }, { truck: 'TR-1', driver: 'DR-1' }, U, NOW);
ok(!!st && st.assigned_at === NOW, 'عربية متسجلة + سواق جديد والحقول فاضية: الإسناد بيتختم (ده اللي كان ناقص)', st);

st = MET.assignStamp({ code: 'OP-1', truck: 'TR-1', driver: 'DR-1', assigned_at: '2026-12-01T08:00:00.000Z', assigned_by: 'ops0' }, { truck: 'TR-1', driver: 'DR-2' }, U, NOW);
ok(st === null, 'تغيير السواق لوحده والإسناد مختوم: الوقت القديم ما يتكتبش عليه', st);

st = MET.assignStamp({ code: 'OP-1', truck: 'TR-1', driver: 'DR-1', assigned_at: '2026-12-01T08:00:00.000Z', assigned_by: 'ops0' }, { truck: 'TR-2', driver: 'DR-1' }, U, NOW);
ok(!!st && st.assigned_at === NOW && st.assigned_by === 'ops1', 'تغيير العربية: ختم جديد بالوقت والمين', st);

st = MET.assignStamp({ code: 'OP-1', truck: '', driver: '' }, { truck: 'TR-3', driver: '' }, U, NOW);
ok(!!st && st.assigned_at === NOW, 'عربية اتحددت لوحدها (لسه من غير سواق): برضه لحظة إسناد وبتتختم زي الأول', st);
st = MET.assignStamp({ code: 'OP-1', truck: '', driver: '' }, { truck: '', driver: '' }, U, NOW);
ok(st === null, 'حفظ من غير عربية ولا سواق: مفيش ختم ولا وقت مزوّف', st);

st = MET.assignStamp({ code: 'OP-1', truck: 'TR-1', driver: 'DR-1', assigned_at: null, assigned_source: 'owner_portal' }, { truck: 'TR-1', driver: 'DR-1' }, U, NOW);
ok(!!st && st.assigned_source === 'owner_portal', 'إسناد جاي من بوابة المالك: المصدر بيفضل مالك', st && st.assigned_source);

db.prepare("INSERT INTO operations(code,status,truck,driver,is_test) VALUES('OP-T','جاري التنفيذ','TR-9','',0)").run();
const before = db.prepare("SELECT assigned_at,assigned_by,assigned_source FROM operations WHERE code='OP-T'").get();
ok(!before.assigned_at, 'النقلة اتبنت من غير وقت إسناد (الحالة اللي كان بيشتكي منها البند)', before);
const patch = MET.assignStamp(before, { truck: 'TR-9', driver: 'DR-9' }, U, NOW);
D.update('operations', 'OP-T', Object.assign({ truck: 'TR-9', driver: 'DR-9' }, patch), 'ops1');
const after = db.prepare("SELECT assigned_at,assigned_by,assigned_source,truck,driver FROM operations WHERE code='OP-T'").get();
ok(after.assigned_at === NOW && after.assigned_by === 'ops1', 'بعد الحفظ: النقلة بقى عليها وقت ومين الإسناد', after);
ok(after.assigned_source === 'staff' && after.truck === 'TR-9' && after.driver === 'DR-9', 'والمصدر والبيانات زي ما هي', after);

const SV = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
ok(/require\('\.\/metrics'\)\.assignStamp\(existing, full, u, D\.now\(\)\)/.test(SV), 'مسار حفظ النقلة في server.js بينادي assignStamp', 'server.js');
ok(/if \(full\.truck && \(!existing \|\| full\.truck !== existing\.truck\)\) \{ out\.assigned_at/.test(SV), 'وسلوك تغيير العربية القديم لسه موجود (ما اتشالش)', 'server.js');
const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
ok(/احفظ الإسناد/.test(APP), 'زر «احفظ الإسناد» موجود في الشاشة');
ok(/tripAssignDialog/.test(APP) && /api\('operations\/' \+ encodeURIComponent\(row\.code\), \{ method: 'PUT'/.test(APP), 'الزر بيحفظ الإسناد على النقلة نفسها بـPUT operations/<code>');
ok(/onclick: \(\) => tripAssignDialog\(r\)/.test(APP), 'وفيه زرار إسناد/تغيير إسناد على كارت النقلة');

console.log('\nUJ-TRUCK-08: ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
