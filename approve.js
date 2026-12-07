'use strict';
// موافقات الإدارة على السجلات: أي عميل / مورد / شاحنة / سائق / طلب (عرض) / عملية يضيفه غير الإدارة يبقى "بانتظار الموافقة".
// السجل المعلّق لا يُستخدم في أي طلب أو عملية أو حركة حساب، والعملية المعلّقة لا تتحرك من مكانها، حتى توافق الإدارة.
// استثناء: العميل الجديد. عرضه يتعتمد ويتحول لأمر شغل وهو معلّق، واعتماده شرط قبل فتح التشغيل (بياناته الكاملة بتتطلب عند التشغيل).
//   GET  /api/approvals                              كل ما ينتظر قرار الإدارة (سجلات + طلبات تسجيل)
//   POST /api/approvals/<entity>/<code>/approve|reject
const M = require('./meta'); const D = require('./db'); const K = require('./compute'); const EX = require('./extras'); const OB = require('./onboard'); const SC = require('./scope');

const PENDING = 'بانتظار الموافقة', OK = 'معتمد', NO = 'مرفوض';
const ENTS = Object.keys(M.entities).filter(e => M.entities[e].approvable);
const MASTER = ['parties', 'trucks', 'drivers'];            // بيانات أساسية: يجوز أن ترتبط ببعضها وهي معلّقة (شاحنة جديدة لمورد جديد)
const isApproved = (row) => !row || !row.approval || row.approval === OK;     // السجلات الأقدم من نظام الموافقات معتمدة
const DUALW = (row) => { const m = String(row && row.approval_note || ''); if (!m.startsWith('DUAL|')) return null; const done = m.slice(5).split(',').filter(Boolean); return { done, left: ['exec', 'admin'].filter(x => !done.includes(x)) }; };
const DLAB = { exec: 'المدير التنفيذي', admin: 'الأدمن' };
const NAMES = { parties: 'طرف', trucks: 'شاحنة', drivers: 'سائق', offers: 'طلب / عرض', operations: 'عملية' };

// تُستدعى عند إنشاء أي سجل يحتاج موافقة
function stampNew(e, out, u, source) {
  if (!M.entities[e].approvable) return; const mgr = SC.canApprove(u, e, out);   // الإدارة العليا، أو مدير القسم على شغل قسمه
  const dual = e === 'operations' && !SC.top(u) && !!u.lead && u.role === 'operations';   // مدير الأوبريشن: العملية بانتظار اعتماد المدير التنفيذي والأدمن معًا
  if (dual) { out.approval = PENDING; out.approval_note = 'DUAL|'; out.source = source || 'موظف'; return; }
  out.approval = mgr ? OK : PENDING; out.source = source || 'موظف'; if (mgr) { out.approval_by = u.name || u.username; out.approval_at = K.todayISO(); }
}
// مرجع لسجل غير معتمد: مرفوض إلا بين البيانات الأساسية
function refBlocked(e, f, row) { return M.entities[f.ref] && M.entities[f.ref].approvable && !MASTER.includes(e) && !isApproved(row) ? (row.approval === NO ? 'مرفوض من الإدارة' : 'لسه مستني موافقة الإدارة') : null; }
// مراجع السجل التي لم تُعتمد بعد (تمنع اعتماده قبلها)
function pendingRefs(e, row, c) {
  const out = [];   // العرض يتعتمد والعميل لسه معلّق: العميل بيتعتمد قبل التشغيل (شرط للعملية)
  for (const f of M.entities[e].fields) { if (f.t !== 'ref' || f.computed || !row[f.k] || (e === 'offers' && f.k === 'client')) continue; const rd = M.entities[f.ref]; if (!rd || !rd.approvable) continue; const r = c.R[f.ref].find(x => x.code === row[f.k]); if (r && !isApproved(r)) out.push(`${f.l} (${r.code})`); }
  if (e === 'operations') { const of_ = c.maps.off.get(row.offer); const cl = of_ ? c.maps.par.get(of_.client) : null; if (cl && !isApproved(cl)) out.push(`العميل (${cl.code})`); }
  return out;
}
function describe(e, r) {
  if (e === 'parties') return { label: r.name, sub: [r.type, r.phone].filter(Boolean).join(' • ') };
  if (e === 'trucks') return { label: r.head_plate, sub: [r.type, r.supplier_name ? 'المورد: ' + r.supplier_name : ''].filter(Boolean).join(' • ') };
  if (e === 'drivers') return { label: r.name, sub: [r.phone, r.supplier_name ? 'سجّله المورد: ' + r.supplier_name : ''].filter(Boolean).join(' • ') };
  if (e === 'offers') return { label: `${r.client_name || ''}: ${r.from_place || ''} ← ${r.to_place || ''}`, sub: [r.cargo, r.trucks_needed ? r.trucks_needed + ' شاحنة' : '', r.tons ? r.tons + ' طن' : ''].filter(Boolean).join(' • ') };
  return { label: `${r.client_name || ''}: ${r.from_place || ''} ← ${r.to_place || ''}`, sub: [r.plate ? 'شاحنة ' + r.plate : '', r.driver_name, r.supplier_name ? 'المورد: ' + r.supplier_name : ''].filter(Boolean).join(' • ') };
}
function pending(u) {
  const c = K.computeAll(); const records = []; const topMgr = EX.isMgr(u);
  for (const e of ENTS) for (const r of c.R[e]) if (r.approval === PENDING && SC.canApprove(u, e, r)) { const blk = pendingRefs(e, r, c); records.push(Object.assign({ entity: e, kind: NAMES[e], code: r.code, by: r.created_by || '', at: r.created_at || '', source: r.source || 'موظف', waiting: DUALW(r) ? 'بانتظار اعتماد ' + DUALW(r).left.map(x => DLAB[x]).join(' و') : null, blocked: blk.length ? 'اعتمد أولاً: ' + blk.join('، ') : null, is_client: e === 'parties' && r.type.startsWith('عميل') }, describe(e, r))); }
  records.sort((a, b) => (a.at || '').localeCompare(b.at || ''));
  if (!topMgr) return { records, signups: [], team: [], duplicates: [] };   // مدير القسم: سجلات قسمه فقط. طلبات التسجيل وحسابات الأطراف للإدارة العليا
  return { records, signups: OB.pendingList(), team: require('./portal').teamPending(), duplicates: require('./identity').duplicates(c) };   // duplicates: بيانات متكررة اتسجلت قبل منع التكرار، للمراجعة   // team: حسابات موظفين أضافها مفوَّض عميل أو مورد
}
const count = (u) => { if (!EX.isMgr(u)) return pending(u).records.length; let n = D.db.prepare('SELECT COUNT(*) c FROM signups WHERE status=?').get(OB.ST.pending).c + require('./portal').teamPending().length; for (const e of ENTS) n += D.db.prepare(`SELECT COUNT(*) c FROM "${e}" WHERE approval=?`).get(PENDING).c; return n; };

