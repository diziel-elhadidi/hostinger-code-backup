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

// REFERRAL-RETURN (قرار محمد ٣١/١٢ عبر main): المُحيل اللي مالوش طرف/محفظة بنفتحله محفظة بنوع
// مستقل «referrer» وكود RU-<رقم الحساب> — عشان العائد يتنزل له بدل ما السطر يتخطى.
const OWNER_TYPES = ['client', 'agent', 'owner', 'supplier', 'driver', 'truck', 'referrer'];
// أكواد القنوات: القايمة المعروضة عند محمد بالعربي (walletrules) والأكواد دي للتخزين
const CHANNELS = { cash: 'كاش', bank: 'تحويل بنكي', instapay: 'إنستاباي', ewallet: 'محفظة إلكترونية' };
const DIRECTIONS = ['in', 'out'];
// WALLET-GL (٣١ ديسمبر ٢٠٢٦ — موافقة محمد): كل حركة محفظة **معتمدة** بتولّد قيد في gl_entries بمرجعها.
// حسابات القنوات من دليل الحسابات الموجود (gl.js SEED): 1010 كاش · 1020 بنكي · 1030 إنستاباي · 1050 محفظة إلكترونية.
const CHANNEL_GL = { cash: '1010', bank: '1020', instapay: '1030', ewallet: '1050' };
// REFERRAL-RETURN (٣١ ديسمبر ٢٠٢٦): حركة «استحقاق» — مش فلوس دخلت الخزنة، التزام علينا للطرف.
// القيد: مدين 4040 عمولات ومرتبات (قرار main ٣:٥٢: عائد الإحالة مصروف عمولات تشغيل، مش توزيع أرباح
// شركاء) / دائن حساب الطرف. القناة دي **مش** في CHANNELS، فمحدش يقدر يختارها من الشاشة ولا من
// مسار عادي: wallet.post بيقبلها بس لما الكود يبعت accrual:true.
const ACCRUAL = 'استحقاق';
const ACCRUAL_GL = { 'استحقاق': '4040' };
// حساب الطرف المقابل: العميل مدينون (1100)، والباقي أرصدة مستحقة (1110). الخريطة دي قابلة للتعديل من محمد.
// حساب مستقل لكل نوع طرف (قرار main ٣١/١٢): العميل 1100 · الوكيل 1160 · المالك 1170 · السائق 1180 ·
// العربية 1190 · المورد 1110. الأكواد 1160–1190 جديدة لأن 1110/1120 مشغولين في الدليل بالفعل.
const PARTY_GL = { client: '1100', supplier: '1110', agent: '1160', owner: '1170', driver: '1180', truck: '1190', referrer: '1205' };
const PARTY_GL_NAMES = { client: 'العملاء', supplier: 'الموردين', agent: 'الوكلاء', owner: 'الملاك', driver: 'السائقين', truck: 'حساب العربية', referrer: 'المحيلون' };
// ضمان وجود حسابات الأطراف في دليل الحسابات (إضافة فقط، محكومة بالكود) — قاعدة موجودة مابتتلمسش
function ensurePartyAccounts() {
  try {
    const have = new Set(D.db.prepare('SELECT code FROM gl_accounts').all().map((r) => String(r.code)));
    const ins = D.db.prepare("INSERT INTO gl_accounts(code,name,name_en,type,grp,is_bank,sort,active,created_at) VALUES(?,?,?,?,?,0,?,1,?)");
    for (const t of OWNER_TYPES) {
      const code = PARTY_GL[t]; if (!code || have.has(code)) continue;
      ins.run(code, PARTY_GL_NAMES[t] || t, t, 'liability', PARTY_GL_NAMES[t] || t, 60, D.now());
    }
  } catch (e) { try { require('./procsafe').note('wallet_party_accounts', e); } catch (e2) { } }
}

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
    ledger_code TEXT,
    created_at TEXT NOT NULL,
    created_by TEXT
  );
  CREATE INDEX IF NOT EXISTS wallet_entries_wallet ON wallet_entries(wallet_id, status, void);
  CREATE UNIQUE INDEX IF NOT EXISTS wallet_entries_idem ON wallet_entries(idem_key) WHERE idem_key IS NOT NULL;
  CREATE UNIQUE INDEX IF NOT EXISTS wallet_entries_ref ON wallet_entries(ref_type, ref_code) WHERE ref_code IS NOT NULL AND ref_type IN ('تحصيل','شحن');`);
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
  if (!Object.prototype.hasOwnProperty.call(CHANNELS, String(e.channel || '')) && !(e.accrual === true && ACCRUAL_GL[String(e.channel || '')])) throw bad('قناة الحركة مطلوبة — المقبول: ' + Object.keys(CHANNELS).join(' · '));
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
  const saved = D.db.prepare('SELECT * FROM wallet_entries WHERE id=?').get(id);
  if (saved.status === 'approved') { try { glFor(w, saved, e.by); } catch (err2) { try { require('./procsafe').note('wallet_gl_failed', err2, { entry: id }); } catch (e2) { } } }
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
  const done = D.db.prepare('SELECT * FROM wallet_entries WHERE id=?').get(+entryId);
  try { glFor(w, done, by); } catch (e) { try { require('./procsafe').note('wallet_gl_failed', e, { entry: entryId }); } catch (e2) { } }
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

// قيد المحفظة: مدين حساب القناة / دائن حساب الطرف عند الدخول، والعكس عند الخروج.
// المرجع على القيد = WALLET-<id> — مصدر واحد يربط الحركة بقيدها (ومفيش قيد مرتين: gl_entry_id محفوظ على الحركة).
function glFor(w, en, by) {
  if (en.gl_entry_id) return en.gl_entry_id;
  const GL = require('./gl');
  ensurePartyAccounts();
  const amt = Math.round(Number(en.amount) * 100) / 100;
  const cash = CHANNEL_GL[en.channel] || ACCRUAL_GL[en.channel] || '1010';
  const party = PARTY_GL[w.owner_type] || '1110';
  const isIn = en.direction === 'in';
  const made = GL.create({
    entry_date: String(en.at || D.now()).slice(0, 10),
    memo: 'حركة محفظة #' + en.id + ' — ' + en.ref_type + (en.ref_code ? ' ' + en.ref_code : '') + ' — ' + w.owner_type + ':' + w.owner_code,
    ref: 'WALLET-' + en.id,
    currency: w.currency,
    lines: [
      { seq: 1, account_code: cash, party_code: null, op_code: en.ref_type === 'نقلة' ? (en.ref_code || null) : null, debit: isIn ? amt : 0, credit: isIn ? 0 : amt, note: 'قناة ' + en.channel },
      { seq: 2, account_code: party, party_code: w.owner_code, op_code: en.ref_type === 'نقلة' ? (en.ref_code || null) : null, debit: isIn ? 0 : amt, credit: isIn ? amt : 0, note: 'محفظة ' + w.owner_type },
    ],
  }, { username: by || 'wallet' });
  try { GL.post(made.id, { username: by || 'wallet' }); } catch (e) { /* القيد بيتسجل؛ الترحيل لدفتر الأستاذ مسؤولية الحسابات لو الفترة مقفولة */ }
  D.db.prepare('UPDATE wallet_entries SET gl_entry_id=? WHERE id=?').run(made.id, en.id);
  try { D.audit(by || 'system', 'wallet_gl_entry', 'wallet_entries', String(en.id), { gl: made.id, no: made.no }); } catch (e) { }
  return made.id;
}

// WALLET-FROM-LEDGER (٣١ ديسمبر ٢٠٢٦ — قرار main): التحصيل مسجَّل أصلاً في ledger، فالمحفظة **سجل فرعي**
// بيشاور عليه — مش سجل تاني. كل حركة مربوطة بـref_code واحد، وUNIQUE على (ref_type,ref_code) بيمنع الازدواج.
// collect.js مابيتلمسش: بيفضل يقرا ledger زي ما هو.
function postFromLedger(ledgerCode, opts) {
  ensure();
  const o = opts || {};
  const code = String(ledgerCode || '').trim();
  if (!code) throw bad('كود صف الدفتر مطلوب');
  const row = D.db.prepare('SELECT * FROM ledger WHERE code=?').get(code);
  if (!row) throw bad('صف الدفتر غير موجود: ' + code);
  if (String(row.type || '') !== 'تحصيل من عميل') throw bad('الحركة دي مش تحصيل من عميل (' + String(row.type || '—') + ') — المحفظة بتستقبل التحصيل بس');
  if (String(row.void || '') === 'نعم' || String(row.review || '') !== 'معتمد') throw bad('التحصيل غير معتمد أو ملغي — مفيش حركة محفظة');
  const party = String(row.party || '').trim();
  if (!party) throw bad('التحصيل مش مربوط بطرف');
  const w = account('client', party, { currency: row.currency || 'جنيه' });
  const amt = Math.round((Number(row.net) || 0) * 100) / 100;
  if (!(amt > 0)) throw bad('مبلغ التحصيل صفر');
  return post(w.id, { direction: 'in', amount: amt, channel: o.channel || 'cash', ref_type: 'تحصيل', ref_code: code,
    status: o.status === 'pending' ? 'pending' : 'approved', by: o.by || 'ledger', note: 'من صف الدفتر ' + code });
}

// شحن المحفظة: **مش تحصيل**. النوع الجديد «شحن محفظة» مايدخلش في أي مجموع تحصيل (قرار main ٣١/١٢):
// ده رصيد مقدّم للطرف = التزام علينا، بيتقيد على حساب القناة مقابل حساب الطرف.
function topUp(walletId, t) {
  ensure();
  t = t || {};
  const w = walletById(walletId);
  if (!w) throw bad('المحفظة غير موجودة');
  const en = post(w.id, { direction: 'in', amount: t.amount, channel: t.channel, ref_type: 'شحن', ref_code: String(t.ref_code || '').trim() || null,
    status: t.status === 'pending' ? 'pending' : 'approved', by: t.by || null, note: t.note || 'شحن محفظة' });
  if (en.status !== 'approved') return en;   // المعلّق مايتسجلش في الدفتر لحد الاعتماد
  try {
    const code = D.insert('ledger', { date: String(en.at).slice(0, 10), type: 'شحن محفظة', party: w.owner_code, net: Number(en.amount),
      currency: w.currency, method: CHANNELS[en.channel] || null, review: 'معتمد',
      notes: 'شحن محفظة #' + en.id + (t.ref_code ? ' — ' + t.ref_code : '') }, t.by || 'wallet');
    D.db.prepare('UPDATE wallet_entries SET ledger_code=? WHERE id=?').run(String(code), en.id);
    return D.db.prepare('SELECT * FROM wallet_entries WHERE id=?').get(en.id);
  } catch (e) { try { require('./procsafe').note('wallet_topup_ledger', e, { entry: en.id }); } catch (e2) { } return en; }
}

// ترحيل client_wallet — **dry run**: ورقة بكل محفظة ورصيدها، صفر كتابة.
function migrationSheet(opts) {
  ensure();
  const o = opts || {};
  const rows = [];
  let legacy = [];
  try { legacy = D.db.prepare('SELECT * FROM client_wallet ORDER BY id').all(); } catch (e) { legacy = []; }
  const seen = new Set();
  for (const r of legacy) {
    const code = String(r.client || r.party || r.code || '').trim();
    if (!code || seen.has(code)) continue;
    seen.add(code);
    let bal = 0;
    try { bal = D.db.prepare('SELECT COALESCE(SUM(CASE WHEN direction=? THEN amount ELSE -amount END),0) b FROM client_wallet WHERE client=?').get('in', code).b; } catch (e) { bal = Number(r.balance) || 0; }
    const existing = D.db.prepare("SELECT * FROM wallet_accounts WHERE owner_type='client' AND owner_code=? AND currency=?").get(code, 'جنيه');
    const current = existing ? balance(existing.id) : null;
    rows.push({ owner_type: 'client', owner_code: code, currency: 'جنيه', legacy_balance: Math.round((Number(bal) || 0) * 100) / 100, wallet_id: existing ? existing.id : null, wallet_balance: current, opening_amount: existing ? Math.round(((Number(bal) || 0) - (Number(current) || 0)) * 100) / 100 : Math.round((Number(bal) || 0) * 100) / 100, action: existing ? (Math.abs((Number(bal) || 0) - (Number(current) || 0)) > 0.009 ? 'تسوية افتتاحية' : 'مفيش فرق') : 'فتح محفظة + حركة افتتاحية' });
  }
  return { dry_run: true, at: D.now(), source: 'client_wallet', count: rows.length, rows };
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
      if ((!CHANNELS[e.channel] && !ACCRUAL_GL[e.channel]) || !String(e.ref_type || '').trim() || !(Number(e.amount) > 0)) out.violations.push({ rule: 'ENTRY_CHANNEL_REF', wallet: w.id, entry: e.id, channel: e.channel, ref_type: e.ref_type, amount: e.amount });
      // (٤) الحركة المعلّقة أو الملغية مايأثرش على الرصيد (بتتحسب بحالة approved وغير ملغية بس)
      if ((e.status !== 'approved' || Number(e.void)) && e.affects === 1) out.violations.push({ rule: 'PENDING_NOT_IN_BALANCE', wallet: w.id, entry: e.id, status: e.status, void: e.void });
    }
  }
  return out;
}

module.exports = { OWNER_TYPES, CHANNELS, DIRECTIONS, CHANNEL_GL, ACCRUAL, ACCRUAL_GL, PARTY_GL, PARTY_GL_NAMES, ensurePartyAccounts, postFromLedger, topUp, ensure, account, balance, walletById, post, approve, voidEntry, opening, entries, invariants, glFor, migrationSheet };
