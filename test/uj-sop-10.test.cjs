'use strict';
// ============================================================================
// UJ-SOP-10 — تقرير الالتزام بالإجراءات
//   القاعدة: كل إجراء = خطوات؛ الخطوة إما تلقائية بتتقري من بيانات النقلة نفسها أو يدوية بتتعلّم
//   من الشاشة. النسبة بتتحسب من البيانات — مفيش رقم مكتوب في الكود، ومفيش تقييم من غير دليل.
// التشغيل: node test/uj-sop-10.test.cjs
// ============================================================================
const fs = require('node:fs'); const path = require('node:path'); const os = require('node:os');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-uj-sop-10');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => ({ ok: true }), assertNotProdWrite: () => true, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}

const D = require('../db'); const S = require('../sop');
const db = D.db;
for (const c of ['ops_emp_name', 'client_name', 'kinv', 'sinv', 'pod', 'settle_status']) { try { db.exec('ALTER TABLE operations ADD COLUMN ' + c + ' TEXT'); } catch (e) {} }

const ins = db.prepare('INSERT INTO operations(code,status,delivery_date,start_date,ops_emp_name,client_name,client_bol_no,paper_waybill_status,on_time,kinv,sinv,settled,is_test) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,0)');
ins.run('OP-A', 'تم التسليم', '2026-12-03', '2026-12-01', 'محمود', 'شركة أ', 'BOL-1', 'مستلم', 'نعم', 'INV-1', 'SINV-1', 'نعم');
ins.run('OP-B', 'تم التسليم', '2026-12-05', '2026-12-04', 'محمود', 'شركة ب', 'BOL-2', '', 'لا', 'INV-2', 'SINV-2', 'نعم');
ins.run('OP-C', 'مقفلة مالياً', '2026-12-07', '2026-12-06', 'سيد', 'شركة ج', 'BOL-3', 'مستلم', 'نعم', 'INV-3', 'SINV-3', 'نعم');
ins.run('OP-D', 'ملغاة', '2026-12-09', '2026-12-08', 'محمود', 'شركة د', '', '', '', '', '', '');
ins.run('OP-E', 'تم التسليم', '2026-11-20', '2026-11-19', 'سيد', 'شركة هـ', '', '', '', '', '', '');

const defs = S.defs();
ok(defs.length >= 2 && defs.every((d) => d.steps.length), 'في إجراءات معرّفة وخطواتها بتتقرا', defs.map((d) => d.code));
const del = defs.find((d) => d.code === 'SOP-DELIVERY');
ok(!!del && del.steps.length === 3, 'إجراء التسليم ٣ خطوات (بوليصة · POD · الميعاد)', del && del.steps);

const c = S.compliance('2026-12');
ok(c.month === '2026-12', 'الشهر اللي اتطلب', c.month);
ok(c.ops === 3, 'الملغية ونقلة الشهر التاني مش داخلة (٣ نقلات)', c.ops);
const dRow = c.rows.find((r) => r.code === 'SOP-DELIVERY');
ok(dRow.ops === 3 && dRow.compliant === 2 && dRow.pct === 66.7, 'التسليم: ٢ من ٣ = ٦٦٫٧٪ (محسوبة من البيانات)', { ops: dRow.ops, compliant: dRow.compliant, pct: dRow.pct });
const podStep = dRow.steps_detail.find((s) => s.label.includes('POD'));
ok(podStep.missing === 1, 'الخطوة الناقصة (POD) بتعدّ النقلة الناقصة بس', podStep);
const breach = dRow.breaches.find((x) => x.code === 'OP-B');
ok(!!breach && breach.missing.length === 1 && /POD/.test(breach.missing[0].label), 'النقلة الناقصة بتظهر بالكود والخطوة الناقصة بالاسم (POD)', breach && breach.missing.map((m) => m.label));
ok(!breach.missing.some((m) => /الميعاد/.test(m.label)), '«تمت في الميعاد؟ = لا» إجابة مسجلة مش مخالفة — الناقص هو اللي متسجلش', breach.missing.map((m) => m.label));
ok(!dRow.breaches.some((x) => x.code === 'OP-A' || x.code === 'OP-C'), 'النقلات الكاملة مش في المخالفات');
const byEmp = dRow.by_employee;
const mah = byEmp.find((e) => e.name === 'محمود'), say = byEmp.find((e) => e.name === 'سيد');
ok(!!mah && mah.ops === 2 && mah.ok === 1 && mah.pct === 50, 'تقسيم الموظفين: محمود ١ من ٢ = ٥٠٪', mah);
ok(!!say && say.ops === 1 && say.pct === 100, 'سيد ١ من ١ = ١٠٠٪', say);

