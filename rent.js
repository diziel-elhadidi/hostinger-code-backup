'use strict';
// فواتير الإيجار الدورية: الإيجار الطويل (يومي أو شهري بفوترة "كل شهر") بيتفوتر فترة فترة للعميل والمورد.
//   كل فترة سجل في rent_bills مربوط بالنقلة. التشغيل أو المحاسب يسجّلها، ومدير الحسابات أو مدير النظام يعتمدها.
//   بعد الاعتماد: تدخل كشف حساب العميل بتاريخها واستحقاقها، ويصبح مستحق المورد عن الفترة قابلًا للصرف، ويثبت السعر على الفاتورة.
//   حساب النقلة نفسه = مجموع الفواتير المعتمدة + الإضافات على النقلة (compute.js). لا حذف: إلغاء بسبب.
//   GET  /api/rent/<operation>                 فواتير النقلة + الفترة التالية المقترحة
//   POST /api/rent_bills                       { operation, from_date, to_date, qty, date?, notes? }   (المسار العام)
//   POST /api/rent_bills/<code>/approve | reject { note } | void { reason }
const M = require('./meta'); const D = require('./db'); const K = require('./compute'); const AP = require('./approve'); const SC = require('./scope');
const who = (u) => u.name || u.username; const none = (v) => v == null || v === '';
const RECORD = M.entities.rent_bills.create;

// النقلة تقبل فاتورة إيجار؟
function tripOpen(o, bad) {
  if (!o) throw bad('كود النقلة غير موجود');
  if (!o._periodic) throw bad(`النقلة ${o.code} ليست إيجارًا بفاتورة كل شهر. فواتير الإيجار للإيجار اليومي أو الشهري الذي فوترته (فاتورة كل شهر).`);
  if (!AP.isApproved(o)) throw bad(`النقلة ${o.code} لا تزال في انتظار موافقة الإدارة`);
  if (o.status === 'ملغاة') throw bad(`النقلة ${o.code} ملغاة`);
  if (o.status === 'مقفلة مالياً') throw bad(`النقلة ${o.code} مقفلة مالياً. الحسابات تفتحها أولاً لو هناك تصحيح.`);
}
// قواعد الإنشاء والتعديل (تُستدعى من prepare في server.js)
function rules(e, out, full, existing, u, bad, forbid, comp) {
  if (e !== 'rent_bills') return;
  // تاريخ الضريبة: مع تسجيل الفاتورة هو تاريخ الفاتورة، ومع التأكيد اللاحق هو تاريخ التأكيد
  const vatStamp = () => { if (!('vat' in out) || (out.vat || '') === ((existing && existing.vat) || '')) return; if (out.vat === 'نعم') { out.vat_by = who(u); out.vat_at = existing ? K.todayISO() : full.date; } else { out.vat_by = out.vat === 'لا' ? who(u) : null; out.vat_at = null; } };
  if (existing) { if (existing.void === 'نعم') throw bad('الفاتورة ملغاة ولا تُعدَّل');   // بعد الحفظ: رقم المستند والملاحظات، وتأكيد الضريبة من الحسابات (باقي الخانات ثابتة)
    if ('vat' in out && out.vat === 'نعم' && existing.vat !== 'نعم') { const cur = (comp.R.rent_bills || []).find(b => b.code === existing.code); if (!cur || !cur._on) throw bad('الضريبة بتتأكد بعد اعتماد الفاتورة'); const o = comp.maps.ops.get(existing.operation); if (o && o.status === 'مقفلة مالياً') throw bad(`النقلة ${o.code} مقفلة مالياً. الحسابات تفتحها أولاً لو هناك تصحيح.`); }
    vatStamp(); return; }
  vatStamp();
  const o = comp.maps.ops.get(full.operation); tripOpen(o, bad);
  if (full.to_date < full.from_date) throw bad('نهاية الفترة قبل بدايتها');
  if (o.start_date && full.from_date < o.start_date) throw bad(`الفترة بتبدأ قبل بدء تشغيل النقلة (${o.start_date})`);
  if (K.FIN_OP.has(o.status) && o.delivery_date && full.to_date > o.delivery_date) throw bad(`الفترة بتعدّي تاريخ انتهاء الإيجار (${o.delivery_date})`);
  const clash = o._rent_all.find(b => !b._void && !b._no && b.from_date <= full.to_date && b.to_date >= full.from_date);
  if (clash) throw bad(`الفترة متداخلة مع الفاتورة ${clash.code} (${clash.from_date} ← ${clash.to_date})`);
  const q = +full.qty; if (!(q > 0)) throw bad('الكمية لازم تكون أكبر من صفر'); out.qty = full.qty = Math.round(q * 1000) / 1000;
  const days = Math.round((Date.parse(full.to_date) - Date.parse(full.from_date)) / 86400000) + 1;
  if (o.calc === 'إيجار يومي' && full.qty > days) throw bad(`الفترة ${days} يوم، والكمية (${full.qty}) أكبر منها`);
  if (o.calc === 'إيجار شهري' && full.qty > Math.ceil(days / 28)) throw bad(`الفترة ${days} يوم، والكمية (${full.qty} شهر) أكبر منها`);
  const boss = SC.moneyBoss(u); out.reported_by = who(u);
  if (boss) Object.assign(out, snapshot(o, bad), { review: null, review_by: who(u), review_at: K.todayISO() });   // مدير الحسابات أو مدير النظام: تتعتمد وهي بتتسجل
  else out.review = M.RB_WAIT;
}
// السعر بيتثبّت على الفاتورة وقت الاعتماد: تغيير سعر الإيجار بعدين يمشي على الفواتير الجديدة فقط
function snapshot(o, bad) {
  if (none(o.c_rate)) throw bad(`سجّل سعر العميل (النولون) على النقلة ${o.code} قبل اعتماد الفاتورة`);
  if (none(o.s_rate)) throw bad(`سجّل سعر المورد (النولون) على النقلة ${o.code} قبل اعتماد الفاتورة`);
  return { c_rate: +o.c_rate, s_rate: +o.s_rate };
}
const view = (b, u, visibleRow) => visibleRow('rent_bills', b, u);

