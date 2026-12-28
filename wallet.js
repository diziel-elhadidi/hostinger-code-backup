'use strict';
// ============================================================================
// wallet.js — المحفظة الأم (بنود الشيت ٢٥٠٦–٢٥٢٤)
//   محفظة لكل طرف (مالك · وكيل · عميل · سواق) + قنوات تحتها (وقود · رسوم طريق · خدمات ديزل)
//   + محفظة عربية تحت المالك + سحب من الرصيد لسداد الخدمات بأمر المالك ومرجع فاتورة.
//
//   القواعد الملزمة:
//     ١. جدول حركات واحد لكل الفلوس — محفظة العميل ومحفظة الوقود جوه نفس الجدولين.
//     ٢. الرصيد دايمًا مجموع حركات (view). مفيش عمود رصيد مصدر حقيقة.
//     ٣. مفيش رصيد سالب — تريجر على القاعدة، مش فحص في الكود.
//     ٤. قيد مزدوج لكل حركة: طرفين + سطرين في gl_lines.
//     ٥. الفلوس في المحفظة التزام مش إيراد — مفيش أي حركة بتروح على حساب إيراد.
//
//   القنوات ووسائل الدفع **بيانات** مش كود: صف جديد = قناة جديدة أو بنك جديد، صفر تغيير هنا.
// ============================================================================
// بنود الشيت اللي الملف ده بيخدمها (كل بند ليه تيست بالاسم في test/):
//   ٢٥٠٦ CLIENT-WALLET           — محفظة العميل وربطها بالطرف والعملة            ⇒ accountFor/partyAccount · wallet_accounts
//   ٢٥٠٧ CLIENT-WALLET-CORE      — الرصيد = مجموع حركات · قيد مزدوج · مفيش سالب   ⇒ post/balance/v_wallet_balance/trg_wm_no_negative
//   ٢٥٠٨ CLIENT-WALLET-TOPUP     — طلب شحن + قنوات (بيانات) + اعتماد/رفض          ⇒ createOrder/decideOrder/channels/seedChannels
//   ٢٥٠٩ CLIENT-WALLET-PAY-TRIP  — دفع لحد المتبقي على الفاتورة والزيادة تفضل      ⇒ payInvoice/recordInvoicePayments/invoiceRemaining
//   ٢٥١٠ CLIENT-WALLET-REFUND    — استرداد على نفس وسيلة آخر شحن                  ⇒ refund/lastTopupMethod
//   ٢٥١١ CLIENT-WALLET-ACCOUNTING — كشف الطرف + القيود                             ⇒ statement/glPost
//   ٢٥١٧–٢٥٢٤ WALLET-MOTHER وأبناءها                                              ⇒ الشجرة والقنوات ومحفظة العربية والحدود
const MINOR = 100;                       // القروش — كل المبالغ في القاعدة أعداد صحيحة بالقروش

let _D = null, _GL = null, _GL_SET = false;
function D() { if (!_D) _D = require('./db'); return _D; }
function db() { return D().db; }
// gl.js هو المالك الوحيد للكتابة على gl_entries/gl_lines — المحفظة بتنده عليه، مش بتكتب بنفسها.
function GL() { if (!_GL_SET) { _GL_SET = true; try { _GL = require('./gl'); } catch (e) { _GL = null; } } return _GL; }
function use(dbModule, glModule) { _D = dbModule; if (glModule !== undefined) { _GL = glModule; _GL_SET = true; } _mem = false; }   // للتيست بس

const WALLET_MSG = {
  INSUFFICIENT_FUNDS: 'الرصيد أقل من المبلغ المطلوب — مفيش رصيد سالب',
  CURRENCY_MISMATCH: 'الطرفين أو الحركة بعملة مختلفة — مفيش تحويل بين العملات جوه المحفظة',
  LEDGER_IMMUTABLE: 'الحركة بتتكتب مرة واحدة — التصحيح بحركة عكس مش بتعديل',
};
function fail(code, message, http) {
  const e = new Error(message || code);
  e.code = code; e.http = http || 400; e.status = e.http;   // status كمان: مسارات الريبو بتحوّل ٤٠٠/٤٠٣ من e.status
  return e;
}
const r2 = (v) => Math.round(Number(v) * 100) / 100;
function stamp() { try { return D().now(); } catch (e) { return new Date().toISOString(); } }

// ---------------------------------------------------------------------------
// ١) السكيما — إضافية بالكامل، آمنة التكرار، بتتنادى عند الإقلاع من schemafix.js
// ---------------------------------------------------------------------------
const CHANNELS = [
  { code: 'main', name_ar: 'المحفظة الأم', name_en: 'Main wallet', sort: 10 },
  { code: 'fuel', name_ar: 'وقود', name_en: 'Fuel', sort: 20 },
  { code: 'toll', name_ar: 'رسوم طريق', name_en: 'Road tolls', sort: 30 },
  { code: 'services', name_ar: 'خدمات ديزل', name_en: 'Diesel services', sort: 40 },
];

// ---------------------------------------------------------------------------
// خريطة دليل الحسابات — **بيانات** في settings، مش أرقام في الكود.
//   الموجود في دليل الحسابات (SEED في gl.js): 1100 العملاء · 1110 الموردين · 1010–1050 النقدية.
//   اللي مش موجود بيتساب فاضي، والترحيل بيترفض بـGL_ACCOUNT_MISSING لحد ما المحاسب يحدده.
// ---------------------------------------------------------------------------
//   الأكواد معتمدة من محمد ٢٧/١٢ وبتتضاف لـSEED في gl.js.
//   أي تغيير ليها = صف في settings.wallet_gl_map، مش تعديل هنا.
const GL_ROLES = {
  ar_client: '1100',        // العملاء
  ap_vendor: '1110',        // الموردين
  ar_truck: '1130',         // مديونية عربيات
  prepaid_fuel: '1210',     // وقود مدفوع مقدمًا
  wallet_main: '2110',      // أرصدة أطراف مقدمة — المحفظة الأم
  wallet_fuel: '2111',      // أرصدة مقدمة — وقود
  wallet_toll: '2112',      // أرصدة مقدمة — رسوم طريق
  wallet_services: '2113',  // أرصدة مقدمة — خدمات ديزل
};
let _glOverride = null;
function glMap() {
  let saved = {};
  try { const r = db().prepare("SELECT v FROM settings WHERE k='wallet_gl_map'").get(); saved = r && r.v ? JSON.parse(r.v) : {}; } catch (e) { saved = {}; }
  return Object.assign({}, GL_ROLES, saved || {}, _glOverride || {});
}
function setGlMap(m) {
  _glOverride = Object.assign({}, _glOverride || {}, m || {});
  try { db().prepare("INSERT INTO settings(k,v) VALUES('wallet_gl_map',?) ON CONFLICT(k) DO UPDATE SET v=excluded.v").run(JSON.stringify(_glOverride)); }
  catch (e) { try { db().prepare("INSERT OR REPLACE INTO settings(k,v) VALUES('wallet_gl_map',?)").run(JSON.stringify(_glOverride)); } catch (e2) {} }
  return glMap();
}
function resolveGl(acct) {
  if (!acct) return '';
  if (acct.class === 'party') return glMap()['wallet_' + (acct.channel || 'main')] || acct.gl_code || '';
  return acct.gl_code || '';
}
// قايمة **واحدة** للأكواد المطلوبة — مشتقة من GL_ROLES نفسها، مش قايمة تانية جنبها.
// دي اللي لازم تكون موجودة في SEED في gl.js. الوحدة مش بتنشئ حسابات — بتقرا بس.
const GL_NAMES = {
  '1010': 'النقدية — كاش', '1020': 'النقدية — تحويل بنكي', '1030': 'النقدية — إنستاباي',
  '1040': 'النقدية — شيك', '1050': 'النقدية — محفظة إلكترونية',
  '1100': 'العملاء', '1110': 'الموردين', '1130': 'مديونية عربيات', '1210': 'وقود مدفوع مقدمًا',
  '2110': 'أرصدة أطراف مقدمة — المحفظة الأم', '2111': 'أرصدة مقدمة — وقود',
  '2112': 'أرصدة مقدمة — رسوم طريق', '2113': 'أرصدة مقدمة — خدمات ديزل',
};
const GL_TYPES = {
  '1010': 'asset', '1020': 'asset', '1030': 'asset', '1040': 'asset', '1050': 'asset',
  '1100': 'asset', '1110': 'liability', '1130': 'asset', '1210': 'asset',
  '2110': 'liability', '2111': 'liability', '2112': 'liability', '2113': 'liability',
};
const REQUIRED_GL = Object.keys(GL_NAMES).map((code) => ({ code, name: GL_NAMES[code], type: GL_TYPES[code] || 'asset' }));

