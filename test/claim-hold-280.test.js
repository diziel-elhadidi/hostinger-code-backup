'use strict';
// ============================================================================
// test/claim-hold-280.test.js — أمر-٢٨٠(أ) · قرار محمد:
//   «أي شكوى مفتوحة على نقلة توقف صرف مستحق الناقل عليها.»
//
// القاعدة المحكومة هنا:
//   - المستحق نفسه (sinv) ما بيتغيّرش: بيتفضل محسوب وظاهر.
//   - اللي بيتغيّر: held + hold_reason، ومسار الصرف بيرفض، والقابل للصرف بيقل.
//   - الإفراج: قفل الشكوى، أو استثناء بصلاحية شخصية (أمر-٢٧٧) + سبب مكتوب مسجّل.
//   - حالات «مفتوحة» من claimfile.STATUS — مفيش نص حالة مكتوب بالإيد هنا.
//
//   node test/claim-hold-280.test.js
// ============================================================================
const H = require('./_evharness').boot('claimhold280');
const { ins, ok, db } = H;

let CH = {}; try { CH = require('../claimhold'); } catch (e) { CH = {}; }
const CF = require('../claimfile');
const K = require('../compute');
const CAPS = require('../caps');

// جدول incidents مش في schema.sql (جدول قديم على برود) — بنعمله بأعمدة tasksync الحقيقية
db.exec("CREATE TABLE IF NOT EXISTS incidents (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, date TEXT, type TEXT, severity TEXT, status TEXT, title TEXT, operation TEXT, party TEXT, details TEXT, claim REAL, reported_by TEXT, closed_by TEXT, closed_at TEXT, resolution TEXT)");

// ---- تجهيزة: ناقل + عربيتين + نقلتين مسلّمتين ومعتمدتين للصرف ----
ins('parties', { code: 'SUP-1', name: 'ناقل', type: 'مورد', status: 'نشط', approval: 'معتمد' });
ins('trucks', { code: 'T-1', head_plate: 'SV-1000', type: 'تريلا', status: 'متاحة', supplier: 'SUP-1', approval: 'معتمد' });
ins('offers', { code: 'ORD-1', client: 'SUP-1', from_place: 'القاهرة', to_place: 'أسيوط', date: '2026-12-08', tons: 20, status: 'تم الاتفاق', approval: 'معتمد' });
const OP = (code, start) => ins('operations', { code, offer: 'ORD-1', supplier: 'SUP-1', truck: 'T-1', status: 'تم التسليم', delivery_date: start, start_date: start, s_rate: 900, qty: 20, s_qty: 20, qty_plan: 20, s_cur: 'EGP', settled: 'نعم', approval: 'معتمد', settled_by: 'accs', settled_at: start });
OP('OP-1', '2026-12-08'); OP('OP-2', '2026-12-09');
// إثبات تسليم مرفوع للنقلتين — من غيره بوابة «سداد المورد قبل POD» بتمنع قبل بوابة الشكوى
for (const c of ['OP-1', 'OP-2']) ins('attachments', { entity: 'operations', ref_code: c, kind: K.POD_KIND, name: 'pod-' + c + '.pdf', mime: 'application/pdf', size: 1024, stored: 'test/pod.pdf', created_at: '2026-12-11', created_by: 'ops' });

const accs = H.user('accs', 'accountant');
const ck = H.sess(accs);
const U = { username: 'accs', role: 'accountant', name: 'accs' };

// الأساس قبل أي شكوى: المستحق ظاهر والرصيد محسوب
const s0 = K.statement('SUP-1');
const o0 = K.computeAll().maps.ops.get('OP-1') || {};

// ===== ١) مفيش شكوى ⇒ الصرف بيدفع =====
{
  const g = (typeof CH.guardPay === 'function') ? CH.guardPay({ op: 'OP-1', amount: 5000, u: U, input: {} }) : { ok: 'MISSING' };
  ok(g.ok === true, '١) مفيش شكوى ⇒ الصرف بيدفع', JSON.stringify(g).slice(0, 200));
}

// شكوى مفتوحة على OP-1
ins('incidents', { code: 'INC-1', date: '2026-12-12', operation: 'OP-1', party: 'SUP-1', status: 'مفتوح', title: 'بضاعة ناقصة' });
const CLM = 'CLM-1';
ins('claims', { code: CLM, incident: 'INC-1', date: '2026-12-12', party: 'SUP-1', status: CF.STATUS.OPEN });

