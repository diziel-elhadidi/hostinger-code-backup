'use strict';
// ============================================================================
// test/g4-EXPENSES-CONFIRM.test.js — EXPENSES-CONFIRM
// (أمر main ٢٨ ديسمبر ٢٠٢٦: راوت POST /api/portal/expenses/:id/confirm بينده
//  IV.confirmExpense(id, by) — صاحب الطلب أو الستاف بس، والمبلغ مايتغيّرش.)
// التشغيل: node test/g4-EXPENSES-CONFIRM.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 280) : '')); } else { pass++; console.log('ok ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-expconfirm');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assert: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const PO = require('../portal');
const IV = require('../invoices');

const mkE = (c, d) => (m) => { const e = new Error(m || d); e.status = c; throw e; };
async function call(p, method, u, body) {
  const res = { status: null, payload: null };
  const send = (r, code, payload) => { res.status = code; res.payload = payload; };
  const req = { url: '/api/' + p.join('/'), method, headers: {}, socket: {} };
  try {
    const handled = await PO.route({ req, res, url: new URL('http://x/api/' + p.join('/')), p, method, u, send, readBody: async () => body || {}, bad: mkE(400, 'bad'), forbid: mkE(403, 'forbid'), nf: mkE(404, 'nf') });
    return { handled, status: res.status, payload: res.payload, error: null };
  } catch (e) { return { handled: true, status: e.status || 500, payload: null, error: e.message }; }
}

const OWNER_CLIENT = { username: 'client1', role: 'portal', name: 'عميل', party: 'PT-1', id: 51 };
const OTHER_CLIENT = { username: 'client2', role: 'portal', name: 'عميل تاني', party: 'PT-2', id: 52 };
const ACC = { username: 'acc1', role: 'accountant', name: 'محاسب', id: 53 };

(async () => {
  const t = D.now();
  D.db.prepare('INSERT INTO parties(code,name,type,status,created_at) VALUES(?,?,?,?,?)').run('PT-1', 'عميل صاحب الطلب', 'عميل مباشر', 'نشط', t);
  D.db.prepare('INSERT INTO parties(code,name,type,status,created_at) VALUES(?,?,?,?,?)').run('PT-2', 'عميل تاني', 'عميل مباشر', 'نشط', t);
  try { D.db.prepare('INSERT INTO offers(code,date,client,created_at) VALUES(?,?,?,?)').run('OF-1', D.now().slice(0, 10), 'PT-1', t); } catch (e) { }
  D.db.prepare("INSERT INTO request_expenses(offer_code,kind,bearer,amount,created_at) VALUES(?,?,?,?,?)").run('OF-1', 'مصروف تفريغ', 'customer', 750, t);
  const row = D.db.prepare("SELECT id FROM request_expenses WHERE offer_code='OF-1'").get();
  D.bump();
  const id = Number(row.id);

  console.log('== EXPENSES-CONFIRM: صاحب الطلب والستاف بس ==');
  let r = await call(['portal', 'expenses', String(id), 'confirm'], 'POST', OTHER_CLIENT, {});
  ok('عميل تاني ⇒ ٤٠٣', r.status === 403, { status: r.status, error: r.error });
  ok('ومفيش تأكيد اتسجل بالغلط', Number(D.db.prepare('SELECT confirmed FROM request_expenses WHERE id=?').get(id).confirmed) === 0);
  r = await call(['portal', 'expenses', '999999', 'confirm'], 'POST', OWNER_CLIENT, {});
  ok('مصروف مش موجود ⇒ ٤٠٤', r.status === 404, { status: r.status, error: r.error });
  r = await call(['portal', 'expenses', 'abc', 'confirm'], 'POST', OWNER_CLIENT, {});
  ok('رقم غلط ⇒ ٤٠٠', r.status === 400, { status: r.status, error: r.error });

  const before = D.db.prepare('SELECT amount, confirmed, confirmed_at, confirmed_by FROM request_expenses WHERE id=?').get(id);
  r = await call(['portal', 'expenses', String(id), 'confirm'], 'POST', OWNER_CLIENT, {});
  ok('صاحب الطلب ⇒ ٢٠٠', r.status === 200 && r.payload && r.payload.ok === true, { status: r.status, error: r.error, payload: r.payload });
  const after = D.db.prepare('SELECT amount, confirmed, confirmed_at, confirmed_by FROM request_expenses WHERE id=?').get(id);
  ok('التأكيد اتسجل بمين وامتى', Number(after.confirmed) === 1 && !!after.confirmed_at && after.confirmed_by === 'client1', after);
  ok('المبلغ ما اتغيّرش (المبلغ داخل من الأول)', Number(after.amount) === Number(before.amount), { before: before.amount, after: after.amount });

  console.log('== EXPENSES-CONFIRM: تأكيد مرتين مايكسرش حاجة ==');
  const again = await call(['portal', 'expenses', String(id), 'confirm'], 'POST', OWNER_CLIENT, {});
  ok('تأكيد تاني ⇒ ٢٠٠ من غير كسر', again.status === 200 && again.payload && again.payload.ok === true, { status: again.status, error: again.error });
  ok('والقيمة فضلت مؤكدة مرة واحدة', Number(D.db.prepare('SELECT confirmed FROM request_expenses WHERE id=?').get(id).confirmed) === 1);

  console.log('== EXPENSES-CONFIRM: الستاف المالي بيعملها ==');
  D.db.prepare("INSERT INTO request_expenses(offer_code,kind,bearer,amount,created_at) VALUES(?,?,?,?,?)").run('OF-1', 'مصروف تحميل', 'customer', 250, t);
  const id2 = Number(D.db.prepare("SELECT id FROM request_expenses WHERE kind='مصروف تحميل'").get().id);
  r = await call(['portal', 'expenses', String(id2), 'confirm'], 'POST', ACC, {});
  ok('المحاسب ⇒ ٢٠٠', r.status === 200, { status: r.status, error: r.error });

  console.log('== EXPENSES-CONFIRM: الربط في الكود ==');
  const src = fs.readFileSync(path.join(__dirname, '..', 'portal.js'), 'utf8');
  ok('الراوت بينده IV.confirmExpense(id, by) — مش حساب تاني', /IV\.confirmExpense\(id, \(u && u\.username\) \|\| null\)/.test(src));
  ok('الراوت مابيعدّلش أي مبلغ', !/UPDATE request_expenses SET[^;]*amount/.test(src.split('EXPENSES-CONFIRM')[1].split('if (p[0]')[0] || ''));
  ok('NOT_FOUND ⇒ ٤٠٤ · CONFIRM_FAILED ⇒ ٤٠٠', /out\.code === 'NOT_FOUND'\) throw nf/.test(src) && /throw bad\(\(out && out\.message\)/.test(src));

  console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('FAILED: ' + (e && e.stack || e)); process.exit(1); });
