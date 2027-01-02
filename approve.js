'use strict';
// 2026-12-09: الرقم القومي المؤقت يتجاوز الاعتماد على تيست فقط (مربوط بالبيئة، لا بالكود)
const nidOk = (row) => { const NG = require('./nidguard'); return /^\d{14}$/.test(String((row || {}).national_id || '').trim()) && !(NG.isPh(row) && !NG.allowsPlaceholder()); };
// موافقات الإدارة على السجلات: أي عميل / مورد / شاحنة / سائق / طلب (عرض) / عملية يضيفه غير الإدارة يبقى "بانتظار الموافقة".
// السجل المعلّق لا يُستخدم في أي طلب أو عملية أو حركة حساب، والعملية المعلّقة لا تتحرك من مكانها، حتى توافق الإدارة.
// استثناء: العميل الجديد. عرضه يتعتمد ويتحول لأمر شغل وهو معلّق، واعتماده شرط قبل فتح التشغيل (بياناته الكاملة بتتطلب عند التشغيل).
//   GET  /api/approvals                              كل ما ينتظر قرار الإدارة (سجلات + طلبات تسجيل)
//   POST /api/approvals/<entity>/<code>/approve|reject
const M = require('./meta'); const D = require('./db'); const K = require('./compute'); const EX = require('./extras'); const OB = require('./onboard'); const SC = require('./scope');

const AS = require('./approvalstate');   // مصدر واحد لحالة الاعتماد (approvalstate.js)
const PENDING = AS.PENDING, OK = AS.OK, NO = AS.NO;
const ENTS = Object.keys(M.entities).filter(e => M.entities[e].approvable);
const MASTER = ['parties', 'trucks', 'drivers'];            // بيانات أساسية: يجوز أن ترتبط ببعضها وهي معلّقة (شاحنة جديدة لمورد جديد)
const isApproved = AS.isApproved;     // السجلات الأقدم من نظام الموافقات معتمدة
const DUALW = (row) => { const m = String(row && row.approval_note || ''); if (!m.startsWith('DUAL|')) return null; const done = m.slice(5).split(',').filter(Boolean); return { done, left: ['exec', 'admin'].filter(x => !done.includes(x)) }; };
const DLAB = { exec: 'المدير التنفيذي', admin: 'الأدمن' };
// UJ-MGR-8 (2026-12-22): التفويض كان بيتحفظ ويتلغي وخلاص — mgrdesk.can/canApproveAmount مكانوش
// متناديين من أي مكان، فالمفوَّض ماكانش بياخد أي صلاحية فعلية. هنا بقى التفويض بيتنفّذ:
// المفوَّض بياخد صلاحية مديره بالظبط (نفس canApprove) وبسقف التفويض، وجوه الفترة، ومش على سجل عمله هو.
const MG = (() => { try { return require('./mgrdesk'); } catch (e) { return null; } })();
function delegationFor(u, e, r) {
  try {
    if (!MG || !u || !u.username) return null;
    if (r && r.created_by && (String(r.created_by) === String(u.username) || String(r.created_by) === String(u.name))) return null;   // منع الاعتماد الذاتي بيفضل شغال
    const act = MG.activeFor(u.username);
    if (!act.scopes.includes('approvals')) return null;
    const mgrRow = D.db.prepare('SELECT * FROM users WHERE username=? AND active=1').get(String(act.manager || ''));
    if (!mgrRow) return null;
    if (!SC.canApprove(mgrRow, e, r)) return null;   // صلاحية مديره بالظبط، مش أكتر
    const amt = Number(r && (r.client_price != null ? r.client_price : r.c_amt != null ? r.c_amt : r.agreed_price != null ? r.agreed_price : r.c_amount != null ? r.c_amount : r.cinv != null ? r.cinv : r.c_rate != null ? r.c_rate : r.s_amt != null ? r.s_amt : r.amount != null ? r.amount : 0)) || 0;
    const chk = MG.canApproveAmount(u, amt);
    if (!chk.ok) return null;
    return { manager: act.manager, cap: chk.cap == null ? null : chk.cap, amount: amt };
  } catch (e2) { return null; }
}
const NAMES = { parties: 'طرف', trucks: 'شاحنة', drivers: 'سائق', offers: 'طلب / عرض', operations: 'عملية' };
// ===== استبعاد البيانات التجريبية (قرار main 2026-12-07): لا حذف — تُخفى من القوائم والعدادات وتظهر في فلتر «تجريبي» بزر رجوع
D.db.exec("CREATE TABLE IF NOT EXISTS demo_hidden (entity TEXT NOT NULL, code TEXT NOT NULL, hidden INTEGER NOT NULL DEFAULT 1, by TEXT, at TEXT, PRIMARY KEY(entity,code))");
const TESTRE = /تجرب|اختبار|test|demo/i;
const looksTest = function () { const xs = Array.prototype.slice.call(arguments); return xs.some(function (x) { return TESTRE.test(String(x == null ? '' : x)); }); };
const restoredKeys = () => { try { return new Set(D.db.prepare("SELECT entity||'|'||code k FROM demo_hidden WHERE hidden=0").all().map(r => r.k)); } catch (e) { return new Set(); } };
function splitTest(list, name, keyOf, txtOf, restored) {
  const keep = [], test = [];
  for (const r of list) { const k = String(keyOf(r)); if (looksTest(txtOf(r)) && !restored.has(name + '|' + k)) test.push(Object.assign({}, r, { _list: name, _key: k })); else keep.push(r); }
  return { keep: keep, test: test };
}
function setDemoHidden(list, key, hidden, by) {
  const k = String(key || ''); if (['records', 'signups', 'team'].indexOf(list) < 0 || !k) throw new Error('طلب غير صحيح');
  D.db.prepare("INSERT INTO demo_hidden(entity,code,hidden,by,at) VALUES(?,?,?,?,?) ON CONFLICT(entity,code) DO UPDATE SET hidden=excluded.hidden, by=excluded.by, at=excluded.at").run(list, k, hidden ? 1 : 0, by || '', new Date().toISOString());
  return { ok: true };
}