async function route(ctx) {
  const { req, res, p, method, u, send, readBody, bad, forbid, nf, visibleRow } = ctx; const NT = require('./notify');
  if (p[0] === 'rent' && p[1] && method === 'GET') {
    if (!M.entities.rent_bills.read.includes(u.role) && !require('./perms').can(u, 'rent_bills', 'view')) throw forbid(); const c = K.computeAll(); const o = c.maps.ops.get(p[1]); if (!o || !SC.see('operations', o, u, c)) throw nf('العملية غير موجودة');
    const open = o._periodic && AP.isApproved(o) && !['ملغاة', 'مقفلة مالياً'].includes(o.status);
    return send(res, 200, { operation: o.code, periodic: !!o._periodic, calc: o.calc || '', unit: K.calcUnit(o), plan: o.qty_plan ?? null, billed: o.rent_billed ?? 0, status: o.rent_status || '', until: o.rent_until || null,
      bills: o._rent_all.filter(b => SC.see('rent_bills', b, u, c)).map(b => view(b, u, visibleRow)), next: open && o._rent_next ? o._rent_next : null, can: { record: open && RECORD.includes(u.role), approve: SC.moneyBoss(u) } }), true;
  }
  if (p[0] === 'rent_bills' && p[1] && ['approve', 'reject', 'void'].includes(p[2]) && method === 'POST') {
    try { require('./finpermit').check(u, 'payments'); } catch (e) { throw forbid(String((e && e.message) || 'FIN_DENIED')); }   // 2026-12-08 (بند ١ مالي)
    if (!SC.moneyBoss(u)) throw forbid('اعتماد فواتير الإيجار وإلغاؤها لمدير الحسابات ومدير النظام فقط');
    const c = K.computeAll(); const x = (c.R.rent_bills || []).find(r => r.code === p[1]); if (!x) throw nf(); const o = c.maps.ops.get(x.operation); const b = await readBody(req); const note = String(b.reason || b.note || '').trim().slice(0, 300);
    const tell = (title, body) => { const row = D.db.prepare('SELECT id FROM users WHERE username=? AND active=1').get(x.created_by || ''); if (row && row.id !== u.id) NT.safe(() => NT.notify([row.id], { title, body, url: '/staff/#/rent_bills/' + x.code, tag: x.code })); };
    const period = `${x.from_date} ← ${x.to_date}`;
    if (p[2] === 'void') {
      if (x._void) throw bad('الفاتورة ملغاة بالفعل'); if (x._wait) throw bad('الفاتورة لا تزال بانتظار الاعتماد: ارفضها بدل الإلغاء'); if (x._no) throw bad('الفاتورة مرفوضة ولا تدخل الحساب'); if (!note) throw bad('اكتب سبب الإلغاء');
      if (o && o.status === 'مقفلة مالياً') throw bad(`النقلة ${o.code} مقفلة مالياً. الحسابات تفتحها أولاً لو هناك تصحيح.`);
      D.tx(() => { D.update('rent_bills', x.code, { void: 'نعم', void_reason: note, void_by: who(u), void_at: K.todayISO() }, u.username); D.audit(u.username, 'rent_void', 'rent_bills', x.code, { reason: note, operation: x.operation, from: x.from_date, to: x.to_date, qty: x.qty }); });
      return send(res, 200, { ok: true }), true;
    }
    if (!x._wait) throw bad('الفاتورة ليست بانتظار الاعتماد');
    if (String(x.created_by || '') === u.username) throw forbid('فاتورة الإيجار التي سجّلتها بنفسك يجب أن يعتمدها شخص آخر (فصل الصلاحيات).');
    if (p[2] === 'reject') { if (!note) throw bad('اكتب سبب الرفض');
      D.tx(() => { D.update('rent_bills', x.code, { review: M.RB_NO, review_by: who(u), review_at: K.todayISO(), review_note: note }, u.username); D.audit(u.username, 'rent_reject', 'rent_bills', x.code, { operation: x.operation, reason: note }); });
      tell('الحسابات رفضت فاتورة الإيجار', `${x.code} على النقلة ${x.operation} (${period}): ${note}`); return send(res, 200, { ok: true }), true; }
    tripOpen(o, bad); const snap = snapshot(o, bad); if (b.vat === true || b.vat === 'نعم') Object.assign(snap, { vat: 'نعم', vat_by: who(u), vat_at: x.date });   // الاعتماد مع تأكيد الضريبة في خطوة واحدة (اختياري)
    D.tx(() => { D.update('rent_bills', x.code, Object.assign({ review: M.RB_OK, review_by: who(u), review_at: K.todayISO(), review_note: null }, snap), u.username); D.audit(u.username, 'rent_approve', 'rent_bills', x.code, { operation: x.operation, from: x.from_date, to: x.to_date, qty: x.qty }); });
    tell('الحسابات اعتمدت فاتورة الإيجار', `${x.code} على النقلة ${x.operation} (${period}): دخلت حساب العميل والمورد.`); announce(o, x);
    return send(res, 200, { ok: true }), true;
  }
  return false;
}
// إشعار العميل والمورد بفاتورة الفترة (من غير مبالغ: كل طرف يشوف مبلغه في تطبيقه)
function announce(o, x) { const NT = require('./notify'); const body = `فاتورة إيجار عن الفترة ${x.from_date} ← ${x.to_date} على الرحلة ${o.code} (${x.qty} ${K.calcUnit(o)}).`;
  NT.safe(() => NT.notify(NT.party(o.client), { type: 'billing', title: 'فاتورة إيجار جديدة', body, url: '/client/#/shipment/' + o.code, tag: 'rent-' + x.code + '-due' + '-inv' })); NT.safe(() => NT.notify(NT.party(o.supplier), { title: 'مستحق إيجار جديد', body, url: '/supplier/#/shipment/' + o.code, tag: 'rent-' + x.code , type: 'billing' })); NT.safe(() => NT.notify(NT.party(o.supplier), { title: 'مستحق إيجار جديد', body, url: '/supplier/#/shipment/' + o.code, tag: 'rent-' + x.code , type: 'trip'})); }
// فواتير النقلة لتطبيق العميل أو المورد: الفترات المعتمدة، والمبلغ لمن يرى الحسابات
function partyView(o, side, money) { if (!o || !o._periodic) return null; return { unit: K.calcUnit(o), billed: o.rent_billed || 0, until: o.rent_until || null, bills: o._bills.map(b => ({ code: b.code, date: b.date, from: b.from_date, to: b.to_date, qty: b.qty, amount: money ? (side === 'client' ? b.c_inv : b.s_total) : null })) }; }
module.exports = { rules, route, announce, partyView, RECORD };