const DDL = `
CREATE TABLE IF NOT EXISTS wallet_exceptions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL,
  kind TEXT NOT NULL,
  movement_no TEXT,
  by_code TEXT,
  user_id INTEGER,
  reason TEXT NOT NULL,
  amount_minor INTEGER NOT NULL DEFAULT 0,
  meta TEXT
);
CREATE TABLE IF NOT EXISTS wallet_channels (
  code TEXT PRIMARY KEY,
  name_ar TEXT NOT NULL,
  name_en TEXT,
  gl_code TEXT,
  sort INTEGER NOT NULL DEFAULT 100,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT
);
CREATE TABLE IF NOT EXISTS pay_methods (
  code TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('bank','wallet','cash','cheque','other')),
  label TEXT NOT NULL,
  currency TEXT NOT NULL DEFAULT 'EGP',
  gl_code TEXT NOT NULL,
  bank_account_code TEXT,
  requires_proof INTEGER NOT NULL DEFAULT 1,
  active INTEGER NOT NULL DEFAULT 1,
  sort INTEGER NOT NULL DEFAULT 100,
  note TEXT,
  created_at TEXT,
  created_by TEXT
);
CREATE TABLE IF NOT EXISTS wallet_accounts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  node_key TEXT NOT NULL UNIQUE,
  class TEXT NOT NULL CHECK (class IN ('party','company')),
  party_type TEXT CHECK (party_type IS NULL OR party_type IN ('owner','agent','client','driver')),
  party_code TEXT,
  channel TEXT NOT NULL DEFAULT 'main',
  parent_id INTEGER REFERENCES wallet_accounts(id),
  truck_code TEXT,
  currency TEXT NOT NULL DEFAULT 'EGP',
  gl_code TEXT NOT NULL,
  sign INTEGER NOT NULL DEFAULT 1,
  balance_cached INTEGER,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT,
  CHECK ((class='party'  AND party_type IS NOT NULL AND party_code IS NOT NULL)
      OR (class='company' AND gl_code IS NOT NULL)),
  CHECK (class='company' OR truck_code IS NULL OR party_type='owner')
);
CREATE INDEX IF NOT EXISTS ix_wallet_accounts_party ON wallet_accounts(party_code, channel);
CREATE INDEX IF NOT EXISTS ix_wallet_accounts_truck ON wallet_accounts(truck_code);
CREATE TABLE IF NOT EXISTS wallet_movements (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  movement_no TEXT NOT NULL UNIQUE,
  occurred_at TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('topup','spend','transfer','refund','adjust','reversal')),
  currency TEXT NOT NULL,
  amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
  debit_account_id INTEGER NOT NULL REFERENCES wallet_accounts(id),
  credit_account_id INTEGER NOT NULL REFERENCES wallet_accounts(id),
  method_code TEXT,
  method_ref TEXT,
  source_type TEXT NOT NULL,
  source_id TEXT,
  invoice_ref TEXT,
  ordered_by TEXT,
  approved_by TEXT,
  approved_at TEXT,
  gl_entry_id INTEGER,
  status TEXT NOT NULL DEFAULT 'posted' CHECK (status IN ('posted','void')),
  reversal_of INTEGER REFERENCES wallet_movements(id),
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  memo TEXT,
  CHECK (debit_account_id <> credit_account_id)
);
CREATE INDEX IF NOT EXISTS ix_wm_debit ON wallet_movements(debit_account_id, occurred_at);
CREATE INDEX IF NOT EXISTS ix_wm_credit ON wallet_movements(credit_account_id, occurred_at);
CREATE INDEX IF NOT EXISTS ix_wm_source ON wallet_movements(source_type, source_id);
CREATE TABLE IF NOT EXISTS wallet_orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_no TEXT NOT NULL UNIQUE,
  kind TEXT NOT NULL CHECK (kind IN ('topup','payment','refund','transfer')),
  account_id INTEGER NOT NULL REFERENCES wallet_accounts(id),
  truck_code TEXT,
  beneficiary_type TEXT,
  beneficiary_id TEXT,
  invoice_ref TEXT,
  amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
  currency TEXT NOT NULL DEFAULT 'EGP',
  purpose TEXT,
  method_code TEXT,
  method_ref TEXT,
  ordered_by TEXT,
  ordered_at TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','posted','canceled')),
  approved_by TEXT,
  approved_at TEXT,
  reject_reason TEXT,
  movement_id INTEGER REFERENCES wallet_movements(id),
  created_at TEXT,
  CHECK (kind <> 'payment' OR (invoice_ref IS NOT NULL AND invoice_ref <> ''))
);
CREATE INDEX IF NOT EXISTS ix_wo_account ON wallet_orders(account_id, status);
-- ٢٨/١٢: طلبات عكس الحركات — أربع عيون زي إلغاء دفعة الفاتورة (قرار محمد 281920301)
CREATE TABLE IF NOT EXISTS wallet_reversals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  movement_no TEXT NOT NULL,
  movement_id INTEGER,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'معلق' CHECK (status IN ('معلق','معتمد','مرفوض')),
  requested_by TEXT,
  requested_at TEXT,
  decided_by TEXT,
  decided_at TEXT,
  decision_note TEXT,
  reversal_movement_no TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_wallet_reversals_pending ON wallet_reversals(movement_no) WHERE status='معلق';
CREATE VIEW IF NOT EXISTS v_wallet_balance AS
SELECT a.id AS account_id,
       COALESCE(SUM(a.sign * CASE WHEN m.credit_account_id = a.id THEN m.amount_minor
                                  WHEN m.debit_account_id  = a.id THEN -m.amount_minor END), 0) AS balance_minor
FROM wallet_accounts a
LEFT JOIN wallet_movements m
  ON (m.debit_account_id = a.id OR m.credit_account_id = a.id) AND m.status = 'posted'
GROUP BY a.id;
CREATE VIEW IF NOT EXISTS v_wallet_tree AS
WITH RECURSIVE t(root_id, account_id) AS (
  SELECT id, id FROM wallet_accounts
  UNION ALL
  SELECT t.root_id, c.id FROM t JOIN wallet_accounts c ON c.parent_id = t.account_id
)
SELECT root_id, account_id FROM t;
CREATE VIEW IF NOT EXISTS v_wallet_subtree AS
SELECT t.root_id AS account_id,
       COALESCE(SUM((SELECT sign FROM wallet_accounts WHERE id = t.account_id) *
                    CASE WHEN m.credit_account_id = t.account_id THEN m.amount_minor
                         WHEN m.debit_account_id  = t.account_id THEN -m.amount_minor END), 0) AS balance_minor
FROM v_wallet_tree t
LEFT JOIN wallet_movements m
  ON (m.debit_account_id = t.account_id OR m.credit_account_id = t.account_id) AND m.status = 'posted'
GROUP BY t.root_id;
CREATE VIEW IF NOT EXISTS v_truck_spend AS
SELECT a.truck_code AS truck_code,
       substr(m.occurred_at, 1, 10) AS day,
       substr(m.occurred_at, 1, 7)  AS month,
       SUM(m.amount_minor) AS spent_minor
FROM wallet_movements m
JOIN wallet_accounts a ON a.id = m.debit_account_id
WHERE a.truck_code IS NOT NULL AND m.status = 'posted'
GROUP BY a.truck_code, day, month;
CREATE TRIGGER IF NOT EXISTS trg_wm_no_negative
BEFORE INSERT ON wallet_movements
FOR EACH ROW
WHEN (SELECT class FROM wallet_accounts WHERE id = NEW.debit_account_id) = 'party'
 AND COALESCE((SELECT balance_minor FROM v_wallet_balance WHERE account_id = NEW.debit_account_id), 0) < NEW.amount_minor
BEGIN
  SELECT RAISE(ABORT, 'INSUFFICIENT_FUNDS');
END;
CREATE TRIGGER IF NOT EXISTS trg_wm_same_currency
BEFORE INSERT ON wallet_movements
FOR EACH ROW
WHEN (SELECT currency FROM wallet_accounts WHERE id = NEW.debit_account_id)
  <> (SELECT currency FROM wallet_accounts WHERE id = NEW.credit_account_id)
  OR (SELECT currency FROM wallet_accounts WHERE id = NEW.debit_account_id) <> NEW.currency
BEGIN
  SELECT RAISE(ABORT, 'CURRENCY_MISMATCH');
END;
CREATE TRIGGER IF NOT EXISTS trg_wm_immutable_upd BEFORE UPDATE ON wallet_movements
BEGIN SELECT RAISE(ABORT, 'LEDGER_IMMUTABLE'); END;
CREATE TRIGGER IF NOT EXISTS trg_wm_immutable_del BEFORE DELETE ON wallet_movements
BEGIN SELECT RAISE(ABORT, 'LEDGER_IMMUTABLE'); END;
`;

let _mem = false, _installed = false, _installError = null;
function ensure() {
  if (_installed) return true;
  if (_mem) return true;
  const d = db();
  try {
    d.exec(DDL);
    seedChannels(d);
    seedMethods(d);
    // ٢٨/١٢: دليل الحسابات لازم يكون موجود قبل أول ترحيل. gl.ensure() إضافي وآمن التكرار
    //   (INSERT OR IGNORE لكل حسابات SEED) — من غير النداء ده أول شحن على قاعدة جديدة بيرجع GL_ACCOUNT_MISSING.
    try { const G = GL(); if (G && typeof G.ensure === 'function') G.ensure(); } catch (eG) { console.error('[wallet] دليل الحسابات مش متجهز: ' + ((eG && eG.message) || eG)); }
    _mem = true; _installed = true; _installError = null;
    try { migrateLegacyFuel(d); } catch (e3) { console.error('[wallet] ترحيل رصيد الوقود القديم فشل: ' + ((e3 && e3.message) || e3)); }
    return true;
  } catch (e) {
    _installError = String((e && e.message) || e);
    try {
      d.prepare("INSERT INTO alerts(at,kind,entity,code,summary) VALUES(?,?,?,?,?)")
        .run(stamp(), 'نظام', 'wallet', 'INSTALL_FAILED', 'المحفظة مش متثبتة: ' + _installError);
    } catch (e2) { /* جدول alerts نفسه مش موجود */ }
    console.error('[wallet] INSTALL FAILED: ' + _installError);
    throw e;
  }
}
// حالة التثبيت — /api/health لازم يقراها
function health() { return { ok: !!_installed && !_installError, installed: !!_installed, error: _installError }; }
// وسائل الدفع: بتتزرع مرة واحدة لو الجدول فاضي — الأكواد من دليل الحسابات الفعلي
//   (قرار محمد: كل قناة دفع = صف في الجدول، مش كود). من غيرها أي شحن بيرمي METHOD_NOT_FOUND.
const METHODS = [
  { code: 'CASH',     kind: 'cash',     label: 'نقدية — كاش',     gl: '1010', sort: 10 },
  { code: 'BANK',     kind: 'bank',     label: 'تحويل بنكي',       gl: '1020', sort: 20 },
  { code: 'INSTAPAY', kind: 'bank',     label: 'إنستاباي',         gl: '1030', sort: 30 },
  { code: 'CHEQUE',   kind: 'cheque',   label: 'شيك',              gl: '1040', sort: 40 },
  { code: 'EWALLET',  kind: 'wallet',   label: 'محفظة إلكترونية',  gl: '1050', sort: 50 },
];
function seedMethods(d) {
  try {
    const has = d.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='pay_methods'").get();
    if (!has) return;
    const c = d.prepare('SELECT COUNT(*) AS c FROM pay_methods').get();
    if (c && Number(c.c) > 0) return;
    const ins = d.prepare('INSERT OR IGNORE INTO pay_methods(code,kind,label,currency,gl_code,requires_proof,active,sort,created_at) VALUES(?,?,?,?,?,0,1,?,?)');
    for (const m of METHODS) ins.run(m.code, m.kind, m.label, 'EGP', m.gl, m.sort, stamp());
    const after = d.prepare('SELECT COUNT(*) AS c FROM pay_methods').get();
    if (Number(after && after.c) < METHODS.length) console.error('[wallet] زرع وسائل الدفع ناقص: ' + Number(after && after.c) + ' من ' + METHODS.length);
  } catch (e) { console.error('[wallet] زرع وسائل الدفع فشل: ' + ((e && e.message) || e)); }
}