// تُستدعى عند إنشاء أي سجل يحتاج موافقة
function stampNew(e, out, u, source) {
  if (!M.entities[e].approvable) return; const mgr = SC.canApprove(u, e, Object.assign({ created_by: u.username || u.name }, out));   // created_by غير مسجل بعد وقت الإنشاء   // الإدارة العليا، أو مدير القسم على شغل قسمه
  const dual = e === 'operations' && !SC.top(u) && !!u.lead && u.role === 'operations';   // مدير الأوبريشن: العملية بانتظار اعتماد المدير التنفيذي والأدمن معًا
  if (dual) { out.approval = PENDING; out.approval_note = 'DUAL|'; out.source = source || 'موظف'; return; }
  if (!mgr && SC.canApprove(u, e, out)) { out.approval = PENDING; out.approval_note = 'SELF|'; out.source = source || 'موظف'; return; }   // منع الاعتماد الذاتي: يحتاج معتمدًا آخر
  out.approval = mgr ? OK : PENDING; out.source = source || 'موظف'; if (mgr) { out.approval_by = u.name || u.username; out.approval_at = K.todayISO(); }
}
// مرجع لسجل غير معتمد: مرفوض إلا بين البيانات الأساسية
function refBlocked(e, f, row) { return M.entities[f.ref] && M.entities[f.ref].approvable && !MASTER.includes(e) && !isApproved(row) ? (row.approval === NO ? 'مرفوض من الإدارة' : 'ما زال في انتظار موافقة الإدارة') : null; }
// مراجع السجل التي لم تُعتمد بعد (تمنع اعتماده قبلها)
function pendingRefs(e, row, c) {
  const out = [];   // العرض يُعتمد والعميل لا يزال معلّقًا: العميل يُعتمد قبل التشغيل (شرط للعملية)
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
  const WHO = { offers: 'الإدارة العليا أو مدير المبيعات', operations: 'مدير التشغيل أو الإدارة العليا', parties: 'مدير المبيعات (للعملاء) أو الأوبريشن (للموردين)', trucks: 'مسؤول البيانات أو الإدارة العليا', trailers: 'مسؤول البيانات أو الإدارة العليا', drivers: 'مسؤول البيانات أو الإدارة العليا' };
  const readonly = [];   // 2026-12-11 (EX-000022): البنود المعلّقة التي ليست من صلاحية الموظف — تظهر للقراءة فقط ومعها من يعتمدها
  for (const e of ENTS) for (const r of c.R[e]) if (r.approval === PENDING && !SC.canApprove(u, e, r) && !require('./roles').isUnknown(u) && M.entities[e].read.includes(u.role)) { const dd = describe(e, r); readonly.push({ entity: e, kind: NAMES[e], code: r.code, label: dd.label, sub: dd.sub, by: r.created_by || '', at: r.created_at || '', who: WHO[e] || 'الإدارة العليا' }); }
  for (const e of ENTS) for (const r of c.R[e]) if (r.approval === PENDING && SC.canApprove(u, e, r)) { const blk = pendingRefs(e, r, c); records.push(Object.assign({ entity: e, kind: NAMES[e], code: r.code, by: r.created_by || '', at: r.created_at || '', source: r.source || 'موظف', delegated: false, waiting: DUALW(r) ? 'بانتظار اعتماد ' + DUALW(r).left.map(x => DLAB[x]).join(' و') : null, blocked: blk.length ? 'اعتمد أولاً: ' + blk.join('، ') : null, is_client: e === 'parties' && r.type.startsWith('عميل') }, describe(e, r))); }
  // UJ-MGR-8: المفوَّض بيشوف اللي يقدر يعتمده هو كمان — بس اللي جوه سقف التفويض
  for (const e of ENTS) for (const r of c.R[e]) { if (r.approval !== PENDING || SC.canApprove(u, e, r)) continue; const dg = delegationFor(u, e, r); if (!dg) continue; const blk = pendingRefs(e, r, c); records.push(Object.assign({ entity: e, kind: NAMES[e], code: r.code, by: r.created_by || '', at: r.created_at || '', source: r.source || 'موظف', delegated: true, delegated_from: dg.manager, waiting: DUALW(r) ? 'بانتظار اعتماد ' + DUALW(r).left.map(x => DLAB[x]).join(' و') : null, blocked: blk.length ? 'اعتمد أولاً: ' + blk.join('، ') : null, is_client: e === 'parties' && r.type.startsWith('عميل') }, describe(e, r))); }
  records.sort((a, b) => (a.at || '').localeCompare(b.at || ''));
  const restored = restoredKeys();
  const R = splitTest(records, 'records', r => r.entity + ':' + r.code, r => [r.label, r.sub, r.by].join(' '), restored);
  const S = topMgr ? splitTest(OB.pendingList(), 'signups', s => s.id, s => [s.name, s.phone, s.username].join(' '), restored) : { keep: [], test: [] };
  const T = topMgr ? splitTest(require('./portal').teamPending(), 'team', t => t.id, t => [t.name, t.username, t.party_name].join(' '), restored) : { keep: [], test: [] };
  const test = R.test.concat(S.test, T.test);   // البيانات التجريبية: مستبعدة من القوايم والعدادات، ومتاحة في فلتر «تجريبي»
  // 2026-12-18 (قرار محمد: «محاسب يعتمد ومديره يراجع وراه»): قائمة مراجعة لاحقة لمدير الحسابات — بلا اعتماد مسبق.
  let reviews = [];
  try { if (SC.moneyBoss(u)) reviews = require('./moneyreview').pending().slice(0, 100).map((x) => ({ id: x.id, entity: x.entity, code: x.entity_id, amount: x.amount, cur: x.cur, approved_by: x.approved_by, approved_at: x.approved_at })); } catch (e) { reviews = []; }
  if (!topMgr) return { records: R.keep, readonly: readonly.slice(0, 100), signups: [], team: [], duplicates: [], test, reviews };   // مدير القسم: سجلات قسمه فقط. طلبات التسجيل وحسابات الأطراف للإدارة العليا
  return { records: R.keep, readonly: readonly.slice(0, 100), signups: S.keep, team: T.keep, duplicates: require('./identity').duplicates(c).filter(g => !g.rows.every(r => looksTest(r.label, r.value))), test, reviews };   // مجموعات التكرار التجريبية تُستبعد من العرض (لا حذف)   // duplicates: بيانات متكررة سُجلت قبل منع التكرار، للمراجعة   // team: حسابات موظفين أضافها مفوَّض عميل أو مورد
}
const count = (u) => { const p = pending(u); return p.records.length + p.signups.length + (p.team || []).length; };   // العداد من غير البيانات التجريبية