// ===== ٢) شكوى مفتوحة ⇒ الصرف متوقف =====
{
  const g = (typeof CH.guardPay === 'function') ? CH.guardPay({ op: 'OP-1', amount: 5000, u: U, input: {} }) : { ok: 'MISSING' };
  ok(g.ok === false && String(g.message || '').includes(CLM), '٢) شكوى مفتوحة ⇒ الصرف متوقف والرسالة بتسمّي الشكوى', JSON.stringify(g).slice(0, 300));
}

// ===== ٩) شكوى «متقدمة» (حالة متقدّمة في claimfile.STATUS) ⇒ متوقف برضه =====
{
  db.prepare('UPDATE claims SET status=? WHERE code=?').run(CF.STATUS.FILED, CLM);
  const g = (typeof CH.guardPay === 'function') ? CH.guardPay({ op: 'OP-1', amount: 5000, u: U, input: {} }) : { ok: 'MISSING' };
  ok(g.ok === false, '٩) claimhold-status-advanced · الشكوى «' + CF.STATUS.FILED + '» بتحجز الصرف', JSON.stringify(g).slice(0, 200));
  db.prepare('UPDATE claims SET status=? WHERE code=?').run(CF.STATUS.OPEN, CLM);
}

// ===== ٣) شكوى مقفولة ⇒ الصرف بيدفع =====
{
  db.prepare('UPDATE claims SET status=? WHERE code=?').run(CF.STATUS.ACCEPTED, CLM);
  const g = (typeof CH.guardPay === 'function') ? CH.guardPay({ op: 'OP-1', amount: 5000, u: U, input: {} }) : { ok: 'MISSING' };
  ok(g.ok === true, '٣) شكوى مقفولة (' + CF.STATUS.ACCEPTED + ') ⇒ الصرف بيدفع', JSON.stringify(g).slice(0, 200));
  db.prepare('UPDATE claims SET status=? WHERE code=?').run(CF.STATUS.OPEN, CLM);
}

// ===== ٥) استثناء بلا سبب ⇒ مرفوض =====
{
  if (typeof CAPS.grant === 'function') CAPS.grant({ subject: 'accs', cap: CH.OVERRIDE_CAP || 'money:gate_override', by: 'owner', note: 'تيست' });
  const g = (typeof CH.guardPay === 'function') ? CH.guardPay({ op: 'OP-1', amount: 5000, u: U, input: {} }) : { ok: 'MISSING' };
  ok(g.ok === false, '٥) استثناء بلا سبب ⇒ مرفوض', JSON.stringify(g).slice(0, 200));
}

// ===== ٤) استثناء بسبب مسجّل ⇒ بيدفع وبيتسجّل في audit =====
{
  const g = (typeof CH.guardPay === 'function') ? CH.guardPay({ op: 'OP-1', amount: 5000, u: U, input: { claim_hold_override: 'الشكوى تحت التسوية مع الناقل' } }) : { ok: 'MISSING' };
  ok(g.ok === true && typeof g.log === 'function', '٤أ) استثناء بصلاحية + سبب ⇒ بيدفع', JSON.stringify(g).slice(0, 200));
  if (typeof g.log === 'function') g.log('LG-TEST-1');
  let n = 0, det = '';
  try { const r = db.prepare("SELECT * FROM audit WHERE action='claim_hold_override'").all(); n = r.length; det = JSON.stringify(r[r.length - 1] || {}); } catch (e) { n = 0; }
  ok(n > 0 && /CLM-1/.test(det) && /OP-1/.test(det), '٤ب) الاستثناء مسجّل: مين · النقلة · الشكوى · المبلغ · السبب', det.slice(0, 300));
}

// ===== ٦) شكوى على نقلة تانية ⇒ الصرف بيدفع =====
{
  const g = (typeof CH.guardPay === 'function') ? CH.guardPay({ op: 'OP-2', amount: 5000, u: U, input: {} }) : { ok: 'MISSING' };
  ok(g.ok === true, '٦) شكوى على نقلة تانية ⇒ الصرف بيدفع', JSON.stringify(g).slice(0, 200));
}

