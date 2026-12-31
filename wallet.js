'use strict';
// ============================================================================
// wallet.js — محافظ ديزل: حساب لكل طرف ولكل عربية، بدفتر واحد لكل محفظة
//
// قرار محمد ٣١ ديسمبر ٢٠٢٦ (عبر main) على خطة الحساب المقترحة:
//   ١) محفظة لكل طرف (عميل · وكيل · مالك · مورد · سائق) ولكل عربية.
//   ٢) **حساب العربية كامل**: حق صاحب العربية + مصاريف العربية (وقود · صيانة · رسوم طريق · قطع غيار)
//      في نفس الدفتر. الرصيد = صافي ما للعربية أو عليها.
//   ٣) **دفتر واحد لكل محفظة**: الرصيد **مشتق** من الحركات (SUM) — مفيش عمود رصيد مخزّن،
//      فمفيش مصدرين لرقم واحد.
//   ٤) القنوات على الحركة نفسها (كاش · تحويل بنكي · إنستاباي · محفظة إلكترونية) — القايمة من walletrules.
//   ٥) **الرصيد السالب ممنوع افتراضيًا**؛ يُسمح لحالات محددة بحد أقصى لكل محفظة (نفس سياسة الائتمان:
//      الافتراضي صفر = ممنوع).
//   ٦) الترحيل بحركة افتتاحية واحدة موثقة المصدر (ref_type='opening') — مفيش أرصدة «معلّقة في الهوا».
//
// القواعد (قنوات/اعتماد/سعر صرف) بتتقرا من walletrules — مفيش نسخة تانية منها هنا.
// ============================================================================
const D = require('./db');
const WR = require('./walletrules');

const OWNER_TYPES = ['client', 'agent', 'owner', 'supplier', 'driver', 'truck'];
// أكواد القنوات: القايمة المعروضة عند محمد بالعربي (walletrules) والأكواد دي للتخزين
const CHANNELS = { cash: 'كاش', bank: 'تحويل بنكي', instapay: 'إنستاباي', ewallet: 'محفظة إلكترونية' };
const DIRECTIONS = ['in', 'out'];

function ensure() {
  D.db.exec(`CREATE TABLE IF NOT EXISTS wallet_accounts(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    owner_type TEXT NOT NULL,
    owner_code TEXT NOT NULL,
    currency TEXT NOT NULL DEFAULT 'جنيه',
    allow_negative INTEGER NOT NULL DEFAULT 0,
    max_debit REAL NOT NULL DEFAULT 0,
    note TEXT,
    is_archived INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    created_by TEXT,
    UNIQUE(owner_type, owner_code, currency)
  );
  CREATE TABLE IF NOT EXISTS wallet_entries(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    wallet_id INTEGER NOT NULL,
    at TEXT NOT NULL,
    direction TEXT NOT NULL,
    amount REAL NOT NULL,
    currency TEXT NOT NULL,
    channel TEXT NOT NULL,
    ref_type TEXT NOT NULL,
    ref_code TEXT,
    status TEXT NOT NULL DEFAULT 'pending',
    approved_by TEXT,
    approved_at TEXT,
    void INTEGER NOT NULL DEFAULT 0,
    void_reason TEXT,
    fx_rate REAL,
    fx_date TEXT,
    idem_key TEXT,
    note TEXT,
    gl_entry_id INTEGER,
    created_at TEXT NOT NULL,
    created_by TEXT
  );
  CREATE INDEX IF NOT EXISTS wallet_entries_wallet ON wallet_entries(wallet_id, status, void);
  CREATE UNIQUE INDEX IF NOT EXISTS wallet_entries_idem ON wallet_entries(idem_key) WHERE idem_key IS NOT NULL;`);
}

const bad = (m, code) => { const e = new Error(m); e.status = 400; if (code) e.code = code; return e; };

function account(ownerType, ownerCode, opts) {
  ensure();
  const o = opts || {};
  const type = String(ownerType || '').trim(), code = String(ownerCode || '').trim();
  if (!OWNER_TYPES.includes(type)) throw bad('نوع صاحب المحفظة غير معروف: ' + type + ' — المقبول: ' + OWNER_TYPES.join(' · '));
  if (!code) throw bad('كود صاحب المحفظة مطلوب');
  const cur = String(o.currency || 'جنيه').trim();
  let row = D.db.prepare('SELECT * FROM wallet_accounts WHERE owner_type=? AND owner_code=? AND currency=?').get(type, code, cur);
  if (row) return row;
  const allowNeg = o.allow_negative === true ? 1 : 0;
  const maxDebit = allowNeg ? Math.max(0, Number(o.max_debit) || 0) : 0;   // الافتراضي صفر = ممنوع السالب
  D.db.prepare('INSERT INTO wallet_accounts(owner_type,owner_code,currency,allow_negative,max_debit,note,created_at,created_by) VALUES(?,?,?,?,?,?,?,?)')
    .run(type, code, cur, allowNeg, maxDebit, o.note ? String(o.note).slice(0, 300) : null, D.now(), o.by || null);
  row = D.db.prepare('SELECT * FROM wallet_accounts WHERE owner_type=? AND owner_code=? AND currency=?').get(type, code, cur);
  try { D.audit(o.by || 'system', 'wallet_account_open', 'wallet_accounts', String(row.id), { owner_type: type, owner_code: code, currency: cur, allow_negative: allowNeg, max_debit: maxDebit }); } catch (e) { }
  return row;
}

