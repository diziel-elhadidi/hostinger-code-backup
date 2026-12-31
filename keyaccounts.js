'use strict';
// keyaccounts.js — WP-34 «برنامج كبار العملاء» (2026-12-20)
// مصدر واحد لكل حسابات العميل الكبير:
//   • التصنيف A/B/C: معايير في إعدادات ka.criteria — التصنيف الآلي بيحسب من أرقام compute (نقلات/التزام/حجم/متأخرات).
//     التصنيف اليدوي (parties.tier_mode='يدوي') بيتحفظ على الطرف وبيسجّل في ka_tier_log.
//   • مدير الحساب وبديله وحد مسؤوليته: على parties (account_manager / account_manager_backup / manager_scope).
//   • الضمانات مقابل السقف: على parties (guarantee_*) وبتتقرا في credit-gate.js — مفيش رقم محسوب في مكانين.
//   • مراجعة السقف (زيادة/تخفيض): ka_credit_reviews — طلب من المبيعات/الإدارة، واعتماد من معتمد الشروط (ka.approver).
//   • اتفاقية مستوى الخدمة (SLA): ka.sla لكل تصنيف + مستند مطبوع لكل عميل.
//   • تسعير بالحجم التراكمي: pricing.js (kaVolumeTiers/kaDiscount) — الإعدادات هنا، والحساب هناك.
//   • أولوية الإسناد: priorityOf() بتقراها recommend.js (طلب العربية بيتقدم بكبار العملاء).
// ملاحظة: أرقام المعايير والـ SLA ومهل الجزاءات محتاجة قرار محمد (شيت «قرارات محتاجة من محمد» #25 و#26).
//   لحد ما تتحدد، التصنيف الآلي بيرجّع «غير مصنف» والمستند بيطبع الخانات فاضية مكتوب جنبها «بقرار محمد».
const D = require('./db');
const K = require('./compute');

const TIERS = ['A', 'B', 'C'];
const RANK = { A: 1, B: 2, C: 3 };
const READ_ROLES = ['admin', 'executive', 'sales', 'sales_mgr', 'fin_mgr', 'acc_mgr'];
const ASSIGN_ROLES = ['admin', 'executive', 'sales', 'sales_mgr'];
const TIER_ROLES = ['admin', 'executive'];
const GUARANTEE_KINDS = ['لا شيء', 'شيك', 'ضمان بنكي', 'وديعة نقدية', 'كفيل'];
const SCOPES = ['الحساب كامل', 'المبيعات والتحصيل', 'التشغيل'];

function ensure() {
  D.db.exec(`CREATE TABLE IF NOT EXISTS ka_tier_log(id INTEGER PRIMARY KEY AUTOINCREMENT, party TEXT NOT NULL, at TEXT, by TEXT, from_tier TEXT, to_tier TEXT, mode TEXT, reason TEXT, metrics TEXT)`);
  D.db.exec('CREATE INDEX IF NOT EXISTS ka_tier_log_p ON ka_tier_log(party)');
  D.db.exec(`CREATE TABLE IF NOT EXISTS ka_credit_reviews(id INTEGER PRIMARY KEY AUTOINCREMENT, party TEXT NOT NULL, at TEXT, by TEXT,
    status TEXT NOT NULL DEFAULT 'بانتظار الاعتماد', old_limit REAL, new_limit REAL, old_days REAL, new_days REAL,
    guarantee_kind TEXT, guarantee_amount REAL, guarantee_exp TEXT, guarantee_ref TEXT, note TEXT,
    decided_by TEXT, decided_at TEXT, decision_note TEXT)`);
  D.db.exec('CREATE INDEX IF NOT EXISTS ka_credit_reviews_p ON ka_credit_reviews(party)');
  D.db.exec(`CREATE TABLE IF NOT EXISTS ka_manager_log(id INTEGER PRIMARY KEY AUTOINCREMENT, party TEXT NOT NULL, at TEXT, by TEXT,
    manager TEXT, backup TEXT, scope TEXT, action TEXT)`);
  D.db.exec('CREATE INDEX IF NOT EXISTS ka_manager_log_p ON ka_manager_log(party)');
}

// ---- الإعدادات (كلها في settings.ka: معايير + SLA + شرائح الحجم + معتمد الشروط) ----
function cfg() { try { const s = D.getSettings().ka; return s && typeof s === 'object' ? s : {}; } catch (e) { return {}; } }
const criteria = () => (cfg().criteria && typeof cfg().criteria === 'object') ? cfg().criteria : {};
const slaCfg = () => (cfg().sla && typeof cfg().sla === 'object') ? cfg().sla : {};
const approver = () => String(cfg().approver || 'admin');
function criteriaSet() { const c = criteria(); return TIERS.some((t) => c[t] && typeof c[t] === 'object' && Object.keys(c[t]).length > 0); }
function slaSet() { const s = slaCfg(); return TIERS.some((t) => s[t] && (num(s[t].resp_hours) > 0 || num(s[t].exec_days) > 0)); }

