'use strict';
// دور شريك الشركة partner_owner (قرار المالك 50289457/50300692 عبر Main + اعتماد الافتراضات 8:01 م واعتماد التصميم 8:04 م، تنفيذ p54h18):
// المالك يمنح كل شريك مستوى «مشاهدة» أو «إدارة» لكل شاشة بند بند، والأرقام الحساسة بنود منفصلة تُمنح صراحة.
// المنحة 90 يوم وتنتهي تلقائيًا، الإدارة المالية بمنح منفصل، زر إيقاف فوري، وكل منح/تعديل/إيقاف في سجل التدقيق.
// التنفيذ: السيرفر يرفع دور الشريك مؤقتًا لدور موجود يغطي الشاشة الممنوحة (قراءة: تنفيذي/محاسب، كتابة: تنفيذي أو محاسب للمالي بمنح منفصل)،
// والأرقام الحساسة تُخفى من الردود قبل أن تخرج. الشريك لا يأخذ IT أو مستخدمين أو سوبر أدمن أبدًا (المسارات هذه ليست في الخريطة أصلًا).
const D = require('./db');

D.db.exec(`CREATE TABLE IF NOT EXISTS partner_grants (
  user_id INTEGER PRIMARY KEY,
  sections TEXT NOT NULL DEFAULT '{}',
  sensitive TEXT NOT NULL DEFAULT '{}',
  fin_manage INTEGER NOT NULL DEFAULT 0,
  expires_at INTEGER NOT NULL,
  suspended INTEGER NOT NULL DEFAULT 0,
  granted_by TEXT,
  updated_at INTEGER
)`);

const ROLE = 'partner_owner';
const DAYS = 90;
const SECTIONS = {
  dashboard: 'لوحة التحكم',
  fin_reports: 'التقارير المالية',
  operations: 'العمليات والرحلات',
  clients: 'العملاء',
  suppliers: 'الموردين والملاك',
  expenses: 'المصروفات والعهد',
  hr: 'الموظفون والرواتب',
  risks: 'سجل القرارات',
  governance: 'الحوكمة والشراكة',   // WP-27: ورق الحوكمة وحصص الشركاء والتوزيعات
  approve_price: 'اعتماد أسعار العروض',   // PRICE-APPROVE-GRANT (٣١ ديسمبر ٢٠٢٦): مفتاح الشريك لاعتماد السعر
};
const SENSITIVE = {
  profits: 'الأرباح والهوامش',
  salaries: 'الرواتب',
  custody: 'قيم العهد',
  bank_accounts: 'الحسابات البنكية',
  export: 'التنزيل والتصدير',
};
const LEVELS = { none: 'بدون', view: 'مشاهدة', manage: 'إدارة' };
const CLIENT_TYPES = ['عميل مباشر', 'عميل باطن'];

// مسارات شخصية متاحة لأي حساب (كلمة المرور وصورته وأجهزته والتحقق بخطوتين)
const ALWAYS = new Set(['logout', 'meta', 'prefs', 'password', 'my-name', 'my-photo', 'my-username', 'sessions', '2fa', 'pills']);
// خريطة الشاشات: مفتاح المسار → القسم والدور المؤقت. write غير موجود = قراءة فقط مهما كان المستوى. fin = الكتابة محتاجة منح الإدارة المالية
const ROUTES = {
  dashboard: { sec: 'dashboard', read: 'executive' },
  offers: { sec: 'operations', read: 'executive', write: 'executive' },
  operations: { sec: 'operations', read: 'executive', write: 'executive' },
  tracking: { sec: 'operations', read: 'executive' },
  workorder: { sec: 'operations', read: 'executive' },
  parties: { sec: null, read: 'executive', write: 'executive' },   // العملاء/الموردين: المستوى أعلى الاثنين والصفوف بتتفلتر حسب النوع
  statement: { sec: 'fin_reports', read: 'accountant' },
  statements: { sec: 'fin_reports', read: 'accountant' },
  journal: { sec: 'fin_reports', read: 'accountant', write: 'accountant', fin: true },
  tax: { sec: 'fin_reports', read: 'accountant', write: 'accountant', fin: true },
  analysis: { sec: 'fin_reports', read: 'accountant', sens: 'profits' },
  expenses: { sec: 'expenses', read: 'executive', write: 'accountant', fin: true },
  custody: { sec: 'expenses', read: 'executive', write: 'accountant', fin: true },
  shortages: { sec: 'expenses', read: 'executive' },
  employees: { sec: 'hr', read: 'hr', write: 'hr' },
  hr: { sec: 'hr', read: 'hr', write: 'hr' },
  // WP-27: الشريك يشوف حصته وتوزيع الشهر ومستحقاته — الصفوف بتتفلتر عليه في partners.js (rowFilter)
  partners: { sec: 'governance', read: 'accountant' },
  partner_shares: { sec: 'governance', read: 'accountant' },
  partner_meetings: { sec: 'governance', read: 'accountant' },
  partner_distributions: { sec: 'governance', read: 'accountant' },
  partner_withdrawals: { sec: 'governance', read: 'accountant' },
  governance: { sec: 'governance', read: 'accountant' },
};
// الأرقام الحساسة التي تُخفى من الردود (قيمة null) عندما لا تكون ممنوحة
const PROFIT_KEYS = new Set(['margin', 'exp_profit', 'commission', 'commission_pct', 'commission_amt', 'ins_margin', 'capital', 'profit', 'net_profit', 'quote_commission']);
const PHONE_KEYS = new Set(['phone', 'phone2']);
const BANK_KEYS = new Set(['bank', 'bank_name', 'bank_account', 'iban', 'wallet']);

