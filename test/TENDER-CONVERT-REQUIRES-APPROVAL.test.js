'use strict';
// ============================================================================
// TENDER-CONVERT-REQUIRES-APPROVAL — التحويل لـ«تم الاتفاق» محتاج اعتماد مسجّل.
//   البند: TENDER-CONVERT-AGREES-WITHOUT-APPROVAL (المرحلة ٣ — العرض والسعر).
//   اللي بيتأكد هنا:
//     ١) عرض من غير اعتماد سعر ⇒ التحويل بيترفض، والحالة **مابتتحولش** لـ«تم الاتفاق».
//     ٢) الاعتماد والتحويل في نفس الـUPDATE: status + approval + approval_by + approval_at + approval_note.
//     ٣) صف `offers_accept` في التدقيق موجود بالكود.
//   node test/TENDER-CONVERT-REQUIRES-APPROVAL.test.js
// ============================================================================
const path = require('node:path');
const H = require('./_evharness').boot('tenderconv');
const D = H.D, ins = H.ins;
const OA = require(path.join(__dirname, '..', 'offers-accept'));
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 220) : '')); } else { pass++; console.log('✓ ' + l); } };

try { D.setSetting('price_confirm_enforce', 'false'); } catch (e) { }
const now = D.now();
ins('parties', { code: 'CL-TC', type: 'عميل مباشر', name: 'عميل مناقصة', status: 'نشط', approval: 'معتمد', tax_class: 'شركة', credit_limit: 500000, created_at: now });
ins('offers', { code: 'ORD-TC', date: '2026-12-22', client: 'CL-TC', from_place: 'القاهرة', to_place: 'أسيوط', status: 'جديد', price: 5000, tons: 20, ops_owner: 'op1', pay_terms: 'كاش', created_at: now, is_test: 0 });
// بوابة تأكيد السعر (بند ١٦٨) شغالة افتراضيًا — العميل أكّد السعر كتابةً (ده مش موضوع البند اللي بنقيسه)
try { D.db.prepare("UPDATE offers SET price_confirmed_at=?, price_confirmed_by='portal' WHERE code='ORD-TC'").run(now); } catch (e) { }

const bad = (m) => { const e = new Error(m); e.status = 400; throw e; };
const nf = (m) => { const e = new Error(m); e.status = 404; throw e; };
const forbid = (m) => { const e = new Error(m); e.status = 403; throw e; };
const mkctx = (body, user) => ({ req: {}, res: {}, p: ['offers', 'ORD-TC', 'accept'], method: 'POST', u: user, send: () => { }, readBody: async () => body, bad, forbid, nf, ip: '127.0.0.1' });
const row = () => D.db.prepare("SELECT status, approval, approval_by, approval_at, approval_note FROM offers WHERE code='ORD-TC'").get();

(async () => {
  // ---------- ١) من غير اعتماد: التحويل بيترفض والحالة مابتتغيّرش ----------
  const before = row();
  ok(before.status !== 'تم الاتفاق' && before.approval !== 'معتمد', 'قبل: العرض مش «تم الاتفاق» ومش معتمد', before);
  let e1 = null;
  try { await OA.route(mkctx({ action: 'accept' }, { username: 'op1', role: 'operations' })); } catch (e) { e1 = e; }
  const mid = row();
  ok(!!e1 && /اعتماد|approval|سعر/.test(String(e1.message)), '(١) التحويل من غير اعتماد سعر اترفض', e1 && (e1.status + ' ' + e1.message));
  ok(mid.status === before.status, '(١) الحالة ماتحولتش لـ«تم الاتفاق»', mid.status);
  ok(mid.approval !== 'معتمد', '(١) الاعتماد ماتكتبش من غير موافقة', mid.approval);
  const aud0 = D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='offers_accept' AND code='ORD-TC'").get();
  ok(!aud0 || +aud0.c === 0, '(١) مفيش صف تدقيق offers_accept قبل الاعتماد', aud0);

  // ---------- ٢) بعد اعتماد السعر: التحويل بيعدّي والاعتماد بيتكتب في نفس الصف ----------
  require(path.join(__dirname, '..', 'priceapprove')).approve('ORD-TC', { username: 'acc1', role: 'acc_mgr' }, 'اعتماد اختبار المناقصة');
  try { D.db.prepare("UPDATE offers SET ops_owner='op1', pay_terms='كاش', status='جديد' WHERE code='ORD-TC'").run(); } catch (e) { }
  let e2 = null;
  try { await OA.route(mkctx({ action: 'accept' }, { username: 'op1', role: 'operations' })); } catch (e) { e2 = e; }
  const after = row();
  ok(!e2, '(٢) التحويل بعد الاعتماد عدّى', e2 && (e2.status + ' ' + e2.message));
  ok(after.status === 'تم الاتفاق', '(٢) الحالة بقت «تم الاتفاق»', after.status);
  ok(after.approval === 'معتمد', '(٢) approval = معتمد', after.approval);
  ok(!!after.approval_by, '(٢) approval_by مكتوب', after.approval_by);
  ok(!!after.approval_at, '(٢) approval_at مكتوب', after.approval_at);
  ok(after.approval_note !== undefined, '(٢) approval_note موجود (فاضي أو بسبب مكتوب)', after.approval_note);

  // ---------- ٣) صف التدقيق ----------
  const aud = D.db.prepare("SELECT \"user\", action, code, detail FROM audit WHERE action='offers_accept' AND code='ORD-TC' ORDER BY id DESC LIMIT 1").get();
  ok(!!aud, '(٣) صف offers_accept في التدقيق موجود', aud);
  ok(!!aud && aud.user === 'op1', '(٣) التدقيق باسم اللي حوّل', aud && aud.user);

  console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
  H.done(null, { pass, fail });
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); H.done(e); });
