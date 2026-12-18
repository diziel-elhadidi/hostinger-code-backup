'use strict';
// جدول انتقالات الحالات الموحّد (خطوة 5، قرار إلزامي): كل كيان له حالاته، ومن أنهي حالة لأنهي حالة، ومين يقدر.
// أي كود يغيّر حالة يسأل هذا الجدول (assertMove)، فلا انتقال غير مكتوب هنا. الجدول يعكس القواعد الموجودة فعلًا، لا يغيّر معاملة أحد.
// roles: أدوار النظام ('admin' ... ) أو 'driver' (من تطبيقه) أو '*' (أي طرف مسموح له بالإجراء من مساره).
const ADMINS = ['admin', 'executive'];
const T = {
  operations: (() => {   // الحالات مرتبة؛ مدير النظام يتحرك بينها كلها، والحسابات تسلّم وتقفل، والسواق يتقدم مرحلة واحدة من تطبيقه
    const S = ['جاري التنفيذ', 'تم التحميل', 'في الطريق', 'تم التسليم', 'مقفلة مالياً']; const moves = {};
    for (const [i, from] of S.entries()) { moves[from] = {}; for (const [j, to] of S.entries()) { if (i === j) continue; const roles = ['admin']; if (to === 'تم التسليم' && i < 3) roles.push('accountant'); if (to === 'مقفلة مالياً') roles.push('accountant'); if (from === 'مقفلة مالياً' && to === 'تم التسليم') roles.push('accountant'); if (j === i + 1 && i < 3) roles.push('driver'); moves[from][to] = roles; } moves[from]['ملغاة'] = ADMINS; }
    moves['ملغاة'] = { 'جاري التنفيذ': ['admin'] };
    return { start: 'جاري التنفيذ', final: ['ملغاة'], moves }; })(),
  offers: {
    start: 'جديد', final: [],
    moves: ['جديد', 'قيد التسعير', 'مرسل للعميل', 'تفاوض', 'تم الاتفاق', 'مرفوض', 'ملغي'].reduce((m, a) => { m[a] = {}; for (const b of ['جديد', 'قيد التسعير', 'مرسل للعميل', 'تفاوض', 'تم الاتفاق', 'مرفوض', 'ملغي']) if (a !== b) m[a][b] = ['*']; return m; }, {}) },
  external_trips: {
    start: 'pending', final: ['rejected', 'done', 'cancelled'],
    moves: { pending: { approved: ['admin', 'executive', 'operations'], rejected: ['admin', 'executive', 'operations'], cancelled: ['*'] }, approved: { done: ['*'] } } },
  agent_owner_links: {
    start: 'pending', final: ['rejected', 'ended'],
    moves: { pending: { active: ['*'], rejected: ['*'] }, active: { ended: ['*'] } } },
  truck_agents: {
    start: 'pending', final: ['rejected', 'ended'],
    moves: { pending: { active: ['*'], rejected: ['*'], ended: ['*'] }, active: { ended: ['admin', 'executive'] } } },
  agent_changes: {
    start: 'pending_agent', final: ['approved', 'rejected', 'cancelled'],
    moves: { pending_agent: { agent_approved: ['*'], agent_rejected: ['*'], cancelled: ['*'], approved: ADMINS, rejected: ADMINS }, agent_approved: { approved: ADMINS, rejected: ADMINS, cancelled: ['*'] }, agent_rejected: { approved: ADMINS, rejected: ADMINS, cancelled: ['*'] } } },
  content_items: {
    start: 'idea', final: ['published'],
    moves: { idea: { draft: ['*'], scheduled: ['*'], published: ['*'], cancelled: ['*'] }, draft: { idea: ['*'], scheduled: ['*'], published: ['*'], cancelled: ['*'] }, scheduled: { draft: ['*'], published: ['*'], cancelled: ['*'] }, cancelled: { idea: ['*'] } } },
  rewards: { start: 'eligible', final: ['paid', 'void'], moves: { eligible: { paid: ['admin', 'executive'], void: ['admin', 'executive'] } } },
  it_tickets: { start: 'new', final: ['closed'], moves: { new: { in_progress: ['*'], waiting: ['*'], resolved: ['*'], closed: ['*'] }, in_progress: { waiting: ['*'], resolved: ['*'], closed: ['*'] }, waiting: { in_progress: ['*'], resolved: ['*'], closed: ['*'] }, resolved: { in_progress: ['*'], closed: ['*'] } } },
  agent_truck_requests: { start: 'pending', final: ['accepted', 'rejected', 'cancelled'], moves: { pending: { accepted: ['*'], rejected: ['*'], cancelled: ['*'] } } },
  op_agent: {
    start: 'pending', final: [],
    moves: { pending: { accepted: ['*'], rejected: ['*'] }, accepted: { pending: ADMINS }, rejected: { pending: ADMINS } } },
};

const has = (e) => Object.prototype.hasOwnProperty.call(T, e);
function can(entity, from, to, role) {
  if (!has(entity)) return false; const row = T[entity].moves[from]; if (!row || !row[to]) return false; const rs = row[to];
  return !role || rs.includes('*') || rs.includes(role);
}
// يرمي إن لم يكن الانتقال مكتوبًا في الجدول أو لم يكن الدور مسموحًا له. bad: دالة إنشاء الخطأ المعتادة.
function assertMove(entity, from, to, role, bad) {
  if (from === to) return;
  if (!has(entity)) throw bad('كيان غير معروف: ' + entity);
  if (!T[entity].moves[from] || !T[entity].moves[from][to]) throw bad(`انتقال غير مسموح من (${from}) إلى (${to})`);
  if (role !== undefined && !can(entity, from, to, role)) throw bad(`هذا الدور غير مسموح له بالانتقال من (${from}) إلى (${to})`);
}
const nextOf = (entity, from) => has(entity) && T[entity].moves[from] ? Object.keys(T[entity].moves[from]) : [];
// وصف الجدول كله (للقراءة والتقارير)
const describe = () => Object.fromEntries(Object.entries(T).map(([e, d]) => [e, { start: d.start, final: d.final, states: [...new Set([d.start, ...Object.keys(d.moves), ...Object.values(d.moves).flatMap(r => Object.keys(r))])], moves: Object.entries(d.moves).flatMap(([f, r]) => Object.entries(r).map(([t, roles]) => ({ from: f, to: t, roles }))) }]));