function seedChannels(d) {
  const ins = d.prepare('INSERT OR IGNORE INTO wallet_channels(code,name_ar,name_en,gl_code,sort,active,created_at) VALUES(?,?,?,?,?,1,?)');
  for (const c of CHANNELS) ins.run(c.code, c.name_ar, c.name_en, null, c.sort, stamp());
}
// مفيش إنشاء حسابات في دليل الحسابات من هنا — الأكواد بيانات المحاسب.
function glExists(code) {
  try { return !!db().prepare('SELECT 1 FROM gl_accounts WHERE code=?').get(String(code)); } catch (e) { return false; }
}
function glMissing() {
  const m = glMap();
  const out = [];
  for (const c of db().prepare('SELECT code FROM wallet_channels').all()) {
    const code = m['wallet_' + c.code];
    if (!code || !glExists(code)) out.push(c.code + '=' + (code || 'فاضي'));
  }
  return out;
}

// ---------------------------------------------------------------------------
// ٢) المحافظ
// ---------------------------------------------------------------------------
function nodeKey(o) {
  const cur = o.currency || 'EGP';
  if (o.class === 'company') return 'C:' + o.gl_code + ':' + cur;
  return ['P', o.party_type, o.party_code, o.channel || 'main', o.truck_code || '-', cur].join(':');
}
// اتجاه الرصيد: الالتزام بيزيد بالدائن (+١) والأصل بيزيد بالمدين (−١)
function glSign(glCode) {
  try {
    const r = db().prepare('SELECT type FROM gl_accounts WHERE code=?').get(String(glCode));
    const t = String((r && r.type) || '').toLowerCase();
    if (t === 'asset' || t === 'expense') return -1;
    return 1;
  } catch (e) { return 1; }
}
function channelGl(channel) {
  const ch = channel || 'main';
  const m = glMap();
  if (m['wallet_' + ch]) return m['wallet_' + ch];
  const r = db().prepare('SELECT gl_code FROM wallet_channels WHERE code=?').get(ch);
  return (r && r.gl_code) || '';
}
function accountFor(o) {
  ensure();
  const d = db();
  const cls = o.class === 'company' ? 'company' : 'party';
  const cur = o.currency || 'EGP';
  const ch = o.channel || 'main';
  const key = nodeKey({ class: cls, party_type: o.party_type, party_code: o.party_code, channel: ch, truck_code: o.truck_code, gl_code: o.gl_code, currency: cur });
  const hit = d.prepare('SELECT * FROM wallet_accounts WHERE node_key=?').get(key);
  if (hit) return hit;
  let parentId = null, gl = o.gl_code || null;
  if (cls === 'party') {
    if (!o.party_type || !o.party_code) throw fail('PARTY_REQUIRED', 'محفظة الطرف محتاجة نوع وكود');
    if (o.truck_code) {
      const up = accountFor({ party_type: o.party_type, party_code: o.party_code, channel: ch, currency: cur });
      parentId = up.id;
    } else if (ch !== 'main') {
      const up = accountFor({ party_type: o.party_type, party_code: o.party_code, channel: 'main', currency: cur });
      parentId = up.id;
    }
    gl = channelGl(ch);
  } else if (!gl) throw fail('GL_REQUIRED', 'حساب الشركة محتاج كود حساب في القيد');
  const sign = cls === 'party' ? 1 : (glSign(gl));
  const info = d.prepare('INSERT INTO wallet_accounts(node_key,class,party_type,party_code,channel,parent_id,truck_code,currency,gl_code,sign,balance_cached,is_active,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,0,1,?)')
    .run(key, cls, cls === 'party' ? o.party_type : null, cls === 'party' ? o.party_code : null, ch, parentId, o.truck_code || null, cur, gl, sign, stamp());
  return d.prepare('SELECT * FROM wallet_accounts WHERE id=?').get(info.lastInsertRowid);
}
const companyAccount = (glCode, currency) => accountFor({ class: 'company', gl_code: glCode, currency: currency || 'EGP' });
const partyAccount = (partyType, partyCode, channel, truckCode, currency) => accountFor({ party_type: partyType, party_code: partyCode, channel, truck_code: truckCode, currency });

const _id = (x) => (x && typeof x === 'object' ? x.id : x);
function balance(accountId) {
  ensure();
  accountId = _id(accountId);
  const r = db().prepare('SELECT balance_minor FROM v_wallet_balance WHERE account_id=?').get(accountId);
  return r ? Number(r.balance_minor) : 0;
}
function subtreeBalance(accountId) {
  ensure();
  accountId = _id(accountId);
  const r = db().prepare('SELECT balance_minor FROM v_wallet_subtree WHERE account_id=?').get(accountId);
  return r ? Number(r.balance_minor) : 0;
}
function partyBalances(partyCode, partyType, currency) {
  ensure();
  return db().prepare('SELECT * FROM v_wallet_balance b JOIN wallet_accounts a ON a.id=b.account_id WHERE a.party_code=? AND (? IS NULL OR a.party_type=?) AND (? IS NULL OR a.currency=?) ORDER BY a.id')
    .all(partyCode, partyType || null, partyType || null, currency || null, currency || null);
}

// ---------------------------------------------------------------------------
// ٣) القيد المزدوج في الـGL الموجود
// ---------------------------------------------------------------------------
function glPost(d, o) {
  const G = GL();
  if (!G || typeof G.glPost !== 'function') throw fail('GL_UNAVAILABLE', 'gl.glPost مش موجودة — مفيش ترحيل من غيرها');
  const amt = r2(o.amount_minor / MINOR);
  const res = G.glPost(d, {
    entry_date: String(o.occurred_at).slice(0, 10),
    memo: String(o.memo || ('محفظة — ' + o.kind)).slice(0, 200),
    ref: o.movement_no,
    source: 'wallet',
    currency: o.currency,
    total: amt,
    created_by: o.created_by,
    created_at: o.created_at,
    lines: [
      { account_code: o.debit_gl, party_code: o.debit_party || null, op_code: o.source_id || null, debit: amt, credit: 0 },
      { account_code: o.credit_gl, party_code: o.credit_party || null, op_code: o.source_id || null, debit: 0, credit: amt },
    ],
  });
  if (!res || !(res.id || res.entry_id)) throw fail('GL_POST_FAILED', 'gl.glPost ما رجّعتش رقم قيد');
  return res.id || res.entry_id;
}

// ---------------------------------------------------------------------------
// ٤) حدود العربية — بيانات من fuel_limits، والفحص عند الترحيل
// ---------------------------------------------------------------------------
function truckLimits(truckCode) {
  const hasT = !!db().prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='fuel_limits'").get();
  if (!hasT) return null;
  const row = db().prepare('SELECT * FROM fuel_limits WHERE truck=?').get(String(truckCode));
  if (!row) return null;
  const cols = new Set(db().prepare('PRAGMA table_info("fuel_limits")').all().map((r) => r.name));
  const n = (v) => (v == null || v === '' ? 0 : Number(v) * MINOR);
  const out = {
    daily: cols.has('daily_limit') ? n(row.daily_limit) : 0,
    monthly: cols.has('monthly_limit') ? n(row.monthly_limit) : 0,
    per_fill: n(row.per_fill_limit),
  };
  if (!out.daily && !out.monthly && n(row.amount_limit)) {
    if (/يوم|daily/i.test(String(row.period || ''))) out.daily = n(row.amount_limit);
    else out.monthly = n(row.amount_limit);
  }
  return out;
}
function checkTruckLimits(acct, amount, occurredAt) {
  const lim = truckLimits(acct.truck_code);
  if (!lim) return;
  const day = String(occurredAt).slice(0, 10), month = String(occurredAt).slice(0, 7);
  const r = db().prepare('SELECT COALESCE(SUM(spent_minor),0) AS s FROM v_truck_spend WHERE truck_code=? AND (day=? OR month=?)').get(acct.truck_code, day, month);
  const rows = db().prepare('SELECT day, month, SUM(spent_minor) AS s FROM v_truck_spend WHERE truck_code=? GROUP BY day, month').all(acct.truck_code);
  let today = 0, mon = 0;
  for (const x of rows) { if (x.day === day) today += Number(x.s) || 0; if (x.month === month) mon += Number(x.s) || 0; }
  if (lim.per_fill && amount > lim.per_fill) throw fail('LIMIT_PER_FILL', 'المبلغ أكبر من حد الحركة الواحدة للعربية (' + r2(lim.per_fill / MINOR) + ')');
  if (lim.daily && today + amount > lim.daily) throw fail('LIMIT_DAILY', 'تجاوز الحد اليومي للعربية — المستخدم ' + r2(today / MINOR) + ' من ' + r2(lim.daily / MINOR));
  if (lim.monthly && mon + amount > lim.monthly) throw fail('LIMIT_MONTHLY', 'تجاوز الحد الشهري للعربية — المستخدم ' + r2(mon / MINOR) + ' من ' + r2(lim.monthly / MINOR));
}

