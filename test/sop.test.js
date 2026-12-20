'use strict';
// اختبار الالتزام بالإجراءات (sop.js) — node test/sop.test.js
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };
const eq = (g, w, l) => ok(Math.abs((+g) - (+w)) <= 0.011, l, `متوقع ${w} · طلع ${g}`);
const same = (g, w, l) => ok(String(g) === String(w), l, `متوقع ${w} · طلع ${g}`);

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sop-'));
const db = new DatabaseSync(path.join(dir, 'app.db'));
db.exec(`CREATE TABLE operations (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, status TEXT, start_date TEXT, delivery_date TEXT, ops_emp_name TEXT,
  client_name TEXT, client_bol_no TEXT, pod TEXT, on_time TEXT, kinv TEXT, sinv TEXT, settled INTEGER, waybill_status TEXT, paper_waybill_status TEXT, settle_status TEXT, is_test INTEGER DEFAULT 0);`);
const io = db.prepare('INSERT INTO operations(code,status,start_date,delivery_date,ops_emp_name,client_name,client_bol_no,pod,on_time,kinv,sinv,settled,is_test) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,0)');
io.run('OP-1', 'تم التسليم', '2026-12-01', '2026-12-02', 'محمود', 'شركة أ', 'BOL-1', 'POD-1', 'نعم', 'INV-1', 'SINV-1', 1);
io.run('OP-2', 'تم التسليم', '2026-12-03', '2026-12-04', 'محمود', 'شركة أ', 'BOL-2', '', 'لا', 'INV-2', '', 0);
io.run('OP-3', 'جاري التنفيذ', '2026-12-10', '', 'سيد', 'شركة ب', '', '', '', '', '', 0);

const settings = { kpi: {} };
const S = require('../sop').setDb({ db, getSettings: () => settings, setSetting: (k, v) => { settings[k] = v; }, noTest: () => '' });
S.ensure();
const d = S.defs();
eq(d.length, 2, 'إجراءين افتراضيين عند أول تشغيل');
eq(d[0].steps.length, 3, 'خطوات إجراء التسليم');
ok(d[0].steps.every((s) => !!s.key), 'الخطوات الافتراضية تلقائية');

const c = S.compliance('2026-12');
eq(c.ops, 3, 'النقلات في الشهر');
const del = c.rows.find((r) => r.code === 'SOP-DELIVERY');
eq(del.ops, 3, 'إجراء التسليم على ٣ نقلات');
eq(del.compliant, 1, 'نقلة واحدة مكتملة الخطوات');
eq(del.pct, 33.3, 'نسبة الالتزام بإجراء التسليم');
eq(del.steps_detail.find((s) => s.step === 1).missing, 2, 'خطوة POD ناقصة على نقلتين');
eq(del.steps_detail.find((s) => s.step === 0).missing, 1, 'خطوة البوليصة ناقصة على نقلة');
const bil = c.rows.find((r) => r.code === 'SOP-BILLING');
eq(bil.compliant, 1, 'نقلة واحدة مكتملة مستنداتها');
eq(bil.pct, 33.3, 'نسبة الالتزام بالتحصيل');
const mah = del.by_employee.find((e) => e.name === 'محمود');
eq(mah.ops, 2, 'نقلات الموظف');
eq(mah.pct, 50, 'التزام الموظف = ١ من ٢');
eq(c.overall_pct, 33.3, 'الالتزام الكلي');

const nd = S.saveDef({ name: 'مراجعة هاتفية بعد التسليم', dept: 'operations', steps: [{ label: 'اتصال بالعميل', key: null }] }, { username: 'admin' });
ok(nd.ok, 'تعريف إجراء جديد');
same(nd.steps, 1, 'خطوة واحدة');
S.setStep({ sop: nd.code, ref_code: 'OP-1', step_no: 0, done: true }, { username: 'ops' });
let c2 = S.compliance('2026-12');
eq(c2.rows.find((r) => r.code === nd.code).compliant, 1, 'الخطوة اليدوية بتحسب لما تتعلّم');
S.setStep({ sop: nd.code, ref_code: 'OP-1', step_no: 0, done: false }, { username: 'ops' });
c2 = S.compliance('2026-12');
eq(c2.rows.find((r) => r.code === nd.code).compliant, 0, 'إلغاء الخطوة بيرجّعها ناقصة');

let err = null; try { S.saveDef({ name: '' }, {}); } catch (e) { err = e.message; }
ok(err && /اسم الإجراء/.test(err), 'إجراء من غير اسم مرفوض', err);
err = null; try { S.saveDef({ name: 'فاضي', steps: [] }, {}); } catch (e) { err = e.message; }
ok(err && /خطوة واحدة/.test(err), 'إجراء من غير خطوات مرفوض', err);
err = null; try { S.setStep({ sop: '', ref_code: '', step_no: 0 }, {}); } catch (e) { err = e.message; }
ok(err && /ناقصة/.test(err), 'خطوة بلا بيانات مرفوضة', err);

const sum = S.summary('2026-12');
eq(sum.defs.length, 3, 'الملخص: عدد الإجراءات');
ok(sum.overall_pct != null, 'الملخص: نسبة الالتزام');
try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { }
console.log(fails ? `\nFAIL ${fails}` : '\nOK sop all checks');
process.exit(fails ? 1 : 0);