// UJ-OWNER-13-4: الصور الإجبارية قبل الاعتماد — العربية ما تتاعتمدش وصورها الناقصة معروفة بالاسم.
// الأدمن بس يقدر يتجاوز بسبب مكتوب (٥ أحرف على الأقل) بيتسجل في التدقيق، عشان شغل قايم ما يتقفلش بالغلط.
function photoBlock(r, b, u, bad, entity) {
  const TP = require('./truckphotos');
  const e = entity === 'trailers' ? 'trailers' : 'trucks';
  if (!TP.enforce()) return null;   // المفتاح مقفول (الافتراضي): الشاشة بتوري الناقص وتحذّر، والاعتماد مفتوح. محمد بيفتحه من الإعدادات
  const gate = TP.approvalGate(e, r && r.code);
  if (gate.ok) return true;
  const why = String((b && b.photo_override) || '').trim();
  if (u && u.role === 'admin' && why.length >= 5) {
    try { D.audit(u.username, 'truck_photos_override', e, r.code, { reason: why.slice(0, 300), missing: gate.missing }); } catch (e) {}
    return true;
  }
  const hint = u && u.role === 'admin' ? ' — أو اكتب سبب تجاوز (٥ أحرف على الأقل) في photo_override' : '';
  throw bad(gate.why + hint);
}