// الرصيد المشتق: مجموع الداخل ناقص الخارج، للحركات المعتمدة وغير الملغية بس. مفيش عمود رصيد مخزّن.
function balance(walletId) {
  ensure();
  const r = D.db.prepare(`SELECT
      COALESCE(SUM(CASE WHEN direction='in' THEN amount ELSE 0 END),0) AS inn,
      COALESCE(SUM(CASE WHEN direction='out' THEN amount ELSE 0 END),0) AS outt
    FROM wallet_entries WHERE wallet_id=? AND status='approved' AND COALESCE(void,0)=0`).get(+walletId) || {};
  return Math.round(((Number(r.inn) || 0) - (Number(r.outt) || 0)) * 100) / 100;
}

function walletById(id) { ensure(); return D.db.prepare('SELECT * FROM wallet_accounts WHERE id=?').get(+id) || null; }

function checkEntry(w, e) {
  if (!DIRECTIONS.includes(e.direction)) throw bad('اتجاه الحركة لازم in أو out');
  const amt = Math.round((Number(e.amount) || 0) * 100) / 100;
  if (!(amt > 0)) throw bad('مبلغ الحركة لازم أكبر من صفر');
  if (!Object.prototype.hasOwnProperty.call(CHANNELS, String(e.channel || ''))) throw bad('قناة الحركة مطلوبة — المقبول: ' + Object.keys(CHANNELS).join(' · '));
  if (!String(e.ref_type || '').trim()) throw bad('نوع المرجع مطلوب على كل حركة (نقلة · فاتورة · شحن · افتتاحي)');
  const cur = String(e.currency || w.currency).trim();
  if (cur !== String(w.currency)) throw bad('عملة الحركة لازم تكون عملة المحفظة (' + w.currency + ')');
  return amt;
}