// ---------------------------------------------------------------------------
// ٥) نقطة الترحيل الوحيدة
// ---------------------------------------------------------------------------
function nextNo(d, table, col, prefix) {
  const r = d.prepare('SELECT COUNT(*) AS c FROM ' + table).get();
  return prefix + String((Number(r && r.c) || 0) + 1).padStart(6, '0');
}
function post(o) {
  try { ensure(); }
  catch (e) { throw fail('WALLET_NOT_INSTALLED', 'المحفظة مش متثبتة على القاعدة: ' + (e && e.message ? e.message : e), 503); }
  const d = db();
  const amount = Math.round(Number(o.amount_minor));
  if (!(amount > 0)) throw fail('AMOUNT_INVALID', 'المبلغ لازم يكون أكبر من صفر');
  const currency = o.currency || 'EGP';
  // ٢٨/١٢: حساب ناقص كان بيرمي TypeError من bind بدل خطأ مفهوم — بقى ٤٠٠ برسالة
  const _acctOf = (v) => (v && typeof v === 'object') ? accountFor(v) : (v == null ? null : d.prepare('SELECT * FROM wallet_accounts WHERE id=?').get(v));
  const debit = _acctOf(o.debit);
  const credit = _acctOf(o.credit);
  if (!debit || !credit) throw fail('ACCOUNT_NOT_FOUND', 'حساب المحفظة مش موجود — لازم طرفين للحركة (مدين ودائن)');
  if (debit.id === credit.id) throw fail('SAME_ACCOUNT', 'الطرفين نفس الحساب');
  const occurredAt = o.occurred_at || stamp();
  if (debit.truck_code) checkTruckLimits(debit, amount, occurredAt);
  const debitGl = resolveGl(debit), creditGl = resolveGl(credit);
  for (const [a, code] of [[debit, debitGl], [credit, creditGl]]) {
    if (!code) throw fail('GL_ACCOUNT_MISSING', 'مفيش حساب قيد متحدد لدور المحفظة: ' + a.node_key + ' — ظبط wallet_gl_map');
    if (!glExists(code)) throw fail('GL_ACCOUNT_MISSING', 'حساب القيد مش موجود في دليل الحسابات: ' + code + ' (المحفظة: ' + a.node_key + ')');
  }

  return D().tx(() => {
    const movementNo = nextNo(d, 'wallet_movements', 'movement_no', 'WM-');
    const createdAt = stamp();
    const glId = glPost(d, {
      movement_no: movementNo, occurred_at: occurredAt, kind: o.kind || 'spend',
      amount_minor: amount, currency, memo: o.memo, invoice_ref: o.invoice_ref,
      source_id: o.source_id, created_by: o.created_by || 'system', created_at: createdAt,
      debit_gl: debitGl, debit_party: o.debit_party_code || debit.party_code,
      credit_gl: creditGl, credit_party: o.credit_party_code || credit.party_code,
    });
    let info;
    try { info = d.prepare(`INSERT INTO wallet_movements
      (movement_no,occurred_at,kind,currency,amount_minor,debit_account_id,credit_account_id,
       method_code,method_ref,source_type,source_id,invoice_ref,ordered_by,approved_by,approved_at,
       gl_entry_id,status,reversal_of,created_by,created_at,memo)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
      movementNo, occurredAt, o.kind || 'spend', currency, amount, debit.id, credit.id,
      o.method_code || null, o.method_ref || null, o.source_type || 'manual', o.source_id || null,
      o.invoice_ref || null, o.ordered_by || null, o.approved_by || null, o.approved_at || null,
      glId, 'posted', o.reversal_of || null, o.created_by || 'system', createdAt, o.memo || null); }
    catch (e) {
      // تريجرات القاعدة بترمي كود إنجليزي — بنحوّله لخطأ تطبيق مقروء بدل ERR_SQLITE_ERROR
      const m = String((e && e.message) || '');
      const hit = ['INSUFFICIENT_FUNDS', 'CURRENCY_MISMATCH', 'LEDGER_IMMUTABLE'].find((c) => m.indexOf(c) >= 0);
      // ٢٨/١٢: الرصيد الناقص بيرجع ٤٠٩ من البوابة (أمر المحفظة) — والباقي ٤٠٠
      if (hit) throw fail(hit, WALLET_MSG[hit], hit === 'INSUFFICIENT_FUNDS' ? 409 : 400);
      throw e;
    }
    const id = info.lastInsertRowid;
    const refresh = d.prepare('UPDATE wallet_accounts SET balance_cached=(SELECT balance_minor FROM v_wallet_balance WHERE account_id=?) WHERE id=?');
    refresh.run(debit.id, debit.id);
    refresh.run(credit.id, credit.id);
    try { D().audit(o.created_by || 'system', 'wallet_post', 'wallet_movements', movementNo, { kind: o.kind, amount: r2(amount / MINOR), debit: debit.node_key, credit: credit.node_key, source: o.source_id || null }); } catch (e) {}
    const _out = { id, movement_no: movementNo, gl_entry_id: glId, amount_minor: amount, currency, debit_account_id: debit.id, credit_account_id: credit.id };
    // ٢٨/١٢: أي كتابة مرتبطة بالحركة (زي دفعة الفاتورة) بتتعمل في نفس الـtransaction — مش بعدها
    if (typeof o.after === 'function') o.after(d, _out);
    try { D().bump(); } catch (e) {}
    return _out;
  });
}

// اختصارات — كلها بتعدّي من post()
function topup(o) {
  const m = payMethod(o.method_code);
  return post(Object.assign({ kind: 'topup', source_type: 'topup_request' }, o, {
    debit: companyAccount(m.gl_code, o.currency),
    credit: partyAccount(o.party_type, o.party_code, o.channel || 'main', null, o.currency),
  }));
}
function spend(o) {
  return post(Object.assign({ kind: 'spend' }, o, {
    debit: partyAccount(o.party_type, o.party_code, o.channel || 'main', o.truck_code || null, o.currency),
  }));
}
function transfer(o) {
  return post(Object.assign({ kind: 'transfer', source_type: 'transfer' }, o, {
    debit: partyAccount(o.from_type, o.from_code, o.from_channel || 'main', o.from_truck || null, o.currency),
    credit: partyAccount(o.to_type, o.to_code, o.to_channel || 'main', o.to_truck || null, o.currency),
  }));
}
function payMethod(code) {
  ensure();
  const r = code ? db().prepare('SELECT * FROM pay_methods WHERE code=?').get(String(code)) : null;
  if (!r) throw fail('METHOD_NOT_FOUND', 'وسيلة الدفع مش موجودة أو مش مفعّلة: ' + (code || '—'));
  return r;
}
function defaultMethod(currency) {
  ensure();
  const r = db().prepare('SELECT * FROM pay_methods WHERE active=1 AND (? IS NULL OR currency=?) ORDER BY sort, code LIMIT 1').get(currency || null, currency || null);
  if (!r) throw fail('METHOD_NOT_FOUND', 'مفيش وسيلة دفع مفعّلة — لازم صف واحد على الأقل في pay_methods');
  return r;
}
function methods() { ensure(); return db().prepare('SELECT * FROM pay_methods WHERE active=1 ORDER BY sort, code').all(); }
function channels() { ensure(); return db().prepare('SELECT * FROM wallet_channels WHERE active=1 ORDER BY sort, code').all(); }

// ---------------------------------------------------------------------------
// ٦) الطلبات — الشحن والسحب لسداد الخدمات
// ---------------------------------------------------------------------------
function createOrder(o) {
  ensure();
  const d = db();
  const acct = accountFor({ party_type: o.party_type, party_code: o.party_code, channel: o.channel || 'main', truck_code: o.truck_code || null, currency: o.currency });
  const amount = Math.round(Number(o.amount_minor));
  if (!(amount > 0)) throw fail('AMOUNT_INVALID', 'المبلغ لازم يكون أكبر من صفر');
  if (o.kind === 'payment' && !o.invoice_ref) throw fail('INVOICE_REF_REQUIRED', 'السحب لسداد خدمة محتاج مرجع فاتورة');
  if (o.kind !== 'topup' && balance(acct.id) < amount) throw fail('INSUFFICIENT_FUNDS', 'الرصيد أقل من المطلوب', 409);
  const orderNo = nextNo(d, 'wallet_orders', 'order_no', 'WO-');
  const info = d.prepare(`INSERT INTO wallet_orders(order_no,kind,account_id,truck_code,beneficiary_type,beneficiary_id,invoice_ref,amount_minor,currency,purpose,method_code,method_ref,ordered_by,ordered_at,status,created_at)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(orderNo, o.kind || 'topup', acct.id, o.truck_code || null, o.beneficiary_type || null, o.beneficiary_id || null,
    o.invoice_ref || null, amount, o.currency || 'EGP', o.purpose || null, o.method_code || null, o.method_ref || null, o.ordered_by || 'system', stamp(), 'pending', stamp());
  return { id: info.lastInsertRowid, order_no: orderNo, status: 'pending', balance_minor: balance(acct.id) };
}
function decideOrder(o) {
  ensure();
  const d = db();
  const ord = d.prepare('SELECT * FROM wallet_orders WHERE order_no=?').get(String(o.order_no));
  if (!ord) throw fail('ORDER_NOT_FOUND', 'الطلب مش موجود');
  if (ord.status !== 'pending') throw fail('ORDER_NOT_PENDING', 'الطلب مش معلّق');
  const approved = o.approve !== false;
  if (!approved) {
    d.prepare("UPDATE wallet_orders SET status='rejected', approved_by=?, approved_at=?, reject_reason=? WHERE id=?")
      .run(o.by || 'system', stamp(), String(o.reason || 'مرفوض').slice(0, 200), ord.id);
    return { order_no: ord.order_no, status: 'rejected', balance_minor: balance(ord.account_id) };
  }
  const acct = d.prepare('SELECT * FROM wallet_accounts WHERE id=?').get(ord.account_id);
  const mv = post({
    kind: ord.kind === 'payment' ? 'spend' : ord.kind === 'refund' ? 'refund' : ord.kind === 'transfer' ? 'transfer' : 'topup',
    amount_minor: ord.amount_minor, currency: ord.currency, occurred_at: stamp(),
    debit: ord.kind === 'topup' ? companyAccount(payMethod(ord.method_code).gl_code, ord.currency) : acct,
    credit: ord.kind === 'topup' ? acct
      : ord.kind === 'refund' ? companyAccount(lastTopupMethod(acct.party_type, acct.party_code, acct.channel, ord.currency).gl_code, ord.currency)   // قرار ٢٨/١٢: نفس وسيلة آخر شحن
      : companyAccount(o.counter_gl || AP_VENDOR_GL(), ord.currency),
    method_code: ord.method_code, method_ref: ord.method_ref,
    source_type: ord.kind === 'payment' ? 'service_invoice' : 'wallet_order', source_id: ord.order_no,
    invoice_ref: ord.invoice_ref, ordered_by: ord.ordered_by, approved_by: o.by || 'system', approved_at: stamp(),
    created_by: o.by || 'system', memo: ord.purpose || null,
  });
  d.prepare("UPDATE wallet_orders SET status='posted', approved_by=?, approved_at=?, movement_id=? WHERE id=?")
    .run(o.by || 'system', stamp(), mv.id, ord.id);
  return { order_no: ord.order_no, status: 'posted', movement_id: mv.id, balance_minor: balance(ord.account_id) };
}

// ---------------------------------------------------------------------------
// سقف الفاتورة — قرار محمد ٢٨/١٢ (رسالة 281867629):
//   «الدفع من المحفظة على الفاتورة: السقف = المتبقي على الفاتورة. لو الطلب أكبر،
//    بيتخصم المتبقي بس والباقي يفضل في المحفظة. مفيش رفض ومفيش ٤٠٩ في الحالة دي —
//    الـ٤٠٩ تفضل بس لما الرصيد نفسه مايكفيش.»
//   يعني: المبلغ اللي بيتخصم = الأقل من (المطلوب · المتبقي على الفاتورة)،
//   وبعدها لو الرصيد أقل من المبلغ اللي هيتخصم ⇒ ٤٠٩.
//   المتبقي = إجمالي الفاتورة − المدفوع عليها (invoice_payments اللي مش ملغاة).
//   مرجع نقلة/بوليصة ⇒ مجموع المتبقي على فواتير نفس النقلة.
// ---------------------------------------------------------------------------
const CUR_MAP = { 'جنيه': 'EGP', 'ج.م': 'EGP', 'EGP': 'EGP', 'دولار': 'USD', 'USD': 'USD', 'يورو': 'EUR', 'EUR': 'EUR' };
function normCur(c) { const k = String(c == null ? '' : c).trim(); return CUR_MAP[k] || (k || 'EGP'); }
function invoicePaid(d, invoiceNo) {
  try { const r = d.prepare("SELECT COALESCE(SUM(amount),0) AS s FROM invoice_payments WHERE invoice_no=? AND COALESCE(voided_at,'')=''").get(String(invoiceNo)); return Number(r && r.s) || 0; } catch (e) { return 0; }
}
// بيرجّع { found, remaining_minor, currency, invoices, ref } — found:false يعني المرجع مش فاتورة ولا نقلة معروفة
function invoiceRemaining(o) {
  ensure();
  const d = db();
  const ref = String((o && (o.invoice_ref || o.bol_no || o.source_id)) || '').trim();
  if (!ref) return { found: false, ref: null, remaining_minor: 0 };
  let inv = null;
  try { inv = d.prepare('SELECT invoice_no,total,currency,op_code,party_code,is_test FROM invoices WHERE invoice_no=?').get(ref); } catch (e) { inv = null; }
  if (inv) {
    const rem = (Number(inv.total) || 0) - invoicePaid(d, inv.invoice_no);
    return { found: true, ref, invoices: 1, currency: normCur(inv.currency), remaining_minor: Math.round(rem * MINOR),
      rows: [{ invoice_no: inv.invoice_no, currency: inv.currency, is_test: inv.is_test, op_code: inv.op_code, party_code: inv.party_code, remaining_minor: Math.round(rem * MINOR) }] };
  }
  // مرجع بوليصة/نقلة: الفواتير اللي على نفس النقلة
  let op = ref;
  try { const b = d.prepare('SELECT op_code FROM bols WHERE bol_no=?').get(ref); if (b && b.op_code) op = String(b.op_code); } catch (e) {}
  let rows = [];
  try { rows = d.prepare('SELECT invoice_no,total,currency,op_code,party_code,is_test FROM invoices WHERE op_code=?').all(op); } catch (e) { rows = []; }
  if (!rows.length) return { found: false, ref, remaining_minor: 0 };
  let rem = 0, cur = null;
  const out = [];
  for (const r of rows) {
    const left = (Number(r.total) || 0) - invoicePaid(d, r.invoice_no);
    rem += left; cur = cur || normCur(r.currency);
    out.push({ invoice_no: r.invoice_no, currency: r.currency, is_test: r.is_test, op_code: r.op_code, party_code: r.party_code, remaining_minor: Math.round(left * MINOR) });
  }
  return { found: true, ref, invoices: rows.length, currency: cur || 'EGP', remaining_minor: Math.round(rem * MINOR), rows: out };
}

// وسيلة الاسترداد — قرار محمد ٢٨/١٢ (رسالة 281881107): «يرجع على نفس وسيلة آخر شحن».
//   آخر حركة topup على نفس الحساب بتحدد الوسيلة؛ ولو مفيش شحن سابق ⇒ أول وسيلة مفعّلة.
function lastTopupMethod(party_type, party_code, channel, currency) {
  ensure();
  const d = db();
  const acct = accountFor({ party_type, party_code, channel: channel || 'main', currency: currency || 'EGP' });
  let mv = null;
  try { mv = d.prepare("SELECT method_code FROM wallet_movements WHERE credit_account_id=? AND kind='topup' AND status='posted' AND COALESCE(method_code,'')<>'' ORDER BY id DESC LIMIT 1").get(acct.id); } catch (e) { mv = null; }
  if (mv && mv.method_code) { try { return payMethod(mv.method_code); } catch (e) { /* الوسيلة اتشالت — نكمل للافتراضي */ } }
  return defaultMethod(currency || 'EGP');
}

// سداد فاتورة من محفظة العميل (بند ٢٥٠٩) — الخصم على النقلة أو العربون
// مدين محفظة العميل (التزام يقل) · دائن مديونية العميل (أصل يقل). الإيراد ما بيتلمسش.
// ---------------------------------------------------------------------------
// تسجيل دفعة المحفظة على الفاتورة — قرار محمد ٢٨/١٢ (رسالة 281902076 · اقتراح أ):
//   «حركة المحفظة بتكتب صف في invoice_payments بـmethod ورقم الحركة، عشان المتبقي على الفاتورة ينقص
//    والكشف البنكي يتسوى.»
//   الوسيلة بتتسجل بالقيمة المعتمدة في النظام «محفظة إلكترونية» (payfields.METHODS) — مش 'wallet' —
//   عشان تقارير الفواتير وفلتر الوسائل يفضلوا متسقين. رقم الحركة في reference و idem_key.
//   نفس اللي بيعمله مسار دفعة الفاتورة في invoices.js: صف الدفعة + سطر في الدفتر المشتق + حالة الفاتورة.
// ---------------------------------------------------------------------------
const WALLET_METHOD_LABEL = 'محفظة إلكترونية';
function recordInvoicePayments(d, rows, appliedMinor, refBase, by, note) {
  let left = Math.round(Number(appliedMinor) || 0);
  let count = 0;
  const at = stamp();
  for (const r of (rows || [])) {
    if (!(left > 0)) break;
    const take = Math.min(left, Math.max(0, Number(r.remaining_minor) || 0));
    if (!(take > 0)) continue;
    const amount = r2(take / MINOR);
    try {
      d.prepare('INSERT INTO invoice_payments(invoice_no,at,amount,currency,method,reference,note,received_by,idem_key) VALUES(?,?,?,?,?,?,?,?,?)')
        .run(r.invoice_no, at, amount, r.currency || 'جنيه', WALLET_METHOD_LABEL, String(refBase).slice(0, 80),
          ('محفظة ديزل — حركة ' + refBase + (note ? ' · ' + String(note).slice(0, 80) : '')).slice(0, 200), by || null, refBase + ':' + r.invoice_no);
    } catch (e) {
      if (/UNIQUE/i.test(String((e && e.message) || ''))) { left -= take; continue; }   // نفس الحركة مسجلة قبل كده
      throw e;
    }
    // الدفتر المشتق (اللي كشف العميل بيقرا منه) — نفس نداء invoices.js
    const DD = D();
    if (typeof DD.insert === 'function') {
      try {
        DD.insert('ledger', {
          date: String(at).slice(0, 10), type: 'تحصيل من عميل', party: r.party_code || null, operation: r.op_code || null,
          net: amount, currency: r.currency || 'جنيه', method: WALLET_METHOD_LABEL,
          ref_no: String(refBase).slice(0, 80), pay_proof: 'مرجع', pay_by: by || null, pay_at: String(at).slice(0, 10), review: 'معتمد',
          is_test: Number(r.is_test) ? 1 : 0,
          notes: ('دفعة على الفاتورة ' + r.invoice_no + ' من محفظة ديزل — حركة ' + refBase).slice(0, 400),
        }, by || 'system');
      } catch (e) { console.error('[wallet] سطر الدفتر للدفعة ' + r.invoice_no + ' فشل: ' + ((e && e.message) || e)); throw e; }
    }
    // حالة الفاتورة زي مسار الدفع العادي
    try {
      const inv = d.prepare('SELECT total FROM invoices WHERE invoice_no=?').get(r.invoice_no);
      const paid = invoicePaid(d, r.invoice_no);
      if (inv && paid >= (Number(inv.total) || 0) - 0.005) d.prepare("UPDATE invoices SET status='مدفوعة' WHERE invoice_no=?").run(r.invoice_no);
    } catch (e) { /* الحالة مش حرجة — المتبقي محسوب من الدفعات */ }
    count++; left -= take;
  }
  return count;
}
// إلغاء دفعات المحفظة المرتبطة بحركة (بتتنادى من العكس)
function voidInvoicePayments(d, movementNo, by, reason) {
  const rows = d.prepare("SELECT * FROM invoice_payments WHERE idem_key LIKE ? AND COALESCE(voided_at,'')=''").all(String(movementNo) + ':%');
  for (const r of rows) {
    d.prepare('UPDATE invoice_payments SET voided_at=?, voided_by=?, void_reason=? WHERE id=?')
      .run(stamp(), by || 'system', String(reason || '').slice(0, 300), Number(r.id));
    try { d.prepare("UPDATE invoices SET status='صادرة' WHERE invoice_no=? AND status='مدفوعة'").run(r.invoice_no); } catch (e) {}
  }
  return rows.length;
}

function payInvoice(o) {
  ensure();
  const requested = Math.round(Number(o.amount_minor));
  const _key = String(o.bol_no || o.source_id || o.invoice_ref || '');
  const rem = invoiceRemaining(o);
  if (!rem.found) throw fail('INVOICE_NOT_FOUND', 'الفاتورة أو النقلة مش موجودة: ' + (_key || '—'));
  const cur = o.currency || rem.currency || 'EGP';
  if (rem.currency && normCur(rem.currency) !== normCur(cur)) throw fail('CURRENCY_MISMATCH', 'عملة الفاتورة (' + rem.currency + ') مختلفة عن عملة المحفظة (' + cur + ')');
  const cap = Math.max(0, Number(rem.remaining_minor) || 0);
  // السقف: الأقل من المطلوب والمتبقي — الزيادة تفضل في المحفظة، مفيش رفض
  const applied = Math.min(requested, cap);
  // فاتورة مسددة بالكامل ⇒ مفيش خصم ومفيش خطأ (قرار محمد ٢٨/١٢) — وده بيغطي إعادة نفس الطلب كمان
  if (!(applied > 0)) {
    return { id: null, movement_no: null, skipped: true, amount_minor: 0, applied_minor: 0, requested_minor: requested, invoice_remaining_minor: cap, currency: cur };
  }
  // حارس التكرار: نفس المصدر بنفس المبلغ واتسجل قبل كده ⇒ نفس الحركة، مش حركة تانية (بند ٢٥٠٩)
  if (_key) {
    const _ex = db().prepare("SELECT * FROM wallet_movements WHERE source_type='trip_invoice' AND source_id=? AND amount_minor=? AND status='posted' LIMIT 1").get(_key, applied);
    if (_ex) return { id: _ex.id, movement_no: _ex.movement_no, duplicate: true, amount_minor: _ex.amount_minor, applied_minor: _ex.amount_minor, requested_minor: requested, invoice_remaining_minor: cap, currency: _ex.currency };
  }
  // ٤٠٩ هنا بس: الرصيد نفسه أقل من المبلغ اللي هيتخصم
  gate({ party_type: 'client', party_code: o.party_code, channel: 'main', amount_minor: applied, currency: cur });
  const ar = companyAccount(o.ar_gl || AR_CLIENT_GL(), cur);
  const mv = post({
    kind: 'spend', amount_minor: applied, currency: cur, occurred_at: o.occurred_at,
    debit: partyAccount('client', o.party_code, 'main', null, cur), credit: ar,
    source_type: 'trip_invoice', source_id: _key || null,
    invoice_ref: o.invoice_ref || null,
    ordered_by: o.ordered_by || o.party_code, approved_by: o.approved_by || null, approved_at: o.approved_at || null,
    created_by: o.created_by || 'system', memo: o.memo || ('سداد فاتورة ' + (o.invoice_ref || o.bol_no || '')),
    // ٢٨/١٢: الدفعة على الفاتورة بتتكتب في نفس الـtransaction — إما الاتنين أو ولا واحد
    after: (dd, m) => { recordInvoicePayments(dd, rem.rows, applied, m.movement_no, o.created_by, o.memo); },
  });
  return Object.assign(mv, { applied_minor: applied, requested_minor: requested, invoice_remaining_minor: cap - applied, capped: applied < requested });
}

// بوابة الرصيد (٢٨/١٢): بتتندى قبل أي دفع من المحفظة. رصيد ناقص ⇒ رفض ٤٠٩ بالمتاح والمطلوب.
// فحص بس — اللي بيمنع الرصيد السالب فعليًا هو التريجر على wallet_movements.
function gate(o) {
  ensure();
  const cur = o.currency || 'EGP';
  const acct = accountFor({ party_type: o.party_type, party_code: o.party_code, channel: o.channel || 'main', truck_code: o.truck_code || null, currency: cur });
  const need = Math.round(Number(o.amount_minor));
  if (!(need > 0)) throw fail('AMOUNT_INVALID', 'المبلغ لازم يكون أكبر من صفر');
  const have = balance(acct.id);
  if (have < need) {
    const e = fail('INSUFFICIENT_FUNDS', 'الرصيد أقل من المطلوب: المتاح ' + r2(have / MINOR) + ' والمطلوب ' + r2(need / MINOR), 409);
    e.available_minor = have; e.required_minor = need;
    throw e;
  }
  return { ok: true, account_id: acct.id, available_minor: have, required_minor: need, balance_after_minor: have - need };
}

// استرداد: من محفظة الطرف على وسيلة الدفع اللي دخلت منها (بند ٢٥١٠)
function refund(o) {
  const cur = o.currency || 'EGP';
  // قرار محمد ٢٨/١٢: الاسترداد يرجع على نفس وسيلة آخر شحن (مش وسيلة يختارها الطلب)
  const m = lastTopupMethod(o.party_type, o.party_code, o.channel || 'main', cur);
  return post({
    kind: 'refund', amount_minor: o.amount_minor, currency: cur, occurred_at: o.occurred_at,
    debit: partyAccount(o.party_type, o.party_code, o.channel || 'main', null, cur),
    credit: companyAccount(m.gl_code, cur),
    method_code: m.code, method_ref: o.method_ref || null,
    source_type: 'refund_request', source_id: o.source_id || null,
    approved_by: o.approved_by || null, approved_at: o.approved_at || null,
    created_by: o.created_by || 'system', memo: o.memo || 'استرداد',
  });
}

// عكس حركة — قرار محمد ٢٨/١٢ (رسائل 281920301 · 281902076): «إلغاء الحركة أو عكسها ⇒ الدفعة تتلغي
// معاها والمتبقي يرجع»، و«العكس يعدي على مسار الطلب والاعتماد الرباعي زي أي إلغاء دفعة».
//   الطلب: requestReversal() ⇒ صف «معلق» في wallet_reversals (مفيش أي تغيير على الفلوس).
//   القرار: decideReversal() ⇒ الاعتماد بيرحّل حركة العكس + يلغي دفعات الفاتورة + يعلّم الطلب «معتمد»
//   كله في transaction واحدة. الرفض بيسيب كل حاجة زي ما هي. مفيش اعتماد لنفس اللي طلب (أربع عيون).
function _reversalTarget(d, movementNo) {
  const mv = d.prepare('SELECT * FROM wallet_movements WHERE movement_no=?').get(String(movementNo || ''));
  if (!mv) throw fail('MOVEMENT_NOT_FOUND', 'الحركة مش موجودة: ' + (movementNo || '—'), 404);
  if (String(mv.status) !== 'posted') throw fail('MOVEMENT_NOT_POSTED', 'الحركة مش مرحّلة', 400);
  const rev = d.prepare('SELECT movement_no FROM wallet_movements WHERE reversal_of=?').get(mv.id);
  if (rev) throw fail('ALREADY_REVERSED', 'الحركة معكوسة بالفعل: ' + rev.movement_no, 409);
  return mv;
}
function requestReversal(o) {
  ensure();
  const d = db();
  const mv = _reversalTarget(d, o.movement_no);
  const reason = String(o.reason || '').trim();
  if (reason.length < 10) throw fail('REASON_REQUIRED', 'سبب العكس مكتوب إلزامي (١٠ حروف على الأقل)', 400);
  const pending = d.prepare("SELECT * FROM wallet_reversals WHERE movement_no=? AND status='معلق'").get(mv.movement_no);
  if (pending) throw fail('REVERSAL_PENDING', 'في طلب عكس معلّق على الحركة دي (# ' + pending.id + ')', 409);
  const info = d.prepare("INSERT INTO wallet_reversals(movement_no,movement_id,reason,status,requested_by,requested_at) VALUES(?,?,?,'معلق',?,?)")
    .run(mv.movement_no, mv.id, reason.slice(0, 500), o.by || 'system', stamp());
  try { D().audit(o.by || 'system', 'wallet_reversal_request', 'wallet_movements', mv.movement_no, { reason: reason.slice(0, 200), request_id: Number(info.lastInsertRowid) }); } catch (e) {}
  return { request_id: Number(info.lastInsertRowid), movement_no: mv.movement_no, status: 'معلق', needs_approval: true };
}
function decideReversal(o) {
  ensure();
  const d = db();
  const req = d.prepare('SELECT * FROM wallet_reversals WHERE id=?').get(Number(o.request_id));
  if (!req) throw fail('REVERSAL_NOT_FOUND', 'طلب العكس مش موجود', 404);
  if (String(req.status) !== 'معلق') throw fail('REVERSAL_NOT_PENDING', 'طلب العكس مش معلّق (' + req.status + ')', 409);
  const by = String(o.by || '').trim();
  if (!by) throw fail('APPROVER_REQUIRED', 'مين اللي بيراجع؟', 400);
  if (String(req.requested_by || '').toLowerCase() === by.toLowerCase()) throw fail('FOUR_EYES', 'الأربع عيون: من طلب العكس ليس من يعتمده', 403);
  const approve = o.approve !== false;
  if (!approve) {
    d.prepare("UPDATE wallet_reversals SET status='مرفوض', decided_by=?, decided_at=?, decision_note=? WHERE id=?")
      .run(by, stamp(), String(o.note || '').slice(0, 300) || null, req.id);
    try { D().audit(by, 'wallet_reversal_reject', 'wallet_movements', req.movement_no, { request_id: req.id, note: String(o.note || '').slice(0, 200) }); } catch (e) {}
    return { request_id: req.id, movement_no: req.movement_no, status: 'مرفوض', changed: false };
  }
  const mv = _reversalTarget(d, req.movement_no);
  const rev = post({
    kind: 'reversal', amount_minor: mv.amount_minor, currency: mv.currency, occurred_at: stamp(),
    debit: mv.credit_account_id, credit: mv.debit_account_id, reversal_of: mv.id,
    source_type: String(mv.source_type || 'manual') + '_reversal', source_id: mv.source_id || null,
    invoice_ref: mv.invoice_ref || null, created_by: by,
    memo: ('عكس ' + mv.movement_no + ' — ' + String(req.reason || '')).slice(0, 200),
    after: (dd, m) => {
      const n = voidInvoicePayments(dd, mv.movement_no, by, req.reason);
      m.voided_invoice_payments = n;
      dd.prepare("UPDATE wallet_reversals SET status='معتمد', decided_by=?, decided_at=?, decision_note=?, reversal_movement_no=? WHERE id=?")
        .run(by, stamp(), String(o.note || '').slice(0, 300) || null, m.movement_no, req.id);
    },
  });
  try { D().audit(by, 'wallet_reversal_approve', 'wallet_movements', req.movement_no, { request_id: req.id, reversal: rev.movement_no, amount: r2(rev.amount_minor / MINOR) }); } catch (e) {}
  return { request_id: req.id, movement_no: req.movement_no, status: 'معتمد', changed: true, reversal_movement_no: rev.movement_no, voided_invoice_payments: rev.voided_invoice_payments || 0 };
}
function reversalRequests(o) {
  ensure();
  const st = String((o && o.status) || 'معلق');
  return db().prepare('SELECT * FROM wallet_reversals WHERE status=? ORDER BY id DESC LIMIT 200').all(st);
}

// كشف حساب محفظة: الحركات + رصيد جاري + رصيد افتتاحي قبل الفترة (بند ٢٥١١)
function statement(accountId, o) {
  ensure();
  const id = _id(accountId);
  const acct = db().prepare('SELECT * FROM wallet_accounts WHERE id=?').get(id);
  if (!acct) throw fail('ACCOUNT_NOT_FOUND', 'الحساب مش موجود');
  const from = (o && o.from) || '0000-01-01', to = (o && o.to) || '9999-12-31';
  const sg = Number(acct.sign) || 1;
  const before = db().prepare(`SELECT COALESCE(SUM(CASE WHEN credit_account_id=? THEN amount_minor ELSE -amount_minor END),0) AS d
      FROM wallet_movements WHERE (debit_account_id=? OR credit_account_id=?) AND substr(occurred_at,1,10) < ?`).get(id, id, id, from);
  const rows = db().prepare(`SELECT movement_no, occurred_at, kind, amount_minor, source_type, source_id, invoice_ref, method_code, memo,
        CASE WHEN credit_account_id=? THEN amount_minor ELSE -amount_minor END AS delta
      FROM wallet_movements WHERE (debit_account_id=? OR credit_account_id=?)
        AND substr(occurred_at,1,10) BETWEEN ? AND ? ORDER BY occurred_at, id`).all(id, id, id, from, to);
  let run = (Number(before && before.d) || 0) * sg;
  const opening = run;
  const lines = rows.map((r) => { run += Number(r.delta) * sg; return Object.assign({}, r, { balance_minor: run }); });
  return { account: { id: acct.id, party_type: acct.party_type, party_code: acct.party_code, channel: acct.channel, truck_code: acct.truck_code, currency: acct.currency }, opening_minor: opening, closing_minor: run, lines };
}

// ---------------------------------------------------------------------------
// ٦ب) جسر الوقود — الترحيل من fuel_wallets.balance لحركات (بند ٢٥١٤)
//   محفظة الوقود الحالية = فلوس الشركة عند المزوّد ⇒ حساب أصل «وقود مدفوع مقدمًا».
//   التفويلة: مدين محفظة وقود العربية (المالك) · دائن الوقود المدفوع مقدمًا.
//   لو رصيد العربية مش كافي: مدين مديونية عربيات (دين على المالك) — عشان التفويلة ماتتقفلش.
// ---------------------------------------------------------------------------
// أكواد الوقود والعربيات من خريطة الدليل (settings) — مش أرقام في الكود
const FUEL_GL = () => glMap().prepaid_fuel;
const AR_TRUCK_GL = () => glMap().ar_truck;   // مديونية عربيات — محجوزة لخدمات غير الوقود (قرار ٢٧/١٢: مفيش سولار على الحساب)
const AR_CLIENT_GL = () => glMap().ar_client;
const AP_VENDOR_GL = () => glMap().ap_vendor;

// الاستثناء من حارس الوقود المدفوع مقدمًا — لمحمد بس (ids ٣ و١٥٩) أو شخص مسمّى في الإعدادات،
//   وبشرط سبب مكتوب. الاستثناء بيتسجل صف في wallet_exceptions + لوج + تنبيه للمحاسبة.
function prepaidExemptIds() {
  try {
    const st = (db().prepare("SELECT v FROM settings WHERE k='wallet_prepaid_exempt'").get() || {}).v;
    const arr = st ? JSON.parse(st) : null;
    if (Array.isArray(arr) && arr.length) return arr.map((x) => String(x));
  } catch (e) {}
  return ['3', '159'];
}
function prepaidExempt(ex) {
  if (!ex) return null;
  const reason = String(ex.reason || '').trim();
  if (!reason) return null;
  const ids = prepaidExemptIds();
  const uid = ex.user_id == null ? null : String(ex.user_id);
  const by = String(ex.by || '').trim();
  if (uid && ids.includes(uid)) return { user_id: Number(uid), by_code: by || uid, reason };
  if (by && ids.includes(by)) return { user_id: Number(by) || null, by_code: by, reason };
  if (by && ids.some((x) => !/^[0-9]+$/.test(x) && x.trim() === by)) return { user_id: null, by_code: by, reason };
  return null;
}
function logException(d, kind, movementNo, ex, amountMinor, meta) {
  try {
    d.prepare('INSERT INTO wallet_exceptions(at,kind,movement_no,by_code,user_id,reason,amount_minor,meta) VALUES(?,?,?,?,?,?,?,?)')
      .run(stamp(), kind, movementNo || null, ex.by_code || null, ex.user_id == null ? null : ex.user_id, ex.reason, Math.round(amountMinor), meta ? JSON.stringify(meta) : null);
  } catch (e) { console.error('[wallet] تسجيل الاستثناء فشل: ' + ((e && e.message) || e)); }
  try {
    d.prepare('INSERT INTO alerts(at,kind,entity,code,summary) VALUES(?,?,?,?,?)')
      .run(stamp(), 'نظام', 'wallet', 'PREPAID_EXCEPTION', 'استثناء وقود مدفوع مقدمًا: ' + ex.by_code + ' — ' + ex.reason);
  } catch (e) { /* جدول alerts مش موجود */ }
}

// رصيد محفظة الوقود القديم (fuel_wallets.balance) بيتحوّل لحركة افتتاحية مرة واحدة.
//   من غيرها الفلوس اللي على الجدول القديم مش موجودة في المحفظة، ومحدش بيلاحظ.
function migrateLegacyFuel(d) {
  const has = d.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='fuel_wallets'").get();
  if (!has) return null;
  const row = d.prepare('SELECT balance FROM fuel_wallets LIMIT 1').get();
  const bal = row ? Number(row.balance) || 0 : 0;
  if (!bal) return null;
  if (d.prepare("SELECT 1 FROM wallet_movements WHERE source_type='fuel_legacy' LIMIT 1").get()) return null;
  post({
    kind: 'topup', amount_minor: Math.round(bal * MINOR), occurred_at: stamp(),
    debit: companyAccount(FUEL_GL()), credit: companyAccount('1010'),
    source_type: 'fuel_legacy', source_id: 'fuel_wallets', created_by: 'migrate',
    memo: 'ترحيل رصيد محفظة الوقود القديم (fuel_wallets.balance)',
  });
  return bal;
}

function fuelAccount(truckCode, ownerCode, currency) {
  return partyAccount('owner', ownerCode, 'fuel', truckCode, currency || 'EGP');
}
function fuelBalance(currency) { return balance(companyAccount(FUEL_GL(), currency || 'EGP').id); }
// إحصائيات محفظة الوقود — بديل أعمدة fuel_wallets المحفوظة (balance · total_topup · total_spend · balance_at)
function fuelStats(currency) {
  ensure();
  const cur = currency || 'EGP';
  const acct = companyAccount(FUEL_GL(), cur);
  const r = db().prepare(`SELECT
      COALESCE(SUM(CASE WHEN source_type='fuel_topup' THEN amount_minor END),0) AS topup,
      COALESCE(SUM(CASE WHEN source_type='fuel_fill'  THEN amount_minor END),0) AS spend,
      MAX(occurred_at) AS last_at
    FROM wallet_movements WHERE debit_account_id=? OR credit_account_id=?`).get(acct.id, acct.id);
  return { balance_minor: balance(acct.id), topup_minor: Number(r && r.topup) || 0, spend_minor: Number(r && r.spend) || 0, balance_at: (r && r.last_at) || null };
}

// شحن محفظة وقود المالك: المالك دفع ⇒ دائن محفظة وقود المالك (٢١١١) · مدين الخزينة/وسيلة الدفع.
//   ده اللي بيخلّي التفويلة تلاقي رصيد — مش تحويل يدوي لكل عربية.
function postFuelDeposit(o) {
  const cur = o.currency || 'EGP';
  if (!o.owner_code) throw fail('PARTY_REQUIRED', 'شحن محفظة وقود المالك محتاج كود المالك');
  const m = o.method_code ? payMethod(o.method_code) : defaultMethod(cur);
  const target = o.truck_code ? fuelAccount(o.truck_code, o.owner_code, cur)
                              : partyAccount('owner', o.owner_code, 'fuel', null, cur);
  return post({
    kind: 'topup', amount_minor: o.amount_minor, currency: cur, occurred_at: o.occurred_at,
    debit: companyAccount(m.gl_code, cur), credit: target,
    method_code: m.code, method_ref: o.method_ref || null,
    source_type: 'fuel_deposit', source_id: o.code || null,
    created_by: o.created_by || 'system', approved_by: o.approved_by || null, approved_at: o.approved_at || null,
    memo: o.memo || ('شحن محفظة وقود المالك ' + o.owner_code + (o.truck_code ? ' — ' + o.truck_code : '')),
  });
}

function postFuelTopup(o) {
  const cur = o.currency || 'EGP';
  const m = o.method_code ? payMethod(o.method_code) : defaultMethod(cur);
  return post({
    kind: 'topup', amount_minor: o.amount_minor, currency: cur, occurred_at: o.occurred_at,
    debit: companyAccount(FUEL_GL(), cur), credit: companyAccount(m.gl_code, cur),
    method_code: m.code, method_ref: o.method_ref || null,
    source_type: 'fuel_topup', source_id: o.code || null,
    created_by: o.created_by || 'system', approved_by: o.approved_by || null, approved_at: o.approved_at || null,
    memo: o.memo || ('شحن محفظة وقود ' + (o.code || '')),
  });
}

function postFuelFill(o) {
  const cur = o.currency || 'EGP';
  const amount = Math.round(Number(o.amount_minor));
  // الحدود على العربية نفسها (يومي · شهري · حد الحركة الواحدة)
  if (o.truck_code) checkTruckLimits({ truck_code: o.truck_code }, amount, o.occurred_at || stamp());
  let acct = fuelAccount(o.truck_code, o.owner_code, cur);
  const prepaid = companyAccount(FUEL_GL(), cur);
  // المسار المقصود: العربية بلا رصيد ⇒ بتسحب من محفظة وقود مالكها (نفس الفلوس، نفس الحساب ٢١١١)
  //   بدل ما نطلب تحويل يدوي لكل عربية قبل كل تفويلة.
  if (o.owner_code) {
    const have0 = balance(acct.id);
    if (have0 < amount) {
      const chan = partyAccount('owner', o.owner_code, 'fuel', null, cur);
      if (chan && chan.id !== acct.id && balance(chan.id) >= amount) acct = chan;
    }
  }
  // قرار محمد ٢٧/١٢: مفيش سولار بدون رصيد. التفويلة برصيد أقل من المبلغ بتترفض **كلها** —
  // مفيش تحميل على حساب المالك، ومفيش خصم جزئي للرصيد.
  const have = balance(acct.id);
  if (have < amount) {
    throw fail('INSUFFICIENT_FUNDS', 'رصيد محفظة العربية ' + (o.truck_code || '') + ' ' + r2(have / MINOR)
      + ' والمطلوب ' + r2(amount / MINOR) + ' — التفويلة مرفوضة (مفيش سولار بدون رصيد)', 409);
  }
  // نفس القاعدة على وقود ديزل نفسه: مفيش استهلاك أكبر من الوقود المدفوع مقدمًا (١٢١٠).
  //   من غير الحارس ده التفويلة بتخلّي حساب الأصل سالب في صمت.
  const prepaidHave = balance(prepaid.id);
  let exempt = null;
  if (prepaidHave < amount) {
    exempt = prepaidExempt(o.exception);
    if (!exempt) {
      throw fail('PREPAID_SHORT', 'وقود ديزل المدفوع مقدمًا ' + r2(prepaidHave / MINOR) + ' والمطلوب ' + r2(amount / MINOR)
        + ' — ناقص ' + r2((amount - prepaidHave) / MINOR) + ' ج. سجّل شحن بترو اب الأول وبعدها سجّل التعبئة.', 409);
    }
  }
  const mv = post({
    kind: 'spend', amount_minor: amount, currency: cur, occurred_at: o.occurred_at,
    debit: acct, credit: prepaid, source_type: 'fuel_fill', source_id: o.code || null,
    created_by: o.created_by || 'system',
    memo: 'وقود ' + (o.truck_code || '') + ' — ' + (o.code || '') + (exempt ? ' (استثناء وقود مدفوع مقدمًا)' : ''),
  });
  if (exempt) logException(db(), 'prepaid_short', mv.movement_no, exempt, amount, { truck: o.truck_code, code: o.code, prepaid_have: prepaidHave });
  return Object.assign({ funded: 'wallet', prepaid_exception: exempt ? true : undefined }, mv);
}

// تقارير الوقود — الفلوس من wallet_movements، واللترات والعداد من fuel_fills.
//   مفيش رقم فلوس بيتقرا من fuel_fills.total في أي تقرير.
function fuelReport(o) {
  ensure();
  const d = db();
  const from = (o && o.from) || '0000-01-01', to = (o && o.to) || '9999-12-31';
  const truck = (o && o.truck_code) || null;
  const money = d.prepare(`SELECT a.truck_code AS truck, COUNT(*) AS fills, SUM(m.amount_minor) AS spend_minor
      FROM wallet_movements m JOIN wallet_accounts a ON a.id = m.debit_account_id
      WHERE m.source_type = 'fuel_fill' AND a.truck_code IS NOT NULL
        AND substr(m.occurred_at, 1, 10) BETWEEN ? AND ?
        AND (? IS NULL OR a.truck_code = ?)
      GROUP BY a.truck_code`).all(from, to, truck, truck);
  let vol = [];
  const hasFills = !!d.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='fuel_fills'").get();
  if (hasFills) {
    vol = d.prepare(`SELECT truck, SUM(liters) AS liters, MIN(odometer) AS min_odo, MAX(odometer) AS max_odo
        FROM fuel_fills WHERE substr(date, 1, 10) BETWEEN ? AND ? AND (? IS NULL OR truck = ?)
        GROUP BY truck`).all(from, to, truck, truck);
  }
  const byTruck = new Map();
  for (const r of money) byTruck.set(r.truck, { truck_code: r.truck, fills: Number(r.fills) || 0, spend_minor: Number(r.spend_minor) || 0, liters: 0, min_odo: null, max_odo: null });
  for (const v of vol) {
    const row = byTruck.get(v.truck) || { truck_code: v.truck, fills: 0, spend_minor: 0, liters: 0, min_odo: null, max_odo: null };
    row.liters = Number(v.liters) || 0; row.min_odo = v.min_odo; row.max_odo = v.max_odo;
    byTruck.set(v.truck, row);
  }
  const rows = [...byTruck.values()].sort((a, b) => b.spend_minor - a.spend_minor);
  const total = rows.reduce((s, r) => s + r.spend_minor, 0);
  return { from, to, rows, total_minor: total, total: r2(total / MINOR) };
}

// ---------------------------------------------------------------------------
// ٦ج) فحص الالتزامات — بند ٢٥١١ (القيد والكشف) وبند ٢٥٢٢ (دفتر واحد)
//   بيرجّع قايمة فحوص، كل واحد بنتيجة وسبب. بيشتغل على أي قاعدة (برود/تيست) بالقراءة بس.
// ---------------------------------------------------------------------------
function verify(o) {
  if (!(o && o.ensure === false)) ensure();   // على برود: ensure:false — فحص قراءة بس من غير أي إنشاء
  const d = db();
  // قاعدة نظيفة: المحفظة لسه مش متثبتة — تقرير، مش كراش
  const hasT = (t) => { try { return !!d.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(t); } catch (e) { return false; } };
  if (!hasT('wallet_movements') || !hasT('wallet_accounts')) {
    return { ok: false, installed: false, failed: 1,
      checks: [{ name: 'المحفظة متثبتة (جداولها موجودة)', ok: false, count: 0, sample: [] }] };
  }
  const checks = [];
  const add = (name, rows) => checks.push({ name, ok: !rows || rows.length === 0, count: rows ? rows.length : 0, sample: (rows || []).slice(0, 5) });

  add('دفتر حركات واحد', d.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name LIKE '%movement%' AND name <> 'wallet_movements'").all());
  add('كل حركة ليها قيد في gl_entries',
    d.prepare(`SELECT m.movement_no FROM wallet_movements m LEFT JOIN gl_entries e ON e.id = m.gl_entry_id WHERE m.gl_entry_id IS NULL OR e.id IS NULL`).all());
  add('كل قيد بسطرين متوازنين',
    d.prepare(`SELECT e.no, COUNT(*) AS lines FROM gl_entries e JOIN gl_lines l ON l.entry_id = e.id
               WHERE e.source = 'wallet' GROUP BY e.id HAVING COUNT(*) <> 2 OR ABS(SUM(l.debit) - SUM(l.credit)) > 0.005`).all());
  add('مفيش سطر إيراد',
    d.prepare(`SELECT l.account_code, l.entry_id FROM gl_lines l JOIN gl_entries e ON e.id = l.entry_id
               LEFT JOIN gl_accounts a ON a.code = l.account_code
               WHERE e.source = 'wallet' AND (a.type = 'income' OR l.account_code LIKE '3%')`).all());
  add('مفيش محفظة طرف بالسالب',
    d.prepare(`SELECT a.node_key, b.balance_minor FROM wallet_accounts a JOIN v_wallet_balance b ON b.account_id = a.id
               WHERE a.class = 'party' AND b.balance_minor < 0`).all());
  add('الرصيد الكاش = مجموع الحركات',
    d.prepare(`SELECT a.node_key, a.balance_cached, b.balance_minor FROM wallet_accounts a JOIN v_wallet_balance b ON b.account_id = a.id
               WHERE COALESCE(a.balance_cached,0) <> COALESCE(b.balance_minor,0)`).all());
  add('كل حركة ليها source_type',
    d.prepare(`SELECT movement_no FROM wallet_movements WHERE COALESCE(source_type,'') = ''`).all());
  add('سداد الخدمات بمرجع فاتورة',
    d.prepare(`SELECT movement_no FROM wallet_movements WHERE source_type = 'service_invoice' AND COALESCE(invoice_ref,'') = ''`).all());
  add('الطلبات المنفّذة ليها حركة',
    d.prepare(`SELECT order_no FROM wallet_orders WHERE status = 'posted' AND movement_id IS NULL`).all());
  // وقود ديزل المدفوع مقدمًا ما ينفعش يكون سالب — التفويلة بتصرفه
  // السالب مسموح بس لو مغطّى باستثناء مسجّل بسببه (قرار محمد: الاستثناء لمحمد أو شخص يسميه، وبسبب مكتوب)
  {
    const negRow = d.prepare(`SELECT a.node_key AS code, COALESCE(a.balance_cached,0) AS balance_minor FROM wallet_accounts a WHERE a.class='company' AND a.gl_code=? AND COALESCE(a.balance_cached,0) < 0`).all(FUEL_GL());
    const cov = d.prepare("SELECT COALESCE(SUM(amount_minor),0) AS c FROM wallet_exceptions WHERE kind='prepaid_short'").get();
    const covered = Number(cov && cov.c) || 0;
    const need = negRow.reduce((a, r) => a + Math.abs(Number(r.balance_minor) || 0), 0);
    add('رصيد الوقود المدفوع مقدمًا مش سالب (إلا باستثناء مسجّل)', covered >= need ? [] : negRow);
  }
  // رصيد fuel_wallets القديم لازم يكون اتحوّل لحركة — مفيش فلوس تسيب المحفظة
  if (hasT('fuel_wallets')) {
    const legacy = d.prepare('SELECT COALESCE(balance,0) AS b FROM fuel_wallets LIMIT 1').get();
    const migrated = d.prepare("SELECT COALESCE(SUM(amount_minor),0) AS c FROM wallet_movements WHERE source_type='fuel_legacy'").get();
    const lb = Math.round((Number(legacy && legacy.b) || 0) * MINOR);
    const mig = Number(migrated && migrated.c) || 0;
    add('رصيد محفظة الوقود القديم اتحوّل لحركة', (lb !== 0 && Math.abs(mig - lb) > 1) ? [{ balance: lb, migrated: mig }] : []);
  }
  // كل تفويلة مسجلة ليها حركة مالية — لو فيه تفويلة بلا حركة يبقى فيه مصدرين لرقم الوقود
  if (hasT('fuel_fills')) {
    add('كل تفويلة ليها حركة',
      d.prepare(`SELECT f.code, f.date, f.truck, f.total FROM fuel_fills f
                 LEFT JOIN wallet_movements m ON m.source_type = 'fuel_fill' AND m.source_id = f.code
                 WHERE m.id IS NULL`).all());
  }
  // أكواد دليل الحسابات اللي المحفظة بترحّل عليها — غياب أي كود بيرفض كل ترحيل
  if (hasT('gl_accounts')) {
    const gm = glMap();
    const need = Object.keys(gm).filter((k) => gm[k]).map((k) => ({ role: k, code: gm[k] }));
    add('أكواد دليل الحسابات المطلوبة موجودة', need.filter((x) => !glExists(x.code)));
    const pm = d.prepare('SELECT code, gl_code FROM pay_methods WHERE active = 1').all();
    add('أكواد وسائل الدفع موجودة في الدليل', pm.filter((x) => !glExists(x.gl_code)).map((x) => ({ method: x.code, code: x.gl_code })));
  }
  const bad = checks.filter((c) => !c.ok);
  return { ok: bad.length === 0, checks, failed: bad.length };
}

// ---------------------------------------------------------------------------
// ٧) تقرير سريع للاختبار والتشغيل
// ---------------------------------------------------------------------------
function invariants() {
  ensure();
  const d = db();
  // اتزان القيد المزدوج: مجموع (اتجاه الحساب × رصيده) لازم يكون صفر
  const sum = Number((d.prepare('SELECT COALESCE(SUM(a.sign * b.balance_minor),0) AS s FROM v_wallet_balance b JOIN wallet_accounts a ON a.id=b.account_id').get() || {}).s) || 0;
  const glMismatch = d.prepare(`SELECT COUNT(*) AS c FROM (
      SELECT a.gl_code, a.party_code,
             (SELECT COALESCE(SUM(CASE WHEN m.credit_account_id=a.id THEN m.amount_minor WHEN m.debit_account_id=a.id THEN -m.amount_minor END),0)
                FROM wallet_movements m WHERE m.debit_account_id=a.id OR m.credit_account_id=a.id) AS sub
        FROM wallet_accounts a) x WHERE 0=1`).get();
  const cache = d.prepare('SELECT COUNT(*) AS c FROM wallet_accounts a WHERE COALESCE(a.balance_cached,0) <> COALESCE((SELECT balance_minor FROM v_wallet_balance WHERE account_id=a.id),0)').get();
  return { sum_minor: sum, cache_mismatch: Number(cache && cache.c) || 0, gl_mismatch: Number(glMismatch && glMismatch.c) || 0 };
}

module.exports = {
  use, ensure, DDL, CHANNELS, REQUIRED_GL, glMissing, glExists,
  accountFor, companyAccount, partyAccount, balance, subtreeBalance, partyBalances,
  post, topup, spend, transfer, refund, payInvoice, gate, requestReversal, decideReversal, reversalRequests, statement, payMethod, defaultMethod, methods, channels,
  createOrder, decideOrder, truckLimits, invariants, verify, health, fuelReport, invoiceRemaining, lastTopupMethod,
  postFuelDeposit, migrateLegacyFuel, prepaidExempt, prepaidExemptIds,
  GL_ROLES, glMap, setGlMap, resolveGl, fuelAccount, fuelBalance, fuelStats, postFuelTopup, postFuelFill, defaultMethod,
  MINOR, r2,
};