const defaults = () => ({ sections: { dashboard: 'view' }, sensitive: {}, fin_manage: 0 });   // الافتراضي المعتمد: مشاهدة لوحة التحكم فقط

function rowFor(userId) {
  const r = D.db.prepare('SELECT * FROM partner_grants WHERE user_id=?').get(+userId);
  if (!r) return null;
  let sections = {}, sensitive = {};
  try { sections = JSON.parse(r.sections || '{}') || {}; } catch { }
  try { sensitive = JSON.parse(r.sensitive || '{}') || {}; } catch { }
  return { user_id: r.user_id, sections, sensitive, fin_manage: !!r.fin_manage, expires_at: r.expires_at, suspended: !!r.suspended, granted_by: r.granted_by || '', updated_at: r.updated_at || 0 };
}
function ensureRow(userId, by) {
  if (rowFor(userId)) return;
  const d = defaults();
  D.db.prepare('INSERT INTO partner_grants(user_id, sections, sensitive, fin_manage, expires_at, suspended, granted_by, updated_at) VALUES(?,?,?,?,?,0,?,?)')
    .run(+userId, JSON.stringify(d.sections), JSON.stringify(d.sensitive), d.fin_manage, Date.now() + DAYS * 864e5, by || 'system', Date.now());
}
const loginBlockReason = (row) => row && row.role === ROLE && rowFor(row.id) && rowFor(row.id).suspended ? 'حساب الشريك موقوف من المالك.' : null;

function list() {
  const t = Date.now();
  const users = D.db.prepare("SELECT id, username, name, active, created_at FROM users WHERE role=? ORDER BY id").all(ROLE);
  return {
    sections: Object.entries(SECTIONS).map(([k, v]) => ({ key: k, label: v })),
    sensitive: Object.entries(SENSITIVE).map(([k, v]) => ({ key: k, label: v })),
    levels: Object.entries(LEVELS).map(([k, v]) => ({ key: k, label: v })),
    days: DAYS,
    partners: users.map(u => {
      const g = rowFor(u.id);
      return {
        id: u.id, username: u.username, name: u.name || u.username, active: !!u.active,
        has_grants: !!g, sections: g ? g.sections : defaults().sections, sensitive: g ? g.sensitive : {}, fin_manage: g ? g.fin_manage : false,
        suspended: g ? g.suspended : false, expires_at: g ? new Date(g.expires_at).toISOString() : null,
        expired: g ? g.expires_at <= t : true, days_left: g ? Math.max(0, Math.ceil((g.expires_at - t) / 864e5)) : 0,
        granted_by: g ? g.granted_by : '', updated_at: g && g.updated_at ? new Date(g.updated_at).toISOString() : null,
      };
    }),
  };
}

