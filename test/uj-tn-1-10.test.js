'use strict';
/* UJ-TN-1 .. UJ-TN-10 — رحلة «المناقصات والعقود الكبيرة»، بند لكل فحص مسمّى.
   node test/uj-tn-1-10.test.js
   الفكرة: كل فحص بيسمّي كود البند وبيختبر «اللي بيظهر على الشاشة» في الشيت مش بس وجود الدالة.
   لو بند فاشل هنا، يبقى البند ناقص فعلاً مش مجرد ناقص تغطية. */
const fs = require('node:fs'); const path = require('node:path');
process.env.DATA_DIR = process.env.DATA_DIR || ('/dev/shm/uj-tn-' + process.pid);
try { fs.rmSync(process.env.DATA_DIR, { recursive: true, force: true }); } catch (e) {}
fs.mkdirSync(process.env.DATA_DIR, { recursive: true });
const egPath = require.resolve('../envguard');
require.cache[egPath] = { id: egPath, filename: egPath, loaded: true, exports: { assertBoot: () => ({ ok: true }), copyCheck: () => true, check: () => ({ ok: true }) }, children: [], paths: [] };
const D = require('../db');
const M = require('../meta');
const T = require('../tenders');

let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('ok   - ' + m); } else { fail++; console.log('FAIL - ' + m + (x ? ' → ' + x : '')); } };

function ctx(u, method, p, body) {
  const o = { req: {}, res: {}, url: new URL('http://x/api/' + p.join('/')), p, method, u, out: null };
  o.send = (res, code, data) => { o.out = { code, data }; return true; };
  o.readBody = async () => body || {};
  o.bad = (m) => { const e = new Error(m); e.status = 400; return e; };
  o.forbid = (m) => { const e = new Error(m || 'forbidden'); e.status = 403; return e; };
  o.nf = (m) => { const e = new Error(m || 'not found'); e.status = 404; return e; };
  return o;
}
const ADMIN = { id: 1, username: 'admin', name: 'مدير', role: 'admin' };