async function route({ req, res, p, method, u, send, readBody, bad, forbid, nf }) {
  if (p[0] !== 'approvals') return false;
  if (!SC.approves(u)) throw forbid('الموافقات للإدارة ومديري الأقسام');
  if (method === 'GET' && p[1] === 'count') return send(res, 200, { count: count(u) }), true;
  if (method === 'GET' && !p[1]) return send(res, 200, pending(u)), true;
  if (method === 'POST' && ENTS.includes(p[1]) && p[2] && ['approve', 'reject'].includes(p[3])) {
    const e = p[1]; const c = K.computeAll(); const r = c.R[e].find(x => x.code === p[2]); if (!r) throw nf('السجل غير موجود'); if (!SC.canApprove(u, e, r)) throw forbid('اعتماد السجل ده مش من صلاحية قسمك'); if (r.approval === OK) throw bad('السجل معتمد بالفعل');
    const b = await readBody(req); const patch = { approval_by: u.name || u.username, approval_at: K.todayISO() };
    const dw = e === 'operations' && p[3] === 'approve' ? DUALW(r) : null; let partial = false;
    if (p[3] === 'approve') {
      const blk = pendingRefs(e, r, c); if (blk.length) throw bad('اعتمد أولاً: ' + blk.join('، '));
      if (dw) {
        const me = u.role === 'admin' ? 'admin' : u.role === 'executive' ? 'exec' : null; if (!me) throw forbid('عملية مدير الأوبريشن تحتاج اعتماد المدير التنفيذي والأدمن');
        if (dw.done.includes(me)) throw bad('اعتمدت العملية بالفعل، بانتظار ' + dw.left.map(x => DLAB[x]).join(' و'));
        const done = dw.done.concat(me); if (done.length < 2) { partial = true; Object.assign(patch, { approval_note: 'DUAL|' + done.join(','), approval_by: (u.name || u.username) + ' (' + DLAB[me] + ')' }); delete patch.approval_at; }
      }
      if (!partial) Object.assign(patch, { approval: OK, approval_note: null });
      if (e === 'trucks') {   // المستندات المطلوبة حسب نوع المركبة (قابلة للتعديل من الإعدادات)، والافتراضي: الترخيص
        const map = D.getSettings().vehicle_required_docs || {}; const need = map[r.type] || map['*'] || ['ترخيص'];
        const have = new Set(D.db.prepare("SELECT DISTINCT kind FROM attachments WHERE entity='trucks' AND ref_code=?").all(r.code).map(x => x.kind)); const miss = need.filter(k => !have.has(k));
        if (miss.length) throw bad('ارفع مستندات الشاحنة المطلوبة قبل الاعتماد: ' + miss.join('، ') + (r.type ? ` (نوع المركبة: ${r.type})` : ''));
      }
      if (e === 'drivers') { const miss = [!/^\d{14}$/.test(String(r.national_id || '').trim()) && 'الرقم القومي (14 رقم)', !String(r.license_no || '').trim() && 'رقم رخصة القيادة', !r.license_exp && 'انتهاء رخصة القيادة'].filter(Boolean); if (miss.length) throw bad('بيانات السائق ناقصة قبل الاعتماد: ' + miss.join('، ')); }   // PH-06-F04: التسجيل مفتوح، والاعتماد يشترط الرخصة والبطاقة
      if (e === 'parties' && b.sales_emp) { const em = c.maps.emp.get(String(b.sales_emp)); if (!em || em.role !== 'سيلز') throw bad('موظف السيلز غير صحيح'); patch.sales_emp = em.code; }
      if (e === 'trucks' && b.ops_emp) { const em = c.maps.emp.get(String(b.ops_emp)); if (!em || em.role !== 'أوبريشن') throw bad('موظف الأوبريشن غير صحيح'); patch.ops_emp = em.code; }
    } else {
      const note = String(b.note || '').trim().slice(0, 300); if (!note) throw bad('اكتب سبب الرفض'); Object.assign(patch, { approval: NO, approval_note: note });
      if (e === 'operations') patch.status = 'ملغاة';                                   // العملية المرفوضة لا تحجز الشاحنة
      if (e === 'offers') { patch.status = 'مرفوض'; if (!r.reason) patch.reason = note; }
    }
    D.tx(() => { D.update(e, r.code, patch, u.username); D.audit(u.username, partial ? 'approval_partial' : 'approval_' + p[3], e, r.code, p[3] === 'reject' ? { note: patch.approval_note } : null); });
    if (e === 'operations' && String(r.approval_note || '').startsWith('DUAL|')) { try { require('./notify').opDual(r, partial ? 'partial' : p[3] === 'approve' ? 'done' : 'rejected', u, patch.approval_note); } catch {} }
    if (e === 'operations' && p[3] === 'approve') { try { require('./track').ensureLink(r.code, u.username); } catch {} }
    // اللي بعت الطلب من تطبيقه (عميل أو مورد) يوصله قرار الشركة
    if (['offers', 'trucks', 'drivers'].includes(e) && (r.source === 'تطبيق' || e !== 'offers')) { const NT = require('./notify'); const ok = p[3] === 'approve';   // التوسعة: قرار الشاحنة/السائق يوصل للمورد مهما كان مصدر التسجيل const pc = e === 'offers' ? r.client : r.supplier; const what = e === 'offers' ? `طلب النقل ${r.from_place || ''} ← ${r.to_place || ''}` : e === 'trucks' ? `الشاحنة ${r.head_plate || ''}` : `السائق ${r.name || ''}`;
      NT.safe(() => NT.notify(NT.party(pc), { title: ok ? 'الشركة وافقت' : 'الشركة رفضت', body: ok ? `${what}: تمت الموافقة.` : `${what}: ${patch.approval_note}`, url: e === 'offers' ? '/client/#/requests' : '/supplier/#/' + e, tag: r.code })); }
    // قرار Main 01:12: قرار الاعتماد/الرفض يوصل لصاحب السجل (غير الحالتين اللي فوق)
    if (!(e === 'operations' && String(r.approval_note || '').startsWith('DUAL|')) && !(r.source === 'تطبيق' && ['offers', 'trucks', 'drivers'].includes(e))) {
      try { const NT = require('./notify'); const cr = D.db.prepare('SELECT id FROM users WHERE username=? AND active=1').get(r.created_by); const okd = p[3] === 'approve';
        if (cr && (!u || cr.id !== u.id)) NT.safe(() => NT.notify([cr.id], { title: okd ? 'سجلك اتعتمد' : 'سجلك اترفض', body: ((NAMES[e] || e) + ' ' + r.code + (okd ? '' : ': ' + String(patch.approval_note || ''))).slice(0, 220), url: '/staff/#/' + e, tag: 'apr-' + e + '-' + r.code, kind: okd ? 'approval_ok' : 'approval_no', ref_type: e, ref_code: r.code })); } catch {}
    }
    return send(res, 200, { ok: true }), true;
  }
  throw nf();
}
module.exports = { DUALW, route, stampNew, refBlocked, isApproved, count, ENTS, PENDING, OK, NO };