function save(by, userId, b) {
  const t = D.db.prepare('SELECT id, username, role FROM users WHERE id=?').get(+userId);
  if (!t || t.role !== ROLE) return { err: 'الحساب ليس حساب شريك' };
  const cur = rowFor(t.id) || Object.assign(defaults(), { user_id: t.id });
  const secs = {}, sens = {};
  for (const k of Object.keys(SECTIONS)) { const v = b.sections && b.sections[k]; secs[k] = LEVELS[v] ? v : 'none'; }
  for (const k of Object.keys(SENSITIVE)) sens[k] = !!(b.sensitive && b.sensitive[k]);
  const fin = !!b.fin_manage;
  const now = Date.now(), exp = now + DAYS * 864e5;   // أي حفظ = تجديد المنحة 90 يوم من تاريخه
  D.db.prepare('INSERT INTO partner_grants(user_id, sections, sensitive, fin_manage, expires_at, suspended, granted_by, updated_at) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET sections=excluded.sections, sensitive=excluded.sensitive, fin_manage=excluded.fin_manage, expires_at=excluded.expires_at, granted_by=excluded.granted_by, updated_at=excluded.updated_at')
    .run(t.id, JSON.stringify(secs), JSON.stringify(sens), fin ? 1 : 0, exp, cur.suspended ? 1 : 0, by, now);
  const diff = Object.keys(SECTIONS).filter(k => (cur.sections[k] || 'none') !== secs[k]).map(k => `${SECTIONS[k]}: ${LEVELS[cur.sections[k] || 'none']}→${LEVELS[secs[k]]}`);
  const sdiff = Object.keys(SENSITIVE).filter(k => !!cur.sensitive[k] !== sens[k]).map(k => `${SENSITIVE[k]}: ${sens[k] ? 'منح' : 'سحب'}`);
  if (fin !== !!cur.fin_manage) diff.push(fin ? 'الإدارة المالية: منح' : 'الإدارة المالية: سحب');
  D.audit(by, 'partner_grant', 'users', t.username, { changes: [...diff, ...sdiff], expires: new Date(exp).toISOString() });
  return { ok: true, expires_at: new Date(exp).toISOString() };
}

function suspend(by, userId, on) {
  const t = D.db.prepare('SELECT id, username, role FROM users WHERE id=?').get(+userId);
  if (!t || t.role !== ROLE) return { err: 'الحساب ليس حساب شريك' };
  ensureRow(t.id, by);
  D.db.prepare('UPDATE partner_grants SET suspended=?, updated_at=? WHERE user_id=?').run(on ? 1 : 0, Date.now(), t.id);
  if (on) require('./authtok').endSessions(t.id);   // الإيقاف يقفل الجلسات المفتوحة فورًا
  D.audit(by, on ? 'partner_suspend' : 'partner_resume', 'users', t.username, {});
  return { ok: true };
}

// ---------- approves(u, key) ----------
// PRICE-APPROVE-GRANT (٣١ ديسمبر ٢٠٢٦): `priceapprove.js:14` كان بينادي `approves(u,'approve_price')`
//   وهي **مش موجودة**، والمفتاح مش معرّف في SECTIONS — فالشريك ماكانش يقدر يوافق على سعر أبدًا،
//   والخطأ مبلوع في try/catch (isPartnerApprover بترجّع false دايمًا = عطل صامت).
//   المفتاح بيتقرا من منح الشريك، والمفتاح غير المعرّف بيتقال بصوت في السجل ويرجع false
//   (عشان العطل ده مايتكررش في مفتاح تاني بهدوء).
function approves(u, key) {
  const k = String(key == null ? '' : key).trim();
  if (!Object.prototype.hasOwnProperty.call(SECTIONS, k)) {
    try { D.audit((u && u.username) || 'system', 'partner_grant_unknown_key', 'partnergrants', k, { known: Object.keys(SECTIONS) }); } catch (e) { }
    try { console.error('[partnergrants] مفتاح صلاحية غير معرّف: ' + k); } catch (e) { }
    return false;
  }
  const uid = u && (u.id != null ? u.id : null);
  if (uid == null) return false;
  const g = rowFor(uid);
  if (!g) return false;
  if (g.suspended) return false;
  if (g.expires_at && g.expires_at <= Date.now()) return false;
  return String((g.sections && g.sections[k]) || 'none') === 'manage';
}