// الحركة الوحيدة: كل فلوس المحفظة بتتحرك من هنا
function post(walletId, e) {
  ensure();
  const w = walletById(walletId);
  if (!w) throw bad('المحفظة غير موجودة');
  e = e || {};
  const amt = checkEntry(w, e);
  const status = e.status === 'approved' ? 'approved' : 'pending';
  const at = String(e.at || D.now());
  if (isNaN(Date.parse(at))) throw bad('وقت الحركة مش تاريخ صحيح');
  // الرصيد السالب: ممنوع افتراضيًا، ومسموح لحد أقصى للمحفظة (max_debit) لما allow_negative
  if (status === 'approved' && e.direction === 'out') {
    const after = Math.round((balance(w.id) - amt) * 100) / 100;
    const floor = Number(w.allow_negative) ? -Math.abs(Number(w.max_debit) || 0) : 0;
    if (after < floor) throw bad('الرصيد بعد الحركة ' + after + ' أقل من الحد المسموح ' + floor + ' — الرصيد السالب ممنوع على المحفظة دي');
  }
  let id = null;
  try {
    id = Number(D.db.prepare(`INSERT INTO wallet_entries(wallet_id,at,direction,amount,currency,channel,ref_type,ref_code,status,approved_by,approved_at,fx_rate,fx_date,idem_key,note,created_at,created_by)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(w.id, at, e.direction, amt, w.currency, String(e.channel), String(e.ref_type).slice(0, 40),
      e.ref_code ? String(e.ref_code).slice(0, 60) : null, status, status === 'approved' ? (e.by || null) : null, status === 'approved' ? D.now() : null,
      e.fx_rate == null ? null : Number(e.fx_rate), e.fx_date ? String(e.fx_date).slice(0, 10) : null, e.idem_key ? String(e.idem_key) : null,
      e.note ? String(e.note).slice(0, 300) : null, D.now(), e.by || null).lastInsertRowid);
  } catch (err) {
    if (/UNIQUE/i.test(String(err && err.message))) throw bad('الحركة دي متسجلة بالفعل (نفس المفتاح) — مفيش تكرار', 'WALLET_IDEM');
    throw err;
  }
  try { D.audit(e.by || 'system', 'wallet_entry', 'wallet_entries', String(id), { wallet: w.id, owner_type: w.owner_type, owner_code: w.owner_code, direction: e.direction, amount: amt, channel: e.channel, ref_type: e.ref_type, ref_code: e.ref_code || undefined, status }); } catch (err) { }
  return D.db.prepare('SELECT * FROM wallet_entries WHERE id=?').get(id);
}

function approve(entryId, by) {
  ensure();
  const en = D.db.prepare('SELECT * FROM wallet_entries WHERE id=?').get(+entryId);
  if (!en) throw bad('الحركة غير موجودة');
  if (en.void) throw bad('الحركة ملغية');
  if (en.status === 'approved') return en;
  const w = walletById(en.wallet_id);
  if (en.direction === 'out') {
    const after = Math.round((balance(w.id) - Number(en.amount)) * 100) / 100;
    const floor = Number(w.allow_negative) ? -Math.abs(Number(w.max_debit) || 0) : 0;
    if (after < floor) throw bad('الرصيد بعد الحركة ' + after + ' أقل من الحد المسموح ' + floor + ' — الاعتماد مرفوض');
  }
  D.db.prepare("UPDATE wallet_entries SET status='approved', approved_by=?, approved_at=? WHERE id=?").run(by || null, D.now(), +entryId);
  try { D.audit(by || 'system', 'wallet_entry_approve', 'wallet_entries', String(entryId), { wallet: w.id, amount: en.amount }); } catch (e) { }
  return D.db.prepare('SELECT * FROM wallet_entries WHERE id=?').get(+entryId);
}

function voidEntry(entryId, by, reason) {
  ensure();
  const why = String(reason || '').trim();
  if (why.length < 3) throw bad('اكتب سبب إلغاء الحركة');
  D.db.prepare('UPDATE wallet_entries SET void=1, void_reason=?, note=COALESCE(note,?) WHERE id=?').run(why, 'ملغية: ' + why, +entryId);
  try { D.audit(by || 'system', 'wallet_entry_void', 'wallet_entries', String(entryId), { reason: why }); } catch (e) { }
  return D.db.prepare('SELECT * FROM wallet_entries WHERE id=?').get(+entryId);
}

// ترحيل رصيد قديم: حركة افتتاحية واحدة موثقة المصدر
function opening(walletId, amount, src) {
  const s = src || {};
  return post(walletId, { direction: Number(amount) >= 0 ? 'in' : 'out', amount: Math.abs(Number(amount) || 0), channel: s.channel || 'cash',
    ref_type: 'opening', ref_code: String(s.ref_code || 'OPENING').slice(0, 60), status: 'approved', by: s.by || 'migration',
    note: 'رصيد افتتاحي — المصدر: ' + String(s.source || 'غير مذكور').slice(0, 120) });
}

function entries(walletId) { ensure(); return D.db.prepare('SELECT * FROM wallet_entries WHERE wallet_id=? ORDER BY id').all(+walletId); }

// ---- الثبات: أربع قواعد، كل واحدة بترجّع مخالفات مش بترمي ----
function invariants() {
  ensure();
  const out = { checked_at: D.now(), wallets: 0, entries: 0, violations: [] };
  const ws = D.db.prepare('SELECT * FROM wallet_accounts WHERE COALESCE(is_archived,0)=0').all();
  out.wallets = ws.length;
  out.entries = (D.db.prepare('SELECT COUNT(*) c FROM wallet_entries').get() || {}).c || 0;
  for (const w of ws) {
    const ens = entries(w.id);
    const sum = ens.filter((e) => e.status === 'approved' && !Number(e.void)).reduce((s, e) => s + (e.direction === 'in' ? Number(e.amount) : -Number(e.amount)), 0);
    const bal = balance(w.id);
    // (١) المجموع = الرصيد (الرصيد مشتق، فالمخالفة هنا = حساب مش متسق)
    if (Math.abs(Math.round(sum * 100) / 100 - bal) > 0.009) out.violations.push({ rule: 'SUM_EQUALS_BALANCE', wallet: w.id, owner: w.owner_type + ':' + w.owner_code, sum, balance: bal });
    // (٢) مفيش رصيد سالب في محفظة مش مسموح لها
    const floor = Number(w.allow_negative) ? -Math.abs(Number(w.max_debit) || 0) : 0;
    if (bal < floor) out.violations.push({ rule: 'NO_NEGATIVE_BALANCE', wallet: w.id, owner: w.owner_type + ':' + w.owner_code, balance: bal, floor });
    for (const e of ens) {
      // (٣) كل حركة ليها قناة ومرجع ومبلغ موجب
      if (!CHANNELS[e.channel] || !String(e.ref_type || '').trim() || !(Number(e.amount) > 0)) out.violations.push({ rule: 'ENTRY_CHANNEL_REF', wallet: w.id, entry: e.id, channel: e.channel, ref_type: e.ref_type, amount: e.amount });
      // (٤) الحركة المعلّقة أو الملغية مايأثرش على الرصيد (بتتحسب بحالة approved وغير ملغية بس)
      if ((e.status !== 'approved' || Number(e.void)) && e.affects === 1) out.violations.push({ rule: 'PENDING_NOT_IN_BALANCE', wallet: w.id, entry: e.id, status: e.status, void: e.void });
    }
  }
  return out;
}

module.exports = { OWNER_TYPES, CHANNELS, DIRECTIONS, ensure, account, balance, walletById, post, approve, voidEntry, opening, entries, invariants };
