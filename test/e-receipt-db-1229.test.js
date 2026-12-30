'use strict';
// test/e-receipt-db-1229.test.js — UJ-NEW-15 على قاعدة بيانات حقيقية (٣٠ ديسمبر ٢٠٢٦)
// اللي بيتقاس: الإيصال بيتكتب في الجدول برقم متسلسل · البصمة بتمسك أي تعديل · الإلغاء بحالة مش بحذف ·
// الطرف من الجلسة أو من أطراف مسجّلة · التحقق بيقرا من القاعدة.
const path = require('node:path');
const fs = require('node:fs');
const { DatabaseSync } = require('node:sqlite');

const db = new DatabaseSync(':memory:');
const dbPath = path.join(__dirname, '..', 'db.js');
const madeStub = !fs.existsSync(dbPath);
if (madeStub) fs.writeFileSync(dbPath, 'module.exports = {};\n');
const stub = {
  db, now: () => new Date().toISOString(),
  tx: (fn) => { db.exec('BEGIN'); try { fn(); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; } },
  audit: () => {}, noTest: () => '', getSettings: () => ({}), setSetting: () => {}, bump: () => {},
};
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: stub, children: [], paths: [] };
const E = require('../ereceipt');

let pass = 0; const fails = [];
const ok = (name, cond, extra) => { if (cond) { pass++; } else { fails.push(name + (extra !== undefined ? ' :: ' + JSON.stringify(extra) : '')); } };

function env(body, user) {
  const out = { status: null, body: null, sent: false };
  const send = (res, status, obj) => { out.status = status; out.body = obj; out.sent = true; return true; };
  const bad = (m) => Object.assign(new Error(m), { status: 400 });
  const forbid = (m) => Object.assign(new Error(m), { status: 403 });
  const nf = (m) => Object.assign(new Error(m || 'x'), { status: 404 });
  return { out, ctx: { req: { url: '' }, res: {}, method: 'POST', u: user || { username: 'acc1', role: 'accountant' }, send, bad, forbid, nf, readBody: async () => body } };
}
async function call(segments, method, body, user, query) {
  const e = env(body, user);
  e.ctx.p = segments; e.ctx.method = method; e.ctx.req.url = '/api/' + segments.join('/') + (query ? '?' + query : '');
  const handled = await E.route(e.ctx);
  return { handled, status: e.out.status, body: e.out.body };
}
async function expectError(segments, method, body, user) {
  const e = env(body, user);
  e.ctx.p = segments; e.ctx.method = method; e.ctx.req.url = '/api/' + segments.join('/');
  try { await E.route(e.ctx); return { threw: false }; } catch (err) { return { threw: true, status: err.status, message: err.message }; }
}