// بوابة الطلبات: بترفض أو ترفع الدور مؤقتًا. بترجع true لو الرد اتبعت من هنا
function gate(ctx) {
  const { p, method, u, forbid } = ctx;
  if (ALWAYS.has(p[0])) return false;
  const g = rowFor(u.id);
  if (!g) throw forbid('حساب شريك من غير منح. المالك يظبط صلاحياته من شاشة الشركاء.');
  if (g.suspended) throw forbid('حساب الشريك موقوف من المالك.');
  if (g.expires_at <= Date.now()) throw forbid(`منح الشريك انتهت (${DAYS} يوم). التجديد من شاشة الشركاء عند المالك.`);
  u._pg = g;
  if (p[0] === 'pills') { ctx.send(ctx.res, 200, {}); return true; }   // عدّادات القائمة الجانبية: لا تسريب أرقام أقسام غير ممنوحة
  if (p[0] === 'sys-decisions' && method === 'GET') {   // سجل القرارات: قراءة فقط للشريك الممنوح
    if ((g.sections.risks || 'none') === 'none') throw forbid('شاشة «' + SECTIONS.risks + '» غير ممنوحة للشريك.');
    ctx.send(ctx.res, 200, { rows: require('./sysdec').list() }); return true;
  }
  if (p[0] === 'audit-export') {
    if (!g.sensitive.export) throw forbid('«' + SENSITIVE.export + '» محتاج منحة صريحة من المالك.');
    return false;   //     المسار نفسه ليس عليه فحص دور، والتسجيل يتم عاديًا
  }
  const r = ROUTES[p[0]];
  if (!r) throw forbid('هذه الشاشة غير متاحة لحساب الشريك.');
  const lvl = p[0] === 'parties'
    ? (['view', 'manage'].includes(g.sections.clients) || ['view', 'manage'].includes(g.sections.suppliers) ? (g.sections.clients === 'manage' || g.sections.suppliers === 'manage' ? 'manage' : 'view') : 'none')
    : (g.sections[r.sec] || 'none');
  if (lvl === 'none') throw forbid('شاشة «' + (SECTIONS[r.sec] || p[0]) + '» غير ممنوحة للشريك.');
  if (r.sens && !g.sensitive[r.sens]) throw forbid('بند «' + SENSITIVE[r.sens] + '» محتاج منحة صريحة من المالك.');
  const pick = (v) => v === 'hr' ? (g.sensitive.salaries ? 'accountant' : 'executive') : v;   // الرواتب غير ممنوحة = دور بلا كشوف مرتبات
  if (method === 'GET') { u.role = pick(r.read); return false; }
  if (lvl !== 'manage') throw forbid('صلاحيتك على «' + (SECTIONS[r.sec] || p[0]) + '» مشاهدة فقط. التعديل محتاج مستوى «إدارة» من المالك.');
  if (!r.write) throw forbid('التعديل في هذه الشاشة غير متاح لحساب الشريك.');
  if (r.fin && !g.fin_manage) throw forbid('الإدارة المالية بمنح منفصل من المالك.');
  u.role = pick(r.write);
  return false;
}

// إخفاء الأرقام الحساسة من الردود قبل خروجها (حسب المنح)
function redact(p, g, data) {
  if (!data || typeof data !== 'object') return data;
  const k0 = p[0];
  const nullKeys = (o, keys) => { if (Array.isArray(o)) { for (const x of o) nullKeys(x, keys); return; } if (!o || typeof o !== 'object') return; for (const k of Object.keys(o)) { if (keys.has(k)) o[k] = null; else nullKeys(o[k], keys); } };
  if (!g.sensitive.profits) {
    if (k0 === 'dashboard') { delete data.finance; delete data.top_balances; delete data.payment_methods; if (data.crm) delete data.crm.pipeline_value; }
    if (['offers', 'operations', 'workorder'].includes(k0)) nullKeys(data, PROFIT_KEYS);
  }
  if (k0 === 'parties') {
    const cliOk = ['view', 'manage'].includes(g.sections.clients), supOk = ['view', 'manage'].includes(g.sections.suppliers);
    const okRow = (row) => row && typeof row === 'object' && (CLIENT_TYPES.includes(row.type) ? cliOk : supOk);
    if (Array.isArray(data)) data = data.filter(okRow);
    else if ('type' in data && !okRow(data)) data = {};
    const rows = Array.isArray(data) ? data : [data];
    for (const row of rows) {
      if (!row || typeof row !== 'object') continue;
      if (CLIENT_TYPES.includes(row.type)) for (const k of PHONE_KEYS) if (k in row) row[k] = null;   // WB-05 (2026-12-22): أرقام العملاء بتتمسح دايمًا للشركاء — مفيش صلاحية تفتحها
      if (!g.sensitive.bank_accounts) for (const k of BANK_KEYS) if (k in row) row[k] = null;
    }
  }
  if (k0 === 'custody' && !g.sensitive.custody) nullKeys(data, new Set(['amount']));
  if (k0 === 'employees' && !g.sensitive.salaries) nullKeys(data, new Set(['salary']));
  return data;
}

// تغليف الرد لأي طلب شريك: JSON بيتعدّل قبل ما يخرج
function wrapRes(res, u, p) {
  const end0 = res.end.bind(res);
  res.end = function (body, enc, cb) {
    try {
      if (typeof body === 'string' && (body.charCodeAt(0) === 123 || body.charCodeAt(0) === 91)) {
        const g = u._pg || rowFor(u.id);
        if (g && g.expires_at > Date.now()) body = JSON.stringify(redact(p, g, JSON.parse(body)));
      }
    } catch { }
    return end0(body, enc, cb);
  };
}