async function route({ req, res, p, method, u, send, readBody, bad, forbid, nf }) {
  if (p[0] !== 'approvals') return false;
  // UJ-MGR-8: المفوَّض بيدخل باب الموافقات لو عنده تفويض اعتمادات شغّال — وبعدها كل سجل بيتفلتر لوحده
  const _delegOk = (() => { try { return !!(MG && u && MG.activeFor(u.username).scopes.includes('approvals')); } catch (e) { return false; } })();
  if (!SC.approves(u) && !_delegOk) throw forbid('الموافقات للإدارة ومديري الأقسام');
  if (method === 'GET' && p[1] === 'count') return send(res, 200, { count: count(u) }), true;
  if (method === 'GET' && !p[1]) return send(res, 200, pending(u)), true;
  if (method === 'POST' && p[1] === 'team' && p[2] && ['approve', 'reject'].includes(p[3])) {
    // UJ-PROJ-03-3 (٢١ ديسمبر ٢٠٢٦): تفعيل حساب الموظف — الحساب بيفضل «بانتظار التفعيل» لحد ما الإدارة
    // العليا تقرر. قبل كده الحساب كان بيظهر في قايمة المراجعة من غير أي إجراء يفعّله (المفوَّض نفسه ممنوع يفعّله).
    if (!EX.isMgr(u)) throw forbid('تفعيل حسابات الموظفين للإدارة العليا');
    const id = Number(p[2]); if (!id) throw bad('رقم الحساب مطلوب');
    const t = D.db.prepare('SELECT * FROM users WHERE id=? AND role=?').get(id, require('./portal').ROLE);
    if (!t) throw nf('الحساب غير موجود');
    let perms = {}; try { perms = JSON.parse(t.perms || '{}') || {}; } catch (e) { perms = {}; }
    if (perms.member !== true) throw bad('ده صاحب الحساب مش عضو فريق');
    if (perms.pending !== true) throw bad('الحساب مش في انتظار التفعيل');
    const yes = p[3] === 'approve';
    perms.pending = false; perms.rejected = !yes; perms.decided_by = u.username; perms.decided_at = D.now();
    D.tx(() => {
      D.db.prepare('UPDATE users SET active=?, perms=? WHERE id=?').run(yes ? 1 : 0, JSON.stringify(perms), id);
      D.audit(u.username, yes ? 'team_approve' : 'team_reject', 'users', t.username, { party: t.party, name: t.name });
      if (!yes) { try { require('./sessionkill').killAll(D, id, 'team_reject'); } catch (e) { /* مفيش جلسات */ } }   // بند إبطال جلسات عضو الفريق (رسالة محمد 281724836): الرفض بيسدّ الجلسات ويلغي توكنات التحديث ويسجل session_kill
    });
    D.bump();
    try { const NT = require('./notify'); NT.safe(() => NT.notify(NT.party(t.party), { title: yes ? 'حساب موظف اتفعّل' : 'حساب موظف اترفض', body: (t.name || t.username) + (yes ? ' — الحساب اتفعّل.' : ' — الشركة رفضت الحساب.'), tag: 'team-' + id , type: 'account', url: '/staff/#/users'})); } catch (e) { /* الإشعار مش شرط */ }
    return send(res, 200, { ok: true, id, active: yes }), true;
  }
  if (method === 'POST' && p[1] === 'demo') {   // استبعاد/إرجاع بيانات تجريبية (لا حذف)
    if (!EX.isMgr(u)) throw forbid('الاستبعاد للإدارة العليا');
    const b = await readBody(req); const r = setDemoHidden(String(b.list || ''), String(b.key || ''), !!b.hidden, u.username);
    D.audit(u.username, b.hidden ? 'demo_hide' : 'demo_restore', 'approvals', String(b.list || '') + ':' + String(b.key || ''), null);
    return send(res, 200, r), true;
  }
  if (method === 'POST' && ENTS.includes(p[1]) && p[2] && ['approve', 'reject'].includes(p[3])) {
    const e = p[1]; const c = K.computeAll(); const r = c.R[e].find(x => x.code === p[2]); if (!r) throw nf('السجل غير موجود');
    const _can = SC.canApprove(u, e, r); const _del = _can ? null : delegationFor(u, e, r);
    const b = await readBody(req);
    // ADMIN-APPROVE-ANY (٢ يناير ٢٠٢٧): أعلى دور في النظام (admin) يعتمد أي سجل — بما فيه سجل أنشأه هو —
    //   بشرط **سبب مكتوب إجباري** وسطر تدقيق كامل: مين · إمتى · على إيه · ليه · ومن أي قسم/جهة.
    //   مفيش توسيع لأي دور تاني: executive وsales وoperations وغيرهم زي ما هم (403).
    let _adminOv = null;
    if (!_can && !_del) {
      const _role = (() => { try { return String(require('./roles').view(u).role || ''); } catch (e9) { return String((u && u.role) || ''); } })();
      if (_role !== 'admin') throw forbid('اعتماد هذا السجل ليس من صلاحية قسمك');
      const why = String((b && (b.reason != null ? b.reason : b.why)) || '').trim();
      if (why.length < 5) throw bad('اعتماد الأدمن لسجل خارج قسمه أو لسجل أنشأه بنفسه لازم سبب مكتوب (٥ حروف على الأقل) — مفيش اعتماد اتسجل.');
      _adminOv = { reason: why, entity: e, code: r.code, dept: String(r.dept || r.department || ''), created_by: String(r.created_by || ''), self: String(r.created_by || '') === String(u.username || '') };
    }
    if (r.approval === OK) throw bad('السجل معتمد بالفعل');
    if (_del) { try { D.audit(u.username, 'approve_as_delegate', e, r.code, { manager: _del.manager, amount: _del.amount, cap: _del.cap }); } catch (e9) {} }
    if (_adminOv) { try { D.audit(u.username, 'admin_approve_override', e, r.code, _adminOv); } catch (e9) {} }
    const patch = { approval_by: u.name || u.username, approval_at: K.todayISO() };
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
        const map = D.getSettings().vehicle_required_docs || {}; const needRaw = map[r.type] || map['*'] || ['ترخيص'];
        // INFRA-ENFORCE-CONFLICT: نفس تطبيع نوع المرفق اللي بيحصل عند الرفع (uploads.js CANON).
        // من غير كده المطلوب الافتراضي «ترخيص» كان بيتقارن بـ«رخصة عربية» المخزَّنة فالشرط ما يتحققش أبدًا.
        const _UP = require('./attachkinds');
        const need = [...new Set(needRaw.map((k) => _UP.canonKind(k, null) || String(k)))];
        const have = new Set(D.db.prepare("SELECT DISTINCT kind FROM attachments WHERE entity='trucks' AND ref_code=?").all(r.code).map(x => _UP.canonKind(x.kind, null) || String(x.kind))); const miss = _UP.missingDocs(need, [...have]);
        if (miss.length) throw bad('ارفع مستندات الشاحنة المطلوبة قبل الاعتماد: ' + miss.join('، ') + (r.type ? ` (نوع المركبة: ${r.type})` : ''));
        if (require('./vocab').isPoaWaiting(r.poa_state)) throw bad('المركبة في انتظار توكيل: الاسم في الرخصة غير مطابق لاسم المالك المسجل، ولا يوجد توكيل مرفوع. ارفع التوكيل أولًا.');
        photoBlock(r, b, u, bad, 'trucks');   // UJ-OWNER-13-4: صور العربية الإجبارية قبل الاعتماد (بمفتاح settings.truck_photos_required)
        // DEV-260: لا يمكن اعتماد مركبة ترخيصها أو تأمينها غير مسجل أو منتهي — الترخيص الفارغ = غير مرخص
        const _liss = require('./licgate').truckIssues(r.code);
        if (_liss.length) throw bad('مينفعش اعتماد الشاحنة: ' + _liss.map((x) => x.msg).join(' · '));
        // DEV-260: ولا عربية ناقصة أي خطوة من بياناتها الأساسية (٤ من ٤)
        const _def = (require('./incomplete').DEFS || []).find((d) => d.key === 'trucks');
        // TEST-FILTER: قراءة صف واحد بالكود لفحص خطوات البيانات الأساسية قبل الاعتماد — لا قائمة ولا عدّاد
        if (_def) { const _row = D.db.prepare('SELECT * FROM trucks WHERE code=?').get(r.code) || {};
          const _miss = _def.steps.filter((x) => !x[1](_row)).map((x) => x[0]);
          if (_miss.length >= 1) throw bad('مينفعش اعتماد الشاحنة: ناقصة ' + _miss.length + ' من ' + _def.steps.length + ' بيانات أساسية (' + _miss.join('، ') + '). كمّلها الأول، والحفظ كمسودة مسموح.'); }
      }
      if (e === 'trailers') photoBlock(r, b, u, bad, 'trailers');   // UJ-OWNER-13-4: نفس طقم الزوايا للمقطورة
      if (e === 'drivers') { const miss = [!nidOk(r) && 'الرقم القومي (١٤ رقمًا)', !String(r.license_no || '').trim() && 'رقم رخصة القيادة', !r.license_exp && 'انتهاء رخصة القيادة'].filter(Boolean); if (miss.length) throw bad('بيانات السائق ناقصة قبل الاعتماد: ' + miss.join('، ')); }   // PH-06-F04: التسجيل مفتوح، والاعتماد يشترط الرخصة والبطاقة
      if (e === 'parties' && b.sales_emp) { const em = c.maps.emp.get(String(b.sales_emp)); if (!em || !['سيلز', 'مبيعات', 'مدير مبيعات'].includes(String(em.role || '').trim())) throw bad('موظف السيلز غير صحيح'); patch.sales_emp = em.code; }   // CLIENT-CREATE: «مبيعات» قيمة وظيفة حقيقية على برود
      if (e === 'trucks' && b.ops_emp) { const em = c.maps.emp.get(String(b.ops_emp)); if (!em || em.role !== 'أوبريشن') throw bad('موظف الأوبريشن غير صحيح'); patch.ops_emp = em.code; }
      // OPS-EMP-UNASSIGNED (٤): نفس الحقل على **النقلة** كان بيتبعت من شاشة الاعتماد (app.js) وبيتجاهل،
      //   لأن الفرع ده كان للعربيات بس — فعمود operations.ops_emp كان بيفضل فاضي وكل نقلة تظهر «غير مسندة».
      if (e === 'operations' && b.ops_emp) { const em = c.maps.emp.get(String(b.ops_emp)); if (!em || String(em.role || '').trim() !== 'أوبريشن') throw bad('موظف الأوبريشن غير صحيح'); patch.ops_emp = em.code; }
    } else {
      const note = String(b.note || '').trim().slice(0, 300); if (!note) throw bad('اكتب سبب الرفض'); Object.assign(patch, { approval: NO, approval_note: note });
      if (e === 'operations') patch.status = 'ملغاة';                                   // العملية المرفوضة لا تحجز الشاحنة
      if (e === 'offers') { patch.status = 'مرفوض'; if (!r.reason) patch.reason = note; }
    }
    if (e === 'offers' && p[3] === 'approve' && !partial && r.status === 'تم الاتفاق' && !r.exec_code && r.client) patch.exec_code = D.reserveExecCode(String(r.date || '').slice(0, 4) || undefined);
    D.tx(() => { D.update(e, r.code, patch, u.username); D.audit(u.username, partial ? 'approval_partial' : 'approval_' + p[3], e, r.code, p[3] === 'reject' ? { note: patch.approval_note } : null); });
    // ORDER-FLOW-2026-12-29 (قرار محمد ٢٩ ديسمبر): الطلب المعتمد بيتوزّع على المبيعات فورًا —
    // موظف السيلز المسجل على العميل لو موجود، وإلا الطلب بيفضل في طابور توزيع المبيعات.
    if (e === 'offers' && p[3] === 'approve' && !partial) { try { require('./orderflow').autoAssign(r.code, u); } catch (e2) { require('./procsafe').note('swallowed_write', e2, { where: 'approve.js:autoAssign' }); } }
    if (e === 'operations' && String(r.approval_note || '').startsWith('DUAL|')) { try { require('./notify').opDual(r, partial ? 'partial' : p[3] === 'approve' ? 'done' : 'rejected', u, patch.approval_note); } catch (e2) { require('./notifyfail').record({ module: 'approve.opDual', ref: String(r.code || '') }, e2); } }
    if (e === 'operations' && p[3] === 'approve') { try { require('./track').ensureLink(r.code, u.username); } catch {} }
    // من أرسل الطلب من تطبيقه (عميل أو مورد) يصله قرار الشركة
    // التوسعة: قرار الشاحنة/السائق يوصل للمورد مهما كان مصدر التسجيل
    if (['offers', 'trucks', 'drivers'].includes(e) && (r.source === 'تطبيق' || e !== 'offers')) { const NT = require('./notify'); const ok = p[3] === 'approve';   const pc = e === 'offers' ? r.client : (r.supplier || r.owner1 || '');   // UJ-OWNER-04: عربية المالك مالها supplier — الإشعار بيروح للمالك (owner1) const what = e === 'offers' ? `طلب النقل ${r.from_place || ''} ← ${r.to_place || ''}` : e === 'trucks' ? `الشاحنة ${r.head_plate || ''}` : `السائق ${r.name || ''}`;
      NT.safe(() => NT.notify(NT.party(pc), { title: ok ? 'الشركة وافقت' : 'الشركة رفضت', body: ok ? `${what}: تمت الموافقة.` : `${what}: ${patch.approval_note}`, url: e === 'offers' ? '/client/#/requests' : '/supplier/#/' + e, tag: 'apr-' + r.code , type: 'offers'})); }   // بادئة apr: مفتاح أولوية الإشعار (UJ-NT-03)
    // قرار Main 01:12: قرار الاعتماد/الرفض يصل لصاحب السجل (غير الحالتين أعلاه)
    if (!(e === 'operations' && String(r.approval_note || '').startsWith('DUAL|')) && !(r.source === 'تطبيق' && ['offers', 'trucks', 'drivers'].includes(e))) {
      try { const NT = require('./notify'); const cr = D.db.prepare('SELECT id FROM users WHERE username=? AND active=1').get(r.created_by); const okd = p[3] === 'approve';
        if (cr && (!u || cr.id !== u.id)) NT.safe(() => NT.notify([cr.id], { title: okd ? 'سجلك اتعتمد' : 'سجلك اترفض', body: ((NAMES[e] || e) + ' ' + r.code + (okd ? '' : ': ' + String(patch.approval_note || ''))).slice(0, 220), url: '/staff/#/' + e, tag: 'apr-' + e + '-' + r.code, kind: okd ? 'approval_ok' : 'approval_no', ref_type: e, ref_code: r.code })); } catch {}
    }
    return send(res, 200, { ok: true }), true;
  }
  throw nf();
}
module.exports = { pending, DUALW, route, stampNew, refBlocked, isApproved, count, ENTS, PENDING, OK, NO, photoBlock };