const sd = S.saveDef({ code: 'SOP-MANUAL', name: 'مراجعة مدير', dept: 'operations', steps: [{ label: 'مراجعة المدير' }] }, { username: 'admin' });
ok(sd.ok && sd.steps === 1, 'إجراء بخطوة يدوية اتعرّف', sd);
let m = S.compliance('2026-12').rows.find((r) => r.code === 'SOP-MANUAL');
ok(!!m && m.pct === 0, 'من غير تعليم: ٠٪ (مفيش دليل)', m && m.pct);
S.setStep({ sop: 'SOP-MANUAL', ref_code: 'OP-A', step_no: 0, done: true, note: 'راجعتها' }, { username: 'ops1' });
m = S.compliance('2026-12').rows.find((r) => r.code === 'SOP-MANUAL');
ok(m.compliant === 1 && m.breaches.length === 2, 'بعد تعليم خطوة OP-A: نقلة واحدة ملتزمة والباقي مخالف', { compliant: m.compliant, breaches: m.breaches.length });
S.setStep({ sop: 'SOP-MANUAL', ref_code: 'OP-A', step_no: 0, done: false }, { username: 'ops1' });
m = S.compliance('2026-12').rows.find((r) => r.code === 'SOP-MANUAL');
ok(m.compliant === 0, 'والرجوع عن التعليم بيرجّعها مخالفة — مفيش دليل مزيّف', m.compliant);

const sum = S.summary('2026-12');
ok(sum.ops === 3 && sum.sops === 3 && typeof sum.overall_pct === 'number', 'الملخص بيرجّع النقلات والإجراءات والمتوسط', { ops: sum.ops, sops: sum.sops, pct: sum.overall_pct });

const mkRes = () => ({ code: 0, body: null });
const send = (r, st, b) => { r.code = st; r.body = b; };
const forbid = (m) => { const e = new Error(m); e.status = 403; return e; };
const bad = (m) => { const e = new Error(m); e.status = 400; return e; };
(async () => {
  const res = mkRes();
  const handled = await S.route({ req: {}, res, url: new URL('http://x/api/sop'), p: ['sop'], method: 'GET', u: { role: 'operations', username: 'ops1' }, send, readBody: async () => ({}), forbid, bad });
  ok(handled === true && res.code === 200 && res.body && res.body.ops === 3, 'GET /api/sop بيرد ٢٠٠ بملخص الشهر', res.body && { ops: res.body.ops });
  const res2 = mkRes();
  await S.route({ req: {}, res: res2, url: new URL('http://x/api/sop/compliance?month=2026-12'), p: ['sop', 'compliance'], method: 'GET', u: { role: 'accountant', username: 'acc1' }, send, readBody: async () => ({}), forbid, bad });
  ok(res2.code === 200 && res2.body && Array.isArray(res2.body.rows), 'GET /api/sop/compliance بيرجّع صفوف الإجراءات', res2.body && res2.body.rows && res2.body.rows.length);
  let forbidden = null;
  try { await S.route({ req: {}, res: mkRes(), url: new URL('http://x/api/sop'), p: ['sop'], method: 'GET', u: { role: 'portal' }, send, readBody: async () => ({}), forbid, bad }); } catch (e) { forbidden = e; }
  ok(!!forbidden && forbidden.status === 403, 'حساب عميل مايشوفش تقرير الالتزام', forbidden && forbidden.message);

  const SV = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  ok(/p\[0\] === 'sop' \? EXT_SOP/.test(SV) && /EXT_SOP = optReq\('\.\/sop\.js'\)/.test(SV), 'الراوت متوصّل في server.js تحت /api/sop');
  const UI = fs.readFileSync(path.join(__dirname, '..', 'public', 'sopview.js'), 'utf8');
  ok(/api\/sop/.test(UI) && /window\.pageSop/.test(UI), 'شاشة الالتزام بتقرا من /api/sop وبتسجل صفحتها', 'public/sopview.js');
  const HTML = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');
  ok(/sopview\.js/.test(HTML), 'الشاشة متحمّلة كـ<script> في index.html');
  const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  ok(/k === 'sop'.*pageSop/.test(APP), 'وراوتر app.js بيفتح #/sop على الشاشة');

  console.log('\nUJ-SOP-10: ' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : 0);
})();