(async () => {
  E.ensure();
  ok('جدول ereceipts اتعمل', db.prepare('PRAGMA table_info(ereceipts)').all().length > 0, null);
  db.exec('CREATE TABLE parties (code TEXT PRIMARY KEY, name TEXT)');
  db.prepare('INSERT INTO parties (code,name) VALUES (?,?)').run('CL-1', 'عميل ١');
  db.prepare('INSERT INTO parties (code,name) VALUES (?,?)').run('CL-2', 'عميل ٢');

  // ١) إصدار
  const r1 = await call(['ereceipts', 'issue'], 'POST', { party: 'CL-1', amount: 1500, method: 'CASH', operation: 'op-1', paid_at: '2026-12-30T10:00:00Z' });
  ok('الإصدار رجع 200', r1.status === 200, r1);
  const row1 = db.prepare('SELECT * FROM ereceipts').get();
  ok('الصف اتكتب في القاعدة', row1 && row1.party === 'CL-1' && row1.amount === 1500 && row1.method === 'CASH', row1);
  ok('الرقم تسلسلي بالشهر', row1.number === 'RC-202612-000001', row1.number);
  ok('البصمة متسجلة (٣٢ حرف)', typeof row1.checksum === 'string' && row1.checksum.length === 32, row1.checksum);

  // ٢) إصدار تاني = رقم مختلف
  const r2 = await call(['ereceipts', 'issue'], 'POST', { party: 'CL-2', amount: 200, method: 'INSTAPAY', paid_at: '2026-12-30T11:00:00Z' });
  ok('الرقم التاني 000002', r2.body.number === 'RC-202612-000002', r2.body.number);
  ok('صفين في القاعدة', db.prepare('SELECT COUNT(*) c FROM ereceipts').get().c === 2, null);

  // ٣) التحقق من القاعدة
  const v = await call(['ereceipts', 'verify'], 'GET', null, null, 'number=RC-202612-000001');
  ok('التحقق بيرجع مطابق للصف السليم', v.status === 200 && v.body.verify.ok === true, v.body && v.body.verify);

  // ٤) تعديل الصف في القاعدة → التحقق بيرفض
  db.prepare("UPDATE ereceipts SET amount=9999 WHERE number='RC-202612-000001'").run();
  const tampered = await call(['ereceipts', 'verify'], 'GET', null, null, 'number=RC-202612-000001');
  ok('تعديل المبلغ في القاعدة = بصمة مش مطابقة', tampered.body.verify.ok === false && tampered.body.verify.code === 'TAMPERED', tampered.body.verify);
  db.prepare("UPDATE ereceipts SET amount=1500 WHERE number='RC-202612-000001'").run();
  const back = await call(['ereceipts', 'verify'], 'GET', null, null, 'number=RC-202612-000001');
  ok('رجّعنا المبلغ → التحقق مطابق تاني', back.body.verify.ok === true, back.body.verify);

  // ٥) الإلغاء بحالة مش حذف
  const voided = await call(['ereceipts', 'void'], 'POST', { number: 'RC-202612-000002', reason: 'خطأ في المبلغ' });
  ok('الإلغاء رجع 200 وحالة VOID', voided.status === 200 && voided.body.state === 'VOID', voided.body);
  const rowV = db.prepare("SELECT * FROM ereceipts WHERE number='RC-202612-000002'").get();
  ok('الصف لسه موجود ومعلّم ملغي (مفيش حذف)', !!rowV && rowV.state === 'VOID', rowV);

  // ٦) الطرف
  const ghost = await expectError(['ereceipts', 'issue'], 'POST', { party: 'GHOST', amount: 100 });
  ok('طرف مش مسجّل = 400', ghost.threw && ghost.status === 400, ghost);
  const sess = await call(['ereceipts', 'issue'], 'POST', { party: 'CL-2', amount: 300, paid_at: '2026-12-30T12:00:00Z' }, { username: 'c1', role: 'accountant', party: 'CL-1' });
  ok('طرف الجلسة بيقدّم على البودي', sess.status === 200 && sess.body.party === 'CL-1', sess.body);
  ok('مفيش إيصال اتسجل على CL-2 من النداء ده', db.prepare("SELECT COUNT(*) c FROM ereceipts WHERE party='CL-2' AND amount=300").get().c === 0, null);

  // ٧) القايمة من القاعدة
  const list = await call(['ereceipts', 'list'], 'GET', null, null, 'party=CL-1');
  ok('قايمة إيصالات الطرف من القاعدة', list.status === 200 && list.body.count >= 1 && list.body.rows.every((r) => r.party === 'CL-1'), list.body.count);

  if (fails.length) { console.error('✗ ' + fails.length + ' فشل\n' + fails.map((f) => '  ✗ ' + f).join('\n')); }
  console.log('UJ-NEW-15 (قاعدة حقيقية) — ' + pass + ' ناجح، ' + fails.length + ' فاشل');
  try { if (madeStub) fs.unlinkSync(dbPath); } catch (e) { /* noop */ }
  process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.error('CRASH ' + (e && e.stack || e)); process.exit(1); });