// ---------- تقرير المتوقع مقابل المستحق (قراءة بس، من غير تصحيح أي بيانات) ----------
// المتوقع = إجمالي الرحلة المسعّرة. المستحق = الذي صار مستحقًا فعلًا بعد التسليم. المدفوع والمتبقي بالجنيه فقط (عملات أخرى تُعلَّم).
function report() {
  const K = require('./compute'); const AP = require('./approve'); const c = K.computeAll(); const BASE = require('./meta').BASE_CUR; const N = (v) => +v || 0; const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;
  const sum = { client: { expected: 0, due: 0, paid: 0, remaining: 0 }, supplier: { expected: 0, due: 0, paid: 0, remaining: 0 } }; const flags = []; let counted = 0, skippedFx = 0; const fx = {};   // الرحلات بعملات تانية: كل عملة ليها ملخصها (من غير جمع عملات مع بعض)
  const fxAdd = (side, cur, e, d, p, r) => { const g = fx[cur] || (fx[cur] = { client: { expected: 0, due: 0, paid: 0, remaining: 0 }, supplier: { expected: 0, due: 0, paid: 0, remaining: 0 } }); const x = g[side]; x.expected += e; x.due += d; x.paid += p; x.remaining += r; };
  const push = (o, kind, why) => flags.push({ operation: o.code, kind, why, status: o.status, client: o.client_name || '', supplier: o.supplier_name || '' });
  for (const o of c.R.operations) {
    if (!AP.isApproved(o) || o.status === 'ملغاة') continue;
    const cc = o.c_cur === BASE, sc = o.s_cur === BASE; if ((o.client_price != null && !cc) || (o.supplier_price != null && !sc)) { skippedFx++; push(o, 'عملة', `رحلة بعملة (${!cc ? o.c_cur : o.s_cur}): في ملخص العملة، لا في إجماليات الجنيه`); }
    counted++;
    if (o.client_price != null && cc) { sum.client.expected += N(o.client_price) + N(o.c_vat_amt); sum.client.due += N(o.cinv); sum.client.paid += N(o.camt); sum.client.remaining += N(o.crem); }
    if (o.supplier_price != null && sc) { sum.supplier.expected += N(o.supplier_price); sum.supplier.due += N(o.sinv); sum.supplier.paid += N(o.samt); sum.supplier.remaining += N(o.srem); }
    if (o.client_price != null && !cc) fxAdd('client', o.c_cur, N(o.client_price) + N(o.c_vat_amt), N(o.cinv), N(o.camt), N(o.crem));
    if (o.supplier_price != null && !sc) fxAdd('supplier', o.s_cur, N(o.supplier_price), N(o.sinv), N(o.samt), N(o.srem));
    const fin = ['تم التسليم', 'مقفلة مالياً'].includes(o.status);
    if (fin && o.client_price == null) push(o, 'سعر', 'رحلة اتسلّمت من غير سعر عميل');
    if (fin && o.supplier_price == null) push(o, 'سعر', 'رحلة اتسلّمت من غير سعر مورد');
    if (fin && o.client_price != null && cc && !o._due) push(o, 'استحقاق', 'مسعّرة واتسلّمت وما بقتش مستحقة على العميل');
    if (o.status === 'مقفلة مالياً' && cc && Math.abs(N(o.crem)) > 0.009) push(o, 'قفل', 'مقفلة مالياً وعليها متبقي عند العميل ' + r2(o.crem));
    if (o.status === 'مقفلة مالياً' && sc && Math.abs(N(o.srem)) > 0.009) push(o, 'قفل', 'مقفلة مالياً وعليها متبقي للمورد ' + r2(o.srem));
    if (cc && N(o.camt) - N(o.cinv) > 0.009 && o._due) push(o, 'زيادة', 'العميل دفع أكتر من المستحق بـ ' + r2(N(o.camt) - N(o.cinv)));
    if (sc && N(o.samt) - N(o.sinv) > 0.009 && o._due) push(o, 'زيادة', 'مدفوع للمورد أكتر من المستحق بـ ' + r2(N(o.samt) - N(o.sinv)));
    if (o.margin != null && o.margin < 0) push(o, 'ربحية', 'هامش سالب ' + r2(o.margin));
  }
  for (const k of ['client', 'supplier']) for (const x of Object.keys(sum[k])) sum[k][x] = r2(sum[k][x]);
  for (const g of Object.values(fx)) for (const k of ['client', 'supplier']) for (const x of Object.keys(g[k])) g[k][x] = r2(g[k][x]);
  return { currency: BASE, generated_at: new Date().toISOString(), trips: counted, skipped_fx: skippedFx, by_currency: fx, sum, gap: { client: r2(sum.client.expected - sum.client.due), supplier: r2(sum.supplier.expected - sum.supplier.due) }, flags: flags.slice(0, 500), flag_count: flags.length, note: 'تقرير للقراءة فقط. لم تُعدَّل أي بيانات.' };
}
module.exports = { T, can, assertMove, nextOf, describe, report };