// ===== ٨) المجاميع: المستحق ما بيقلّش، القابل للصرف بيقل =====
{
  const o1 = K.computeAll().maps.ops.get('OP-1') || {};
  ok(o1.held === true && String(o1.hold_reason || '') === CLM, '٨أ) claimhold-totals · النقلة معلَّمة held + hold_reason = كود الشكوى', JSON.stringify({ held: o1.held, why: o1.hold_reason }).slice(0, 200));
  ok(Number(o1.sinv) === Number(o0.sinv) && Number(o1.sinv) === 18000, '٨ب) المستحق (sinv) ما اتغيّرش — ١٨٠٠٠ زي الأول', JSON.stringify({ before: o0.sinv, after: o1.sinv }).slice(0, 200));
  ok(Number(o1.s_payable) === Number(o0.s_payable), '٨ج) المعتمد للصرف (s_payable) ما اتغيّرش', JSON.stringify({ before: o0.s_payable, after: o1.s_payable }).slice(0, 200));
  ok(Number(o1.s_hold) === 18000 && Number(o1.s_avail) === 0, '٨د) الموقوف = ١٨٠٠٠ والقابل للصرف = ٠', JSON.stringify({ hold: o1.s_hold, avail: o1.s_avail }).slice(0, 200));
}

// ===== ٧) الكشف: السطر ظاهر بقيمته، وعليه «مستحق موقوف — شكوى #…» =====
{
  const s1 = K.statement('SUP-1');
  const l0 = (s0.lines || []).find((l) => l.operation === 'OP-1') || {};
  const l1 = (s1.lines || []).find((l) => l.operation === 'OP-1') || {};
  ok(Number(l1.invoice) === Number(l0.invoice) && Number(l1.invoice) === 18000, '٧أ) claimhold-statement · سطر النقلة في الكشف بنفس القيمة (١٨٠٠٠)', JSON.stringify({ before: l0.invoice, after: l1.invoice }).slice(0, 200));
  ok(String(l1.claim_hold || '') === CLM && /مستحق موقوف/.test(String(l1.notes || '')), '٧ب) السطر بيعرض «مستحق موقوف — شكوى #…»', JSON.stringify({ claim: l1.claim_hold, notes: l1.notes }).slice(0, 300));
  ok(Number(s1.party.balance) === Number(s0.party.balance), '٧ج) «اللي علينا» ما نقصش', JSON.stringify({ before: s0.party.balance, after: s1.party.balance }).slice(0, 200));
  ok(Number(s1.held_total) === 18000 && Number(s1.payable_now) === Number(s0.party.balance) - 18000, '٧د) «القابل للصرف» قل بمقدار الموقوف', JSON.stringify({ held_total: s1.held_total, payable_now: s1.payable_now, balance: s1.party.balance }).slice(0, 200));
}

// ===== ١٠) مسار الصرف الحقيقي: قيد «سداد لمورد» على النقلة بيترفض من السيرفر =====
(async () => {
  const body = { type: 'سداد لمورد', party: 'SUP-1', operation: 'OP-1', net: 5000, method: 'تحويل بنكي', date: '2026-12-20' };
  const r = await H.call('POST', '/api/ledger', { cookie: ck, body });
  ok(r.status === 400 && /موقوف/.test(String((r.json || {}).error || '')), '١٠أ) السيرفر بيرفض قيد السداد على نقلة عليها شكوى مفتوحة', r.status + ' ' + String(r.body || '').slice(0, 250));

  // نقفل الشكوى ⇒ نفس القيد يعدي
  db.prepare('UPDATE claims SET status=? WHERE code=?').run(CF.STATUS.REJECTED, CLM);
  const r2 = await H.call('POST', '/api/ledger', { cookie: ck, body });
  ok(r2.status === 200, '١٠ب) بعد قفل الشكوى نفس القيد يعدي', r2.status + ' ' + String(r2.body || '').slice(0, 250));

  // ربط السيرفر بالموديول (الحكم الحقيقي فوق — ده تأكيد إن النداء مش مكرر)
  const src = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'server.js'), 'utf8');
  ok(/require\('\.\/claimhold'\)\.guardPay\(/.test(src), '١١) السيرفر بينادي claimhold.guardPay على مسار القيد');

  H.done();
})();