const num = (v) => (v == null || v === '' || isNaN(+v)) ? 0 : +v;
const r2 = (v) => Math.round(v * 100) / 100;
const day = (v) => String(v || '').slice(0, 10);
const today = () => { try { return K.todayISO(); } catch (e) { return new Date().toISOString().slice(0, 10); } };   // تاريخ القاهرة (نفس تاريخ النظام في compute) — مش UTC
const addDays = (iso, n) => { const d = new Date(String(iso) + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const isClient = (p) => String((p && p.type) || '').startsWith('عميل');

// ---- لقطة أرقام كل عميل من compute (مصدر واحد: مش بنحسب نقلات ولا أرصدة هنا) ----
function snapshot() {
  let R = null;
  try { const c = K.computeAll(); R = c.R || c; } catch (e) { R = null; }
  if (!R) return null;
  const d90 = addDays(today(), -90), d365 = addDays(today(), -365);
  const by = new Map();
  for (const o of (R.operations || [])) { if (String(o.status || '') === 'ملغاة' || (K.TEST_FLAG(o) && !D.isTestEnv())) continue;
    const cl = String(o.client || '').trim(); if (!cl) continue;
    let m = by.get(cl); if (!m) { m = { trips90: 0, fin: 0, ontime: 0, rev90: 0, rev365: 0, tons365: 0, last: '' }; by.set(cl, m); }
    const d = day(o.start_date), val = num(o.c_rate || o.client_price);
    if (d && d >= d90) { m.trips90++; m.rev90 = r2(m.rev90 + val); }
    if (d && d >= d365) { m.rev365 = r2(m.rev365 + val); m.tons365 = r2(m.tons365 + num(o.tons)); }
    if (o._fin) { m.fin++; if (o.on_time === 'نعم') m.ontime++; }
    if (d > m.last) m.last = d;
  }
  return { R, by, from90: d90, from365: d365 };
}

function metricsOf(p, snap) {
  const m = (snap.by.get(String(p.code || ''))) || { trips90: 0, fin: 0, ontime: 0, rev90: 0, rev365: 0, tons365: 0, last: '' };
  return {
    party: p.code, name: p.name || p.code,
    trips90: m.trips90, trips_finished: m.fin,
    ontime_pct: m.fin ? Math.round(1000 * m.ontime / m.fin) / 10 : null,
    revenue90: m.rev90, revenue365: m.rev365, tons365: m.tons365, last_trip: m.last || null,
    balance: r2(num(p.balance)), overdue: r2(num(p.overdue)),
    credit_limit: num(p.credit_limit), credit_days: num(p.credit_days),
    credit_status: p.credit_status || '', open_wo_value: num(p.open_wo_value),
  };
}

// ---- التصنيف: آلي من المعايير، ويدوي بيتحفظ على الطرف ----
function suggest(m) {
  const c = criteria(); const why = [];
  if (!criteriaSet()) return { tier: null, why: ['معايير التصنيف محتاجة قرار محمد — مفيش تصنيف آلي لحد ما تتسجل'] };
  for (const t of TIERS) {
    const r = c[t]; if (!r || typeof r !== 'object' || !Object.keys(r).length) continue;
    const need = [];
    if (num(r.min_trips) > 0 && m.trips90 < num(r.min_trips)) need.push(`نقلات آخر ٩٠ يوم ${m.trips90} أقل من ${num(r.min_trips)}`);
    if (num(r.min_ontime_pct) > 0 && (m.ontime_pct == null || m.ontime_pct < num(r.min_ontime_pct))) need.push(`الالتزام ${m.ontime_pct == null ? 'غير معروف' : m.ontime_pct + '%'} أقل من ${num(r.min_ontime_pct)}%`);
    if (num(r.min_revenue) > 0 && m.revenue365 < num(r.min_revenue)) need.push(`حجم ١٢ شهر ${m.revenue365.toLocaleString('en-US')} أقل من ${num(r.min_revenue).toLocaleString('en-US')}`);
    if (num(r.max_overdue) >= 0 && m.overdue > num(r.max_overdue)) need.push(`متأخرات ${m.overdue.toLocaleString('en-US')} أكبر من المسموح ${num(r.max_overdue).toLocaleString('en-US')}`);
    if (!need.length) return { tier: t, why: [`مطابق لمعايير ${t}`] };
    why.push(`${t}: ${need.join(' · ')}`);
  }
  return { tier: null, why: why.length ? why : ['مطابق لمعايير التصنيف'] };
}

// key_accounts.tiers: التصنيفات المسمّاة اللي محمد بيعتبرها «كبار» (مثال: ['كبار']) — التصنيف على الطرف نفسه.
function keyTiers() {
  let t = []; try { const k = (D.getSettings() || {}).key_accounts; t = (k && Array.isArray(k.tiers)) ? k.tiers : []; } catch (e) { t = []; }
  return t.map((x) => String(x == null ? '' : x).trim()).filter(Boolean);
}
function tierOf(p, snap) {
  const manual = String(p.tier_mode || '') === 'يدوي';
  const m = metricsOf(p, snap);
  const s = suggest(m);
  const named = String(p.tier == null ? '' : p.tier).trim();
  const effective = (named && keyTiers().includes(named)) ? named   // تصنيف مسمّى في إعدادات كبار العملاء = كبار
    : (manual ? (normTier(p.tier) || null) : s.tier);   // TIER-ARABIC-VS-LATIN: التطبيع عند المقارنة
  return { effective, mode: (named && keyTiers().includes(named)) ? 'مسمّى' : (manual ? 'يدوي' : 'آلي'), suggested: s.tier, why: s.why, metrics: m };
}

// ---- أولوية الإسناد (بتقراها recommend.js) ----
function priorityOf(clientCode, snap) {
  const s = snap || snapshot(); if (!s) return { tier: null, rank: 9 };
  const p = (s.R.parties || []).find((x) => x.code === String(clientCode || '').trim());
  if (!p || !isClient(p)) return { tier: null, rank: 9 };
  const t = tierOf(p, s);
  return { tier: t.effective || null, rank: t.effective ? (RANK[t.effective] || (t.mode === 'مسمّى' ? 1 : 9)) : 9, mode: t.mode, manager: p.account_manager || null };
}

// ---- الضمانات: القيمة السارية النهاردة (منتهية الصلاحية = صفر) ----
function guaranteeOf(p) {
  const kind = String(p.guarantee_kind || '').trim();
  const amt = num(p.guarantee_amount);
  if (!kind || kind === 'لا شيء' || amt <= 0) return { kind: kind || 'لا شيء', amount: 0, exp: p.guarantee_exp || null, active: false };
  const exp = day(p.guarantee_exp);
  const active = !exp || exp >= today();
  return { kind, amount: active ? amt : 0, declared: amt, exp: p.guarantee_exp || null, active };
}

// ---- مدير الحساب: المدير، ولو غايب البديل ----
function managerOf(p, onDate) {
  const mgr = String(p.account_manager || '').trim();
  const bak = String(p.account_manager_backup || '').trim();
  const on = day(onDate || today());
  let away = null;
  // إجازة معتمدة للمدير النهاردة (نفس جدول شؤون الموظفين hr_leaves — مصدر واحد للإجازات)
  if (mgr) { try { away = D.db.prepare("SELECT 1 AS x FROM hr_leaves WHERE emp=? AND status='موافق عليها' AND from_date<=? AND to_date>=? LIMIT 1").get(mgr, on, on); } catch (e) { away = null; } }
  const active = (mgr && !away) ? mgr : (bak || mgr);
  return { manager: mgr || null, backup: bak || null, active: active || null, on_leave: !!away, scope: p.manager_scope || null };
}
function empName(code) { try { const r = D.db.prepare('SELECT name FROM employees WHERE code=?').get(String(code || '')); return r ? r.name : null; } catch (e) { return null; } }

// ---- اللوحة ----
function board() {
  const s = snapshot(); if (!s) { const e = new Error('مش قادر أحسب أرقام العملاء دلوقتي — جرّب تاني'); e.status = 500; throw e; }
  const clients = (s.R.parties || []).filter(isClient);
  const sla = slaCfg();
  const rows = clients.map((p) => {
    const t = tierOf(p, s);
    const g = guaranteeOf(p);
    const mg = managerOf(p);
    let pend = null; try { pend = D.db.prepare("SELECT id, new_limit, at, by FROM ka_credit_reviews WHERE party=? AND status='بانتظار الاعتماد' ORDER BY id DESC LIMIT 1").get(String(p.code)); } catch (e) { pend = null; }
    const rowSla = (t.effective && sla[t.effective]) ? sla[t.effective] : null;
    return {
      code: p.code, name: p.name || p.code, type: p.type, status: p.status || '',
      tier: t.effective, tier_mode: t.mode, suggested: t.suggested, why: t.why,
      metrics: t.metrics,
      manager: mg.manager, manager_name: empName(mg.manager), backup: mg.backup, backup_name: empName(mg.backup), active_manager: mg.active, on_leave: mg.on_leave, scope: mg.scope,
      guarantee: g, sla: rowSla || null, pending_review: pend || null,
    };
  });
  rows.sort((a, b) => (RANK[a.tier] || 9) - (RANK[b.tier] || 9) || b.metrics.revenue365 - a.metrics.revenue365);
  const count = (t) => rows.filter((r) => r.tier === t).length;
  return {
    rows, generated_at: new Date().toISOString(),
    criteria: { set: criteriaSet(), cfg: criteria() }, sla: { set: slaSet(), cfg: slaCfg() },
    volume_tiers: volumeTiersCfg(), approver: approver(),
    can: { assign: ASSIGN_ROLES, tier: TIER_ROLES, approve: [approver()] },
    summary: { total: rows.length, A: count('A'), B: count('B'), C: count('C'), unclassified: rows.filter((r) => !r.tier).length, with_manager: rows.filter((r) => r.manager).length },
    ranges: { from90: s.from90, from365: s.from365 },
  };
}
function volumeTiersCfg() { const v = cfg().volume_tiers; return Array.isArray(v) ? v : []; }

// ---- مراجعة السقف ----
function createReview(partyCode, b, user) {
  ensure();
  const p = D.db.prepare('SELECT * FROM parties WHERE code=?').get(String(partyCode || ''));   // TEST-FILTER: قراءة سجل واحد بالكود/الـid بعد فحص صلاحية أو ملكية — مش قايمة ولا عدّاد
  if (!p) { const e = new Error('العميل غير موجود'); e.status = 404; throw e; }
  if (!isClient(p)) { const e = new Error('مراجعة السقف للعملاء بس'); e.status = 400; throw e; }
  const nl = (b.new_limit == null || b.new_limit === '') ? null : num(b.new_limit);
  if (nl != null && nl < 0) { const e = new Error('حد الائتمان مينفعش يكون بالسالب'); e.status = 400; throw e; }
  const gk = b.guarantee_kind == null ? String(p.guarantee_kind || 'لا شيء') : String(b.guarantee_kind);
  if (!GUARANTEE_KINDS.includes(gk)) { const e = new Error('نوع الضمان لازم يكون: ' + GUARANTEE_KINDS.join(' / ')); e.status = 400; throw e; }
  const note = String(b.note || '').trim();
  if (!note) { const e = new Error('اكتب سبب المراجعة (إجباري) — السقف بيتغيّر بمبرر مكتوب'); e.status = 400; throw e; }
  const ins = D.db.prepare(`INSERT INTO ka_credit_reviews(party,at,by,status,old_limit,new_limit,old_days,new_days,guarantee_kind,guarantee_amount,guarantee_exp,guarantee_ref,note)
    VALUES(?,?,?,'بانتظار الاعتماد',?,?,?,?,?,?,?,?,?)`).run(String(p.code), D.now(), String(user || ''), num(p.credit_limit), nl == null ? num(p.credit_limit) : nl,
    num(p.credit_days), b.new_days == null || b.new_days === '' ? num(p.credit_days) : num(b.new_days), gk,
    b.guarantee_amount == null || b.guarantee_amount === '' ? num(p.guarantee_amount) : num(b.guarantee_amount), String(b.guarantee_exp || p.guarantee_exp || ''), String(b.guarantee_ref || p.guarantee_ref || ''), note.slice(0, 400));
  const id = Number(ins.lastInsertRowid);
  try { D.audit(user, 'ka_credit_review_request', 'parties', String(p.code), { id, old_limit: num(p.credit_limit), new_limit: nl, note: note.slice(0, 200) }); } catch (e) {}
  try { D.bump(); } catch (e) {}
  return { id, party: p.code, status: 'بانتظار الاعتماد', old_limit: num(p.credit_limit), new_limit: nl == null ? num(p.credit_limit) : nl };
}

function decideReview(id, approve, note, user) {
  ensure();
  const r = D.db.prepare('SELECT * FROM ka_credit_reviews WHERE id=?').get(Number(id));
  if (!r) { const e = new Error('طلب المراجعة غير موجود'); e.status = 404; throw e; }
  if (String(r.status) !== 'بانتظار الاعتماد') { const e = new Error('الطلب ده اتحسم قبل كده (' + r.status + ')'); e.status = 409; throw e; }
  const at = D.now();
  if (!approve) {
    D.db.prepare("UPDATE ka_credit_reviews SET status='مرفوض', decided_by=?, decided_at=?, decision_note=? WHERE id=?").run(String(user || ''), at, String(note || '').slice(0, 400), Number(id));
    try { D.audit(user, 'ka_credit_review_reject', 'parties', r.party, { id: Number(id), note: String(note || '').slice(0, 200) }); } catch (e) {}
    try { D.bump(); } catch (e) {}
    return { id: Number(id), status: 'مرفوض', party: r.party };
  }
  D.tx(() => {
    D.db.prepare('UPDATE parties SET credit_limit=?, credit_days=?, guarantee_kind=?, guarantee_amount=?, guarantee_exp=?, guarantee_ref=? WHERE code=?')
      .run(num(r.new_limit), num(r.new_days), String(r.guarantee_kind || 'لا شيء'), num(r.guarantee_amount), String(r.guarantee_exp || ''), String(r.guarantee_ref || ''), String(r.party));
    D.db.prepare("UPDATE ka_credit_reviews SET status='معتمد', decided_by=?, decided_at=?, decision_note=? WHERE id=?").run(String(user || ''), at, String(note || '').slice(0, 400), Number(id));
  });
  try { D.audit(user, 'ka_credit_review_approve', 'parties', r.party, { id: Number(id), from: num(r.old_limit), to: num(r.new_limit), guarantee_kind: r.guarantee_kind, guarantee_amount: num(r.guarantee_amount) }); } catch (e) {}
  try { D.bump(); } catch (e) {}
  return { id: Number(id), status: 'معتمد', party: r.party, credit_limit: num(r.new_limit), credit_days: num(r.new_days) };
}

// ---- مستند اتفاقية مستوى الخدمة (ورق قابل للطباعة) ----
function slaDoc(partyCode) {
  const s = snapshot(); if (!s) { const e = new Error('مش قادر أحسب أرقام العميل دلوقتي'); e.status = 500; throw e; }
  const p = (s.R.parties || []).find((x) => x.code === String(partyCode || '')); if (!p) { const e = new Error('العميل غير موجود'); e.status = 404; throw e; }
  const t = tierOf(p, s); const sla = slaCfg(); const row = (t.effective && sla[t.effective]) || {};
  const blanks = [];
  const v = (x, label, unit) => { if (num(x) > 0) return num(x) + (unit || ''); blanks.push(label); return '<span style="border-bottom:1px dashed #999;padding:0 18px">&nbsp;</span> «بقرار محمد»'; };
  const mg = managerOf(p);
  const rows = [
    ['التصنيف', t.effective ? t.effective : 'غير مصنف (المعايير محتاجة قرار)'],
    ['مدير الحساب', (empName(mg.manager) || mg.manager || '—') + (mg.backup ? ' (البديل: ' + (empName(mg.backup) || mg.backup) + ')' : '')],
    ['مهلة الرد', v(row.resp_hours, 'مهلة الرد للتصنيف ' + (t.effective || '—'), ' ساعة')],
    ['مهلة التنفيذ', v(row.exec_days, 'مهلة التنفيذ للتصنيف ' + (t.effective || '—'), ' يوم')],
    ['جزاء عدم الالتزام', num(row.penalty_pct) > 0 ? num(row.penalty_pct) + '% من قيمة النقلة' : (blanks.push('نسبة جزاء عدم الالتزام') , '<span style="border-bottom:1px dashed #999;padding:0 18px">&nbsp;</span> «بقرار محمد»')],
    ['حد الائتمان', num(p.credit_limit).toLocaleString('en-US') + ' ج.م'],
    ['مدة السداد', num(p.credit_days) + ' يوم'],
    ['الضمان', guaranteeOf(p).active ? guaranteeOf(p).kind + ' — ' + guaranteeOf(p).amount.toLocaleString('en-US') + ' ج.م' : 'لا يوجد ضمان مسجل'],
  ];
  const html = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>اتفاقية مستوى الخدمة — ${p.name || p.code}</title>
<style>body{font-family:system-ui,sans-serif;padding:28px;line-height:1.9;color:#111}h1{font-size:20px;margin:0 0 4px}h2{font-size:14px;font-weight:400;color:#555;margin:0 0 18px}table{border-collapse:collapse;width:100%;margin:12px 0}td,th{border:1px solid #ccc;padding:8px;font-size:13px;text-align:right}th{background:#f2f6f8}ol{font-size:13px;padding-inline-start:20px}.sig{display:flex;gap:40px;margin-top:36px;font-size:13px}.sig div{flex:1;border-top:1px solid #333;padding-top:6px}</style></head><body>
<h1>اتفاقية مستوى الخدمة (SLA)</h1><h2>${p.name || p.code} — كود ${p.code} — تاريخ الطباعة ${today()}</h2>
<table><tbody>${rows.map((r) => `<tr><th style="width:32%">${r[0]}</th><td>${r[1]}</td></tr>`).join('')}</tbody></table>
<ol>
<li>ديزل تلتزم بالرد على طلبات العميل خلال المهلة المتفق عليها للتصنيف، والتنفيذ خلال مهلة التنفيذ من تأكيد الطلب.</li>
<li>الالتزامات المالية (حد الائتمان ومدة السداد) تسري على النقلات الجديدة، وأي تجاوز بيوقف الطلب لحد اعتماد المعتمد المحدد في النظام.</li>
<li>الضمانات المسجلة بتغطي الالتزام فوق حد الائتمان لحد قيمتها، ولو الضمان انتهت صلاحيته بيرجع الحد الأصلي.</li>
<li>جزاء عدم الالتزام بيتحسب على قيمة النقلة المتأخرة، ويحتاج اعتماد مكتوب قبل أي خصم أو مطالبة.</li>
<li>أي تعديل في التصنيف أو الشروط بيتم من النظام وبيتسجل باسم اللي عمله ووقته.</li>
</ol>
<div class="sig"><div>عن ديزل</div><div>عن ${p.name || p.code}</div></div>
</body></html>`;
  return { html, party: p.code, tier: t.effective, blanks, note: blanks.length ? 'فيه ' + blanks.length + ' بند محتاج قرار محمد: ' + blanks.join(' · ') : 'كل البنود مكتملة' };
}

// ---- الأقسام (route) ----
async function route(ctx) {
  const { req, res, p, method, u, send, readBody, bad, forbid, nf } = ctx;
  // 2026-12-24: الشاشة (public/app.js:18302) بتنادي /api/key-accounts/* والموديول كان بيخدم /api/ka/* بس،
  // فكل نداء من الشاشة كان بيرجع 404 (الراوت بترجّع false ⇒ مسار غير موجود). الواجهة دي بتوصل نفس الدوال.
  const PREFIXES = ['ka', 'key-accounts'];
  if (!PREFIXES.includes(String(p[0] || ''))) return false;
  if (!u) throw forbid('سجّل الدخول');
  const role = String(u.role || '');
  const sub = String(p[1] || '');
  const need = (list, msg) => { if (!list.includes(role)) throw forbid(msg); };
  ensure();

  // واجهة الشاشة: تقرير · تصنيفات (قراءة/تعريف) · أولوية الإسناد
  // 2026-12-25 (عيب-٣): البلوك ده كان بيقفل بـ`throw nf()` قبل هاندلرز tier/classify/reviews/sla-doc/board،
  // فكلهم كانوا كود ميت بيرجع 404 (حفظ تصنيف العميل بالذات). الحاجز الحقيقي فوق (`PREFIXES`) شغال،
  // فشيل الغلاف المكرر بيخلي الهاندلرز توصل — مفيش تغيير في أي منطق.
  if (method === 'GET' && sub === 'report') {
    need(READ_ROLES, 'تقرير كبار العملاء للإدارة والمبيعات والحسابات');
    return send(res, 200, report()), true;
  }
  if (method === 'GET' && sub === 'tiers') {
    need(READ_ROLES, 'تصنيفات كبار العملاء للإدارة والمبيعات');
    return send(res, 200, { tiers: keyTiers(), can_write: TIER_ROLES.includes(role) }), true;
  }
  if (method === 'POST' && sub === 'tiers') {
    need(TIER_ROLES, 'تعريف التصنيفات للإدارة فقط');
    const b = (await readBody(req, 4000)) || {};
    const name = String(b.name || '').trim();
    if (!name) throw bad('اكتب اسم التصنيف');
    const cur = keyTiers().slice();
    if (!cur.includes(name)) cur.push(name);
    const kaCfg = Object.assign({}, ((D.getSettings() || {}).key_accounts || {}), { tiers: cur });
    D.setSetting('key_accounts', kaCfg, u.username);
    try { D.audit(u.username, 'ka_tiers_saved', 'settings', 'key_accounts', { tiers: cur }); } catch (e) {}
    try { D.bump(); } catch (e) {}
    return send(res, 200, { ok: true, tiers: cur }), true;
  }
  if (method === 'GET' && sub === 'priority') {
    need(READ_ROLES, 'أولوية الإسناد للإدارة والمبيعات');
    const c = String((ctx.url && ctx.url.searchParams && ctx.url.searchParams.get('client')) || '');
    return send(res, 200, priorityOf(c)), true;
  }

  if (method === 'GET' && (!sub || sub === 'board')) { need(READ_ROLES, 'شاشة كبار العملاء للإدارة والمبيعات والحسابات'); return send(res, 200, board()), true; }

  if (method === 'GET' && sub === 'sla-doc') { need(READ_ROLES, 'مستند الاتفاقية للإدارة والمبيعات'); const q = String((ctx.url && ctx.url.searchParams && ctx.url.searchParams.get('party')) || p[2] || ''); if (!q) throw bad('حدد العميل'); return send(res, 200, slaDoc(q)), true; }

  if (method === 'GET' && sub === 'reviews') { need(READ_ROLES, 'مراجعات السقف للإدارة والمبيعات والحسابات'); const rows = D.db.prepare('SELECT * FROM ka_credit_reviews ORDER BY id DESC LIMIT 300').all(); return send(res, 200, { rows }), true; }

  if (method === 'POST' && sub === 'tier') {
    need(TIER_ROLES, 'التصنيف اليدوي للإدارة فقط');
    const b = (await readBody(req, 4000)) || {}; const code = String(b.party || '').trim(); const tier = String(b.tier || '').trim();
    if (!code) throw bad('حدد العميل');
    if (tier && !TIERS.includes(tier)) throw bad('التصنيف لازم يكون A أو B أو C');
    const p0 = D.db.prepare('SELECT code, tier FROM parties WHERE code=?').get(code); if (!p0) throw nf('العميل غير موجود');
    const reason = String(b.reason || '').trim(); if (tier && !reason) throw bad('اكتب سبب التصنيف اليدوي');
    D.tx(() => {
      D.db.prepare('UPDATE parties SET tier=?, tier_mode=? WHERE code=?').run(tier || null, tier ? 'يدوي' : 'آلي', code);
      D.db.prepare('INSERT INTO ka_tier_log(party,at,by,from_tier,to_tier,mode,reason,metrics) VALUES(?,?,?,?,?,?,?,?)')
        .run(code, D.now(), String(u.username || ''), p0.tier || null, tier || null, tier ? 'يدوي' : 'آلي', reason.slice(0, 300), null);
    });
    try { D.audit(u.username, 'ka_tier_manual', 'parties', code, { from: p0.tier || null, to: tier || null, reason: reason.slice(0, 200) }); } catch (e) {}
    try { D.bump(); } catch (e) {}
    return send(res, 200, { ok: true, party: code, tier: tier || null, mode: tier ? 'يدوي' : 'آلي' }), true;
  }

  if (method === 'POST' && sub === 'classify') {
    need(TIER_ROLES, 'التصنيف الآلي للإدارة فقط');
    const s = snapshot(); if (!s) throw bad('مش قادر أحسب الأرقام');
    const changed = [];
    for (const p1 of (s.R.parties || []).filter(isClient)) {
      if (String(p1.tier_mode || '') === 'يدوي') continue;
      const t = tierOf(p1, s); const to = t.suggested || null;
      if ((p1.tier || null) === to) continue;
      D.db.prepare('UPDATE parties SET tier=? WHERE code=?').run(to, p1.code);
      D.db.prepare('INSERT INTO ka_tier_log(party,at,by,from_tier,to_tier,mode,reason,metrics) VALUES(?,?,?,?,?,?,?,?)')
        .run(p1.code, D.now(), String(u.username || ''), p1.tier || null, to, 'آلي', 'تصنيف آلي من المعايير', JSON.stringify(t.metrics));
      changed.push({ party: p1.code, from: p1.tier || null, to });
    }
    if (changed.length) { try { D.audit(u.username, 'ka_classify', 'parties', '', { changed: changed.length }); } catch (e) {} try { D.bump(); } catch (e) {} }
    return send(res, 200, { ok: true, changed: changed.length, rows: changed, criteria_set: criteriaSet() }), true;
  }

  if (method === 'POST' && sub === 'manager') {
    need(ASSIGN_ROLES, 'تعيين مدير الحساب للإدارة والمبيعات');
    const b = (await readBody(req, 4000)) || {}; const code = String(b.party || '').trim(); if (!code) throw bad('حدد العميل');
    const p0 = D.db.prepare('SELECT code, account_manager, account_manager_backup, manager_scope FROM parties WHERE code=?').get(code); if (!p0) throw nf('العميل غير موجود');
    const mgr = b.manager == null ? (p0.account_manager || null) : (String(b.manager || '').trim() || null);
    const bak = b.backup == null ? (p0.account_manager_backup || null) : (String(b.backup || '').trim() || null);
    const scope = b.scope == null ? (p0.manager_scope || null) : (String(b.scope || '').trim() || null);
    if (mgr && !empName(mgr)) throw bad('مدير الحساب لازم يكون موظف مسجل (كود الموظف)');
    if (bak && !empName(bak)) throw bad('البديل لازم يكون موظف مسجل (كود الموظف)');
    if (mgr && bak && mgr === bak) throw bad('البديل لازم يكون غير المدير نفسه');
    if (scope && !SCOPES.includes(scope)) throw bad('حد المسؤولية لازم يكون: ' + SCOPES.join(' / '));
    D.tx(() => {
      D.db.prepare('UPDATE parties SET account_manager=?, account_manager_backup=?, manager_scope=? WHERE code=?').run(mgr, bak, scope, code);
      D.db.prepare('INSERT INTO ka_manager_log(party,at,by,manager,backup,scope,action) VALUES(?,?,?,?,?,?,?)').run(code, D.now(), String(u.username || ''), mgr, bak, scope, 'تعيين');
    });
    try { D.audit(u.username, 'ka_manager_assign', 'parties', code, { from: { m: p0.account_manager, b: p0.account_manager_backup }, to: { m: mgr, b: bak, scope } }); } catch (e) {}
    try { D.bump(); } catch (e) {}
    return send(res, 200, { ok: true, party: code, manager: mgr, backup: bak, scope }), true;
  }

  if (method === 'GET' && sub === 'managers') {
    need(READ_ROLES, 'لوحة المدراء للإدارة والمبيعات');
    const s = snapshot(); if (!s) throw bad('مش قادر أحسب الأرقام');
    const byMgr = new Map();
    for (const p1 of (s.R.parties || []).filter(isClient)) {
      const mg = managerOf(p1); if (!mg.manager && !mg.backup) continue;
      const key = mg.active || mg.manager;
      let m = byMgr.get(key); if (!m) { m = { manager: key, name: empName(key) || key, accounts: [], revenue365: 0, balance: 0, overdue: 0 }; byMgr.set(key, m); }
      const met = metricsOf(p1, s);
      m.accounts.push({ code: p1.code, name: p1.name, tier: tierOf(p1, s).effective, revenue365: met.revenue365, balance: met.balance, overdue: met.overdue, covered_by_backup: mg.on_leave });
      m.revenue365 = r2(m.revenue365 + met.revenue365); m.balance = r2(m.balance + met.balance); m.overdue = r2(m.overdue + met.overdue);
    }
    const rows = [...byMgr.values()].sort((a, b) => b.revenue365 - a.revenue365);
    return send(res, 200, { rows, count: rows.length }), true;
  }

  // KA-CREDIT-REVIEW-DECIDE (٣١ ديسمبر ٢٠٢٦ · P02-NOTE-KA-DEAD-ROUTE): مسار القرار كان **كود ميت** —
  //   فرع «credit-review» اللي تحته كان بيمسك أي POST (حتى /:id/decide) فبينشئ مراجعة جديدة بدل ما يحسم القايمة.
  //   القرار بقى الأول، وبمعرّف من المسار (/:id/decide) أو من الجسم (id) للشكل القديم /credit-review/decide.
  if (method === 'POST' && sub === 'credit-review' && (p[3] === 'decide' || p[2] === 'decide')) {
    const b = (await readBody(req, 4000)) || {};
    if (role !== approver() && role !== 'admin') throw forbid('اعتماد مراجعة السقف لمعتمد شروط العميل الكبير (' + approver() + ')');
    const id = Number(b.id || (p[3] === 'decide' ? p[2] : 0)) || 0;
    if (!id) throw bad('معرّف طلب المراجعة مطلوب');
    const r = decideReview(id, b.approve === true || b.approve === 'true', b.note, u.username);
    return send(res, 200, r), true;
  }

  if (method === 'POST' && sub === 'credit-review' && !p[2]) {
    need(ASSIGN_ROLES, 'مراجعة السقف تطلبها الإدارة أو المبيعات');
    const b = (await readBody(req, 8000)) || {};
    const r = createReview(b.party, b, u.username);
    return send(res, 200, r), true;
  }
  if (method === 'POST' && sub === 'decide') {
    const b = (await readBody(req, 4000)) || {};
    if (role !== approver() && role !== 'admin') throw forbid('اعتماد مراجعة السقف لمعتمد شروط العميل الكبير (' + approver() + ')');
    const r = decideReview(b.id, b.approve === true || b.approve === 'true', b.note, u.username);
    return send(res, 200, r), true;
  }

  if (sub === 'criteria' && method === 'PUT') {
    const b = (await readBody(req, 20000)) || {};
    if (role !== approver() && role !== 'admin') throw forbid('معايير التصنيف يعتمدها معتمد شروط العميل الكبير (' + approver() + ')');
    const c = b.criteria && typeof b.criteria === 'object' ? b.criteria : {};
    const out = {};
    for (const t of TIERS) { const r = c[t]; if (!r || typeof r !== 'object') continue; const o = {};
      for (const k of ['min_trips', 'min_ontime_pct', 'min_revenue', 'max_overdue']) if (r[k] != null && r[k] !== '') { const n = num(r[k]); if (n < 0) throw bad('قيم المعايير مينفعش تكون بالسالب'); o[k] = n; }
      if (Object.keys(o).length) out[t] = o; }
    const cur = Object.assign({}, cfg()); cur.criteria = out; D.setSetting('ka', cur, u.username);
    try { D.audit(u.username, 'ka_criteria_set', 'settings', 'ka', out); } catch (e) {}
    return send(res, 200, { ok: true, criteria: out, set: criteriaSet() }), true;
  }

  if (sub === 'sla' && method === 'PUT') {
    const b = (await readBody(req, 20000)) || {};
    if (role !== approver() && role !== 'admin') throw forbid('مهل الـSLA والجزاءات يعتمدها معتمد شروط العميل الكبير (' + approver() + ')');
    const c = b.sla && typeof b.sla === 'object' ? b.sla : {}; const out = {};
    for (const t of TIERS) { const r = c[t]; if (!r || typeof r !== 'object') continue; const o = {};
      for (const k of ['resp_hours', 'exec_days', 'penalty_pct']) if (r[k] != null && r[k] !== '') { const n = num(r[k]); if (n < 0) throw bad('قيم الـSLA مينفعش تكون بالسالب'); if (k === 'penalty_pct' && n > 100) throw bad('نسبة الجزاء مينفعش تعدي 100%'); o[k] = n; }
      if (Object.keys(o).length) out[t] = o; }
    const cur = Object.assign({}, cfg()); cur.sla = out; D.setSetting('ka', cur, u.username);
    try { D.audit(u.username, 'ka_sla_set', 'settings', 'ka', out); } catch (e) {}
    return send(res, 200, { ok: true, sla: out, set: slaSet() }), true;
  }

  if (sub === 'volume' && method === 'PUT') {
    const b = (await readBody(req, 20000)) || {};
    if (role !== approver() && role !== 'admin') throw forbid('شرائح الحجم يعتمدها معتمد شروط العميل الكبير (' + approver() + ')');
    const arr = Array.isArray(b.tiers) ? b.tiers : [];
    if (arr.length > 20) throw bad('شرائح الحجم: 20 شريحة بحد أقصى');
    const out = arr.map((t) => ({ from_egp: num(t.from_egp), pct: num(t.pct) })).filter((t) => t.from_egp >= 0 && t.pct >= 0 && t.pct <= 100).sort((a, b2) => a.from_egp - b.from_egp);
    const cur = Object.assign({}, cfg()); cur.volume_tiers = out; D.setSetting('ka', cur, u.username);
    try { D.audit(u.username, 'ka_volume_tiers', 'settings', 'ka', out); } catch (e) {}
    return send(res, 200, { ok: true, tiers: out }), true;
  }

  if (sub === 'approver' && method === 'PUT') {
    if (role !== 'admin') throw forbid('معتمد شروط العميل الكبير يحدده مدير النظام');
    const b = (await readBody(req, 2000)) || {}; const r = String(b.approver || '').trim();
    if (!['admin', 'executive', 'fin_mgr'].includes(r)) throw bad('معتمد الشروط لازم يكون: admin أو executive أو fin_mgr');
    const cur = Object.assign({}, cfg()); cur.approver = r; D.setSetting('ka', cur, u.username);
    try { D.audit(u.username, 'ka_approver_set', 'settings', 'ka', { approver: r }); } catch (e) {}
    return send(res, 200, { ok: true, approver: r }), true;
  }

  if (method === 'GET' && sub === 'priority') {
    const q = String((ctx.url && ctx.url.searchParams && ctx.url.searchParams.get('client')) || p[2] || '');
    return send(res, 200, priorityOf(q)), true;
  }

  if (method === 'GET' && sub === 'price-preview') {
    need(READ_ROLES, 'معاينة خصم الحجم للإدارة والمبيعات');
    const q = (ctx.url && ctx.url.searchParams) || new URLSearchParams();
    const client = String(q.get('client') || ''); const amount = num(q.get('amount'));
    const PR = require('./pricing');
    const s = snapshot(); const p1 = s ? (s.R.parties || []).find((x) => x.code === client) : null;
    const volume = p1 ? metricsOf(p1, s).revenue365 : 0;
    const d = PR.kaDiscount(volume, volumeTiersCfg());
    return send(res, 200, Object.assign({ client, volume365: volume, amount, discount_amount: r2(amount * (d.pct || 0) / 100), net: r2(amount - amount * (d.pct || 0) / 100) }, d)), true;
  }

  throw nf();
}


// ---- واجهة أولوية الإسناد (كانت في keyaccounts قبل دمج 7510e25f وضاعت) ----
// opsagents.js:394-395 بينادي isKey وorderForAssignment جوه try/catch، فغيابهم كان بيرجع {key:false}
// ويسيب الإسناد بلا ترتيب — من غير أي خطأ ظاهر. التنفيذ هنا على priorityOf نفسه (مصدر واحد للتصنيف).
function isKey(clientCode) {
  try {
    const p = priorityOf(clientCode);
    return { key: !!p.tier && p.rank !== 9, tier: p.tier || null, rank: p.rank, manager: p.manager || null, why: p.tier ? '' : 'العميل مش متصنّف كعميل كبير' };
  } catch (e) { return { key: false, tier: null, rank: 9, why: (e && e.message) || 'تعذر التصنيف' }; }
}
function orderForAssignment(rows, keyOf) {
  const list = Array.isArray(rows) ? rows.slice() : [];
  const key = typeof keyOf === 'function' ? keyOf : (r) => (r && (r.client || r.party || r.client_code));
  return list.map((r, i) => { let k = 9; try { k = priorityOf(key(r)).rank; } catch (e) { k = 9; } return { r, i, k }; })
    .sort((a, b) => (a.k - b.k) || (a.i - b.i)).map((x) => x.r);
}

// ---- تطبيع التصنيف عند المقارنة (TIER-ARABIC-VS-LATIN) ----
// parties.tier حقل نص حر: حد بيكتب A وحد بيكتب أ. التطبيع هنا مش في الداتا،
// عشان أول واحد يكتب 'أ' تاني — من شاشة أو استيراد أو API — ما يرجّعش العيب.
// التحويل الوحيد المؤكد: أ/ا/إ/آ/ٱ ⇒ A. أي حاجة تانية بتفضل زي ما هي — تحويل مش مبني على دليل بيحوّل تصنيف صح لغلط.
const TIER_ALIASES = { 'ا': 'A', 'أ': 'A', 'إ': 'A', 'آ': 'A', 'ٱ': 'A' };   // بس اللي عليه دليل: أ/ا/إ/آ/ٱ = A. مفيش تحويل لب/ج — التسميات مش مؤكدة
function normTier(t) {
  const raw = String(t == null ? '' : t).replace(/[\u064B-\u0652\u0670\u0640]/g, '').trim();
  if (!raw) return null;
  const up = raw.toUpperCase();
  return TIER_ALIASES[up] || TIER_ALIASES[raw] || up;
}
// ---- UJ-KA-8: بوابة تقارير العميل الكبير — حسابه بس (مفيش شوفان على عميل تاني) ----
function kaErr(status, message) { const e = new Error(message); e.status = status; return e; }
function myReport(u) {
  const code = String((u && u.party) || '').trim();
  if (!code) throw kaErr(403, 'الحساب ده مش مربوط بعميل — التقرير للعملاء بس.');
  const s = snapshot();
  if (!s) throw kaErr(503, 'تعذر تجهيز الأرقام دلوقتي — جرّب بعد شوية.');
  const p = (s.R.parties || []).find((x) => String(x.code) === code);
  if (!p) throw kaErr(403, 'الحساب ده مش مربوط بعميل موجود.');
  const k = isKey(code);
  if (!k || !k.key) throw kaErr(403, 'التقرير ده لكبار العملاء بس — كلم مدير حسابك لو محتاجه.');
  const trips = (s.R.operations || [])
    .filter((o) => String(o.client || '').trim() === code && String(o.status || '') !== 'ملغاة' && !(K.TEST_FLAG(o) && !D.isTestEnv()))
    .map((o) => ({ code: o.code, date: day(o.start_date), status: o.status || '', value: r2(num(o.c_rate || o.client_price)), on_time: o.on_time || '', finished: !!o._fin }))
    .sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const m = metricsOf(p, s);
  return { ok: true, client: { client: code, name: p.name || code, tier: k.tier || null, balance: m.balance, overdue: m.overdue, credit_limit: m.credit_limit, credit_status: m.credit_status }, metrics: m, trips,
    note: 'التقرير ده لحسابك (' + (p.name || code) + ') بس — مش بيشمل أي عميل تاني.' };
}

// ---- UJ-KA-10: تقرير كبار العملاء (الإدارة) ----
function report() {
  const s = snapshot();
  const rows = [];
  if (s) for (const p of (s.R.parties || [])) {
    if (!isClient(p)) continue;
    const k = isKey(p.code); if (!k || !k.key) continue;
    let trips = 0, on = 0, late = 0, rev = 0, last = '';
    for (const o of (s.R.operations || [])) {
      if (String(o.client || '').trim() !== String(p.code)) continue;
      if (String(o.status || '') === 'ملغاة') continue;
      if (K.TEST_FLAG(o) && !D.isTestEnv()) continue;
      trips++;
      rev = r2(rev + num(o.c_rate || o.client_price));
      if (o._fin) { if (o.on_time === 'نعم') on++; else late++; }
      const d = day(o.start_date); if (d > last) last = d;
    }
    rows.push({ client: p.code, name: p.name || p.code, tier: k.tier || null, trips, revenue: rev, on_time: on, late, avg_price: trips ? r2(rev / trips) : 0, last_trip: last || null });
  }
  rows.sort((a, b) => b.revenue - a.revenue);
  const totals = { clients: rows.length, trips: rows.reduce((a, r) => a + r.trips, 0), revenue: r2(rows.reduce((a, r) => a + r.revenue, 0)), on_time: rows.reduce((a, r) => a + r.on_time, 0), late: rows.reduce((a, r) => a + r.late, 0) };
  let t = []; try { t = ((D.getSettings().key_accounts || {}).tiers || []); } catch (e) { t = []; }
  return { rows, totals, tiers: t, rule: 'العميل الكبير = تصنيفه في (' + (Array.isArray(t) && t.length ? t.join('، ') : 'غير مضبوط — التصنيفات من إعدادات كبار العملاء') + ').' };
}

// priorityRank: الرقم بس (9 = مش عميل كبير) — priorityOf بترجع كائن كامل
function priorityRank(clientCode, snap) { return priorityOf(clientCode, snap).rank; }
module.exports = { route, ensure, board, snapshot, metricsOf, tierOf, suggest, priorityOf, priorityRank, myReport, report, guaranteeOf, managerOf, slaDoc, criteriaSet, slaSet, TIERS, RANK, isKey, orderForAssignment, normTier };