(async () => {
  // ---------- UJ-TN-1: تسجيل المناقصة كفرصة — العميل المحتمل ومرحلته ----------
  const lead = D.insert('leads', { name: 'فرصة كليوباترا', phone: '01000000099', stage: 'جديد' }, 'admin');
  const f1 = (M.entities.tenders.fields || []).map((f) => f.k);
  const hasLeadLink = f1.includes('lead') || f1.includes('lead_code') || f1.includes('lead_id') || f1.includes('opportunity');
  ok(hasLeadLink, 'UJ-TN-1: المناقصة بتتربط بعميل محتمل ومرحلته (حقل lead/opportunity في الكيان)', f1.filter((k) => /lead|oppor/i.test(k)).join(','));
  let tn1 = null;
  try { tn1 = D.insert('tenders', { title: 'مناقصة من فرصة', issuer: 'كليوباترا', deadline: '2027-01-15', status: 'جديدة', lead: lead }, 'admin'); } catch (e) { tn1 = null; }
  ok(!!tn1 && String(D.getRow('tenders', tn1).lead || '') === String(lead), 'UJ-TN-1: العميل المحتمل محفوظ على المناقصة نفسها');
  const card1 = tn1 ? T.card(tn1, (m) => { const e = new Error(m); e.status = 404; return e; }) : {};
  ok(!!(card1.lead_row && card1.lead_row.stage), 'UJ-TN-1: مرحلة العميل المحتمل ظاهرة على كارت المناقصة', JSON.stringify(card1.lead_row));

  // ---------- UJ-TN-2: موعد التقديم والتنبيه ----------
  const K = require('../compute');
  const d2 = new Date(K.todayISO() + 'T00:00:00Z'); d2.setUTCDate(d2.getUTCDate() + 3);
  const tn2 = D.insert('tenders', { title: 'موعد قريب', issuer: 'جهة', deadline: d2.toISOString().slice(0, 10), status: 'جديدة' }, 'admin');
  const due = (T.dueList ? T.dueList(30) : []).map((x) => x.code);
  ok(due.includes(tn2), 'UJ-TN-2: المناقصة داخلة قايمة المواعيد القريبة', due.join(','));
  const first = T.remindOnce ? T.remindOnce() : 0;
  const second = T.remindOnce ? T.remindOnce() : 0;
  ok(first >= 1 && second === 0, 'UJ-TN-2: التنبيه بيتبعت مرة واحدة ومابيتكررش', first + '/' + second);

  // ---------- UJ-TN-3: مستنداتها ----------
  ok((M.ATTACH_ENTITIES || []).includes('tenders'), 'UJ-TN-3: المناقصة بتقبل مرفقات');
  const LISTS = M.FIXED || M.DEFAULT_LISTS || M.LISTS || {};
  const docKinds = LISTS.tender_doc_kinds || M.tender_doc_kinds || [];
  ok(Array.isArray(docKinds) && docKinds.length >= 5, 'UJ-TN-3: أنواع مستندات المناقصة معرّفة', docKinds.length);

  // ---------- UJ-TN-4: تسعيرها ومراجعتها ----------
  const tn4 = D.insert('tenders', { title: 'تسعير ومراجعة', issuer: 'جهة', deadline: '2027-02-01', status: 'جديدة' }, 'admin');
  let c = ctx(ADMIN, 'POST', ['tenders', tn4, 'items'], { from_place: 'العاشر', to_place: 'الإسكندرية', tons: 30, trips: 3, unit_price: 1000, cost_price: 800 }); await T.route(c);
  ok(c.out && c.out.data.totals.price_total === 3000, 'UJ-TN-4: إجمالي البند = سعر الوحدة × النقلات', JSON.stringify(c.out && c.out.data.totals));
  c = ctx(ADMIN, 'POST', ['tenders', tn4, 'review'], { action: 'request' }); await T.route(c);
  ok(D.getRow('tenders', tn4).status === 'قيد المراجعة', 'UJ-TN-4: طلب المراجعة بيغيّر الحالة');
  c = ctx(ADMIN, 'POST', ['tenders', tn4, 'review'], { action: 'approve', note: 'مقبول' }); await T.route(c);
  ok(D.getRow('tenders', tn4).status === 'جاهزة للتقديم', 'UJ-TN-4: اعتماد التسعير = جاهزة للتقديم');

  // ---------- UJ-TN-5: تقديمها ومن قدّمها ----------
  c = ctx(ADMIN, 'POST', ['tenders', tn4, 'submit'], { by: 'محمد', at: K.todayISO(), ref: 'RC-9', method: 'يدوي (مظروف)' }); await T.route(c);
  const r5 = D.getRow('tenders', tn4);
  ok(r5.status === 'تم التقديم', 'UJ-TN-5: التقديم بيتسجل على المناقصة');
  ok(String(r5.submitted_by || '') === 'محمد', 'UJ-TN-5: اسم اللي قدّم متسجل', r5.submitted_by);
  ok(String(r5.submission_method || '') === 'يدوي (مظروف)', 'UJ-TN-5: طريقة التقديم متسجلة', r5.submission_method);

  // ---------- UJ-TN-6: متابعة النتيجة ----------
  const ev6 = D.db.prepare('SELECT kind FROM tender_events WHERE tender=?').all(tn4).map((e) => e.kind);
  ok(ev6.includes('submit') || ev6.includes('submitted'), 'UJ-TN-6: سجل أحداث المناقصة بيسجّل التقديم', ev6.join(','));

  // ---------- UJ-TN-7: التسعير الفائز ----------
  const client7 = D.insert('parties', { name: 'كليوباترا جروب', type: 'عميل مباشر', phone: '01000000077' }, 'admin');
  const tn7 = D.insert('tenders', { title: 'فايزة', issuer: 'كليوباترا جروب', issuer_party: client7, deadline: '2027-02-10', status: 'جديدة' }, 'admin');
  c = ctx(ADMIN, 'POST', ['tenders', tn7, 'items'], { from_place: 'العاشر', to_place: 'السويس', tons: 20, trips: 2, unit_price: 5000, cost_price: 4000 }); await T.route(c);
  c = ctx(ADMIN, 'POST', ['tenders', tn7, 'review'], { action: 'request' }); await T.route(c);
  c = ctx(ADMIN, 'POST', ['tenders', tn7, 'review'], { action: 'approve' }); await T.route(c);
  c = ctx(ADMIN, 'POST', ['tenders', tn7, 'submit'], { by: 'سيلز', at: K.todayISO(), ref: 'RC-10' }); await T.route(c);
  const ids7 = T.items(tn7).map((x) => ({ id: x.id, price: x.unit_price }));
  c = ctx(ADMIN, 'POST', ['tenders', tn7, 'result'], { result: 'win', award_value: 10000, items: ids7 }); await T.route(c);
  const r7 = D.getRow('tenders', tn7);
  ok(r7.status === 'فايزة', 'UJ-TN-7: الفوز متسجل على المناقصة');
  ok(Number(r7.award_value) === 10000, 'UJ-TN-7: قيمة الترسية (التسعير الفائز) محفوظة', r7.award_value);

  // ---------- UJ-TN-8: تحويلها لعقود ونقلات ----------
  c = ctx(ADMIN, 'POST', ['tenders', tn7, 'convert'], {}); await T.route(c);
  const conv = (c.out && c.out.data) || {};
  ok(/^OC-\d{4}-\d{4}$/.test(String(conv.contract || '')), 'UJ-TN-8: عقد مفتوح اتولد من المناقصة', conv.contract);
  ok(Array.isArray(conv.offers) && conv.offers.length === 1, 'UJ-TN-8: طلب نقل لكل بند فايز', conv.offers && conv.offers.length);

  // ---------- UJ-TN-9: خسارة المناقصة وسببها ----------
  const tn9 = D.insert('tenders', { title: 'خاسرة', issuer: 'جهة', deadline: '2027-03-01', status: 'جديدة' }, 'admin');
  let refused = null;
  try { await T.route(ctx(ADMIN, 'POST', ['tenders', tn9, 'result'], { result: 'lose' })); } catch (e) { refused = e; }
  ok(!!refused, 'UJ-TN-9: خسارة من غير سبب مرفوضة');
  c = ctx(ADMIN, 'POST', ['tenders', tn9, 'result'], { result: 'lose', lose_reason: 'السعر أعلى' }); await T.route(c);
  const r9 = D.getRow('tenders', tn9);
  ok(r9.status === 'خاسرة' && String(r9.lose_reason) === 'السعر أعلى', 'UJ-TN-9: الخسارة وسببها متسجلين', r9.status + '/' + r9.lose_reason);

  // ---------- UJ-TN-10: لوحة المناقصات ----------
  c = ctx(ADMIN, 'GET', ['tenders', 'board']); await T.route(c);
  const b = (c.out && c.out.data) || {};
  ok(b.counts && b.counts.total >= 4, 'UJ-TN-10: اللوحة بتعد كل المناقصات', JSON.stringify(b.counts));
  ok(Number(b.counts.won) === 1 && Number(b.counts.lost) === 1, 'UJ-TN-10: اللوحة بتفصل الفايزة عن الخاسرة', JSON.stringify(b.counts));
  ok(Number.isFinite(Number(b.win_rate)), 'UJ-TN-10: نسبة الفوز محسوبة', b.win_rate);

  console.log('\nUJ-TN: نجح ' + pass + ' · فشل ' + fail);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('CRASH ' + (e && e.message)); process.exit(2); });