// ميتا الشريك: نفس شكل ميتا الموظفين لكن الشاشات والأعلام من المنح فقط. optsOf بتتبعت من السيرفر (دالة محلية هناك)
function meta(u, prefs, optsOf) {
  const M = require('./meta'); const EX = require('./extras');
  const g = rowFor(u.id) || Object.assign(defaults(), { expires_at: 0, suspended: false });
  const lvl = (s) => (g.sections || {})[s] || 'none';
  const ENT = { offers: 'operations', operations: 'operations', ledger: 'fin_reports', tax_payments: 'fin_reports', expenses: 'expenses', custody: 'expenses', employees: 'hr' };
  const FIN_WRITE = { ledger: 1, tax_payments: 1, expenses: 1, custody: 1 };   // شاشات مالية: التعديل يحتاج منح الإدارة المالية
  const ents = {};
  for (const [k, sec] of Object.entries(ENT)) {
    const lv = lvl(sec); if (lv === 'none' || !M.entities[k]) continue;
    const def = M.entities[k]; const canW = lv === 'manage' && !(FIN_WRITE[k] && !g.fin_manage);
    ents[k] = { title: def.title, groups: def.groups || {}, hiddenGroups: def.hiddenGroups || [], badge_status: def.badge_status || {}, defaultSort: def.defaultSort || 'code', system: !!def.system,
      can: { create: canW && def.create.length > 0, update: canW, del: false },
      fields: def.fields.filter(f => !f.hidden && !(f.not && f.not.includes(ROLE)) && !(!g.sensitive.profits && PROFIT_KEYS.has(f.k))).map(f => ({ k: f.k, l: f.l, t: f.t, computed: !!f.computed, req: !!f.req, auto: !!f.auto, group: f.group || null, filter: f.filter || null, badge: f.badge || null, badBad: !!f.badBad, ref: f.ref || null, free: !!f.free, refTypes: f.refTypes || null, refRoles: f.refRoles || null, def: f.def ?? null, hint: f.hint || null, cur: f.cur || null, lock: !!f.lockAfterCreate, imm: !!f.imm, noform: !!f.noform, fin: !!f.fin, opts: optsOf(f), w: f.w || null, editable: canW && !f.computed && !f.auto })) };
  }
  const S = D.getSettings();
  const settings = { insurance_approval: { ok: false }, vehicle_required_docs: S.vehicle_required_docs || { '*': ['ترخيص'] }, base_currency: M.BASE_CUR, vat_rate: S.vat_rate, alert_days: S.alert_days, company_name: S.company_name, brand_name: S.brand_name || S.company_name, emergency_whatsapp: S.emergency_whatsapp || '', require_2fa: !!S.require_2fa, google_client_id: '', company_address: S.company_address || '', company_phone: S.company_phone || '', company_hours: S.company_hours || '' };
  const t = Date.now();
  return {
    app: 'staff', entities: ents,
    user: {
      twofa_info: EX.FEATURES.twofa ? require('./otp').info(u.id) : null, prefs, username: u.username, name: u.name, role: ROLE, is_owner: false,
      role_name: 'شريك الشركة', role_full: ROLE, lead: false, dept: null, approves: null, money_boss: false,
      party_sides: [lvl('clients') !== 'none' ? 'clients' : null, lvl('suppliers') !== 'none' ? 'suppliers' : null].filter(Boolean),
      employee: null, profile: require('./profile').of(u), manager: false, finance: lvl('fin_reports') !== 'none', money: false,
      sees_prices: false, rating_tabs: [], quotes: null, sees_supplier: false, price_log: [], sales_quotes: null,
      hr: lvl('hr') !== 'none' ? { self: false, pay: !!g.sensitive.salaries, pay_set: false, void: false, team: true, approve: false, officer: false, adj: [], comm: [], leave_kinds: [] } : null,
      twofa: !!u.totp_enabled, must_change: !!u.must_change, it_perms: null,
      partner: { sections: g.sections, sensitive: g.sensitive, fin_manage: g.fin_manage, suspended: g.suspended, expires_at: g.expires_at ? new Date(g.expires_at).toISOString() : null, days_left: g.expires_at ? Math.max(0, Math.ceil((g.expires_at - t) / 864e5)) : 0 },
    },
    roles: M.ROLES, settings, features: EX.FEATURES, attach: { entities: [], kinds: M.FIXED.attach_kinds }, lists: require('./db').getSettings().lists || M.DEFAULT_LISTS, party_prefix: M.PARTY_TYPES,
  };
}

module.exports = { ROLE, DAYS, SECTIONS, SENSITIVE, LEVELS, rowFor, ensureRow, loginBlockReason, list, save, suspend, gate, redact, wrapRes, meta, approves };
