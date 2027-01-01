'use strict';
// قناة تحصيل: تحويل بنكي / إنستاباي / فودافون كاش.
//   التصميم كامل ومقفول عن العملاء بالفلاج (pay_transfer_enabled) لحد ما محمد يفتحه.
//   العميل يحوّل، يرسل رقم العملية + صورة الإيصال، والطلب يقف «مستني تأكيد التحويل» — غير مدفوع.
//   الحسابات فقط هي التي تؤكد أو ترفض: مطابقة المبلغ إجبارية قبل التأكيد، والرفض بسبب مكتوب،
//   وكل قرار باسم صاحبه ووقته في audit. لا أي تأكيد تلقائي.
const D = require('./db');
const EX = require('./extras');
const K = require('./compute');

const DEFAULT_CHANNELS = ['تحويل بنكي', 'إنستاباي', 'فودافون كاش'];
// 2026-12-14: القنوات بتتقرا من قايمة طرق الدفع في الإعدادات — مصدر واحد للحقيقة، والافتراضي التلاتة دي لو القايمة فاضية
function channels() { try { const s = D.getSettings(); const l = s && s.lists && s.lists.payment_methods; return Array.isArray(l) && l.length ? l.slice() : DEFAULT_CHANNELS.slice(); } catch (e) { return DEFAULT_CHANNELS.slice(); } }
const PENDING = 'مستني تأكيد التحويل';
const PAID = 'مدفوع';
const REJECTED = 'مرفوض';
const VOIDED = 'ملغى';   // ١ يناير ٢٠٢٧: تحويل مؤكد اتلغى — القيد بيترجع ملغي والرصيد بيرجع
const CFG = 'pay_transfer_enabled';
const EPS = 0.01;

function ensure() {
  D.db.exec(`CREATE TABLE IF NOT EXISTS pay_transfer_accounts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    channel TEXT NOT NULL, holder TEXT, bank TEXT, account_no TEXT, iban TEXT, address TEXT, note TEXT,
    active INTEGER NOT NULL DEFAULT 1, updated_by TEXT, updated_at TEXT)`);
  // 2026-12-17 (بند 464): عمودين لتتبّع تغيّر الحساب البنكي — بوابة تأكيد المالك
  try { const haveA = new Set(D.db.prepare("PRAGMA table_info('pay_transfer_accounts')").all().map((r) => r.name));
    for (const [c, ty] of [['account_changed_at', 'TEXT'], ['account_no_prev', 'TEXT']]) if (!haveA.has(c)) D.db.exec('ALTER TABLE pay_transfer_accounts ADD COLUMN ' + c + ' ' + ty);
  } catch (e) { require('./procsafe').note('swallowed_write:paytransfer_migrate', e, { where: 'paytransfer.js:ensure' }); }
  // 2026-12-18: لو العمودين لسه مش موجودين، بوابة تغيير الحساب البنكي (بند 464) مش شغالة — نقف بدل ما نكمل من غيرها
  { const _now = new Set(D.db.prepare("PRAGMA table_info('pay_transfer_accounts')").all().map((r) => r.name));
    const _miss = ['account_changed_at', 'account_no_prev'].filter((c) => !_now.has(c));
    if (_miss.length) throw Object.assign(new Error('pay_transfer_accounts ناقص أعمدة: ' + _miss.join(', ') + ' — بوابة تغيير الحساب البنكي لن تعمل'), { status: 500, code: 'SCHEMA_MISSING' }); }
  D.db.exec(`CREATE TABLE IF NOT EXISTS client_transfers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    operation TEXT NOT NULL, party TEXT NOT NULL, amount REAL NOT NULL, cur TEXT NOT NULL DEFAULT 'EGP',
    channel TEXT NOT NULL, ref_no TEXT NOT NULL, transfer_ref TEXT NOT NULL, status TEXT NOT NULL, note TEXT,
    receipt_name TEXT, receipt_mime TEXT, receipt_size INTEGER, receipt_stored TEXT,
    created_by TEXT, created_at TEXT NOT NULL,
    decided_by TEXT, decided_at TEXT, decision_note TEXT, ledger_code TEXT)`);
  D.db.exec('CREATE INDEX IF NOT EXISTS ix_client_transfers_op ON client_transfers(operation)');
  D.db.exec('CREATE INDEX IF NOT EXISTS ix_client_transfers_status ON client_transfers(status)');
  D.db.exec('CREATE TABLE IF NOT EXISTS pay_transfer_cfg (k TEXT PRIMARY KEY, v TEXT)');
  // أرقام التحصيل: حدود يومية وشهرية وعدادات استخدام (بتترجع لصفر لوحدها مع تغيّر اليوم/الشهر)
  const have = new Set(D.db.prepare("PRAGMA table_info('pay_transfer_accounts')").all().map((r) => r.name));
  for (const [c, ty] of [['daily_limit', 'REAL'], ['monthly_limit', 'REAL'], ['used_today', 'REAL'], ['used_today_date', 'TEXT'], ['used_month', 'REAL'], ['used_month_key', 'TEXT']]) {
    if (!have.has(c)) D.db.exec('ALTER TABLE pay_transfer_accounts ADD COLUMN ' + c + ' ' + ty);
  }
  const haveT = new Set(D.db.prepare("PRAGMA table_info('client_transfers')").all().map((r) => r.name));
  for (const [c, ty] of [['pay_number_id', 'INTEGER'], ['pay_number', 'TEXT']]) {
    if (!haveT.has(c)) D.db.exec('ALTER TABLE client_transfers ADD COLUMN ' + c + ' ' + ty);
  }
}

// ---------- أرقام التحصيل والحدود ----------
const dayKey = () => String(D.now()).slice(0, 10);
const monthKey = () => String(D.now()).slice(0, 7);
const usedOf = (r) => ({
  today: r.used_today_date === dayKey() ? Number(r.used_today || 0) : 0,
  month: r.used_month_key === monthKey() ? Number(r.used_month || 0) : 0,
});
// أول رقم مفعّل عنده مساحة للمبلغ ده — من غير أي اختيار عشوائي
function pick(channel, amount) {
  up();
  const amt = Number(amount) || 0;
  const rows = D.db.prepare('SELECT * FROM pay_transfer_accounts WHERE channel=? AND active=1 ORDER BY id').all(String(channel));
  for (const r of rows) {
    const u = usedOf(r);
    if (r.daily_limit != null && u.today + amt > Number(r.daily_limit) + 1e-9) continue;
    if (r.monthly_limit != null && u.month + amt > Number(r.monthly_limit) + 1e-9) continue;
    return Object.assign({}, r, { used_today_now: u.today, used_month_now: u.month });
  }
  return null;
}
function numbers() {
  up();
  return D.db.prepare('SELECT * FROM pay_transfer_accounts ORDER BY id').all().map((r) => {
    const u = usedOf(r);
    return Object.assign({}, r, {
      used_today_now: u.today, used_month_now: u.month,
      daily_left: r.daily_limit == null ? null : Math.max(0, r2(Number(r.daily_limit) - u.today)),
      monthly_left: r.monthly_limit == null ? null : Math.max(0, r2(Number(r.monthly_limit) - u.month)),
      room: (r.daily_limit == null || u.today < Number(r.daily_limit)) && (r.monthly_limit == null || u.month < Number(r.monthly_limit)),
    });
  });
}
let ready = false;
const up = () => { if (!ready) { ensure(); ready = true; } };
try { setImmediate(() => { try { up(); } catch (e) { console.error('paytransfer tables:', e.message); } }); } catch (e) {}

const r2 = (n) => Math.round(Number(n) * 100) / 100;
const num = (v) => Number(String(v == null ? '' : v).replace(/[\u0660-\u0669]/g, (d) => '\u0660\u0661\u0662\u0663\u0664\u0665\u0666\u0667\u0668\u0669'.indexOf(d)).replace(/,/g, ''));

// ---------- الفلاج ----------
function enabled() { up(); const r = D.db.prepare('SELECT v FROM pay_transfer_cfg WHERE k=?').get(CFG); return !!(r && String(r.v) === '1'); }
function setEnabled(u, on) {
  up();
  D.db.prepare('INSERT INTO pay_transfer_cfg(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').run(CFG, on ? '1' : '0');
  D.audit(u.username, on ? 'pay_transfer_on' : 'pay_transfer_off', 'pay_transfer_cfg', CFG, null);
  D.bump();
  return enabled();
}

// ---------- حسابات الشركة التي تظهر للعميل ----------
const ACC_COLS = 'id,channel,holder,bank,account_no,iban,address,note,active,updated_by,updated_at';
function accounts(includeOff) {
  up();
  return D.db.prepare(`SELECT ${ACC_COLS} FROM pay_transfer_accounts` + (includeOff ? '' : ' WHERE active=1') + ' ORDER BY id').all();
}
function saveAccount(u, b, bad) {
  up();
  const channel = String(b.channel || '').trim();
  if (!channels().includes(channel)) throw bad('اختار نوع الحساب');
  const f = (k) => (b[k] == null || b[k] === '' ? null : String(b[k]).trim().slice(0, 120));
  const lim = (k) => (b[k] == null || b[k] === '' ? null : Math.max(0, r2(num(b[k]))));
  const id = b.id ? Number(b.id) : null;
  // 2026-12-19 (مراجعة أمنية — بند ٣): تغيير رقم الحساب اللي العملاء بتحوّل عليه كان متاح للمحاسب،
  //   وأعمدة account_changed_at/account_no_prev (اللي بوابة تأكيد المالك بتقراها) ماكانش حد بيكتبها —
  //   يعني بوابة «حساب اتغير = تأكيد المالك» عمرها ما اشتغلت. دلوقتي: أي تغيير في رقم الحساب/الآيبان
  //   = المالك أو مدير النظام بس، ويتسجل وقته والرقم القديم.
  let _accChg = null;
  if (id) {
    const _old = D.db.prepare('SELECT account_no, iban FROM pay_transfer_accounts WHERE id=?').get(id) || {};
    const _newNo = String(b.account_no == null ? '' : b.account_no).trim(), _oldNo = String(_old.account_no || '').trim();
    const _newIb = String(b.iban == null ? '' : b.iban).trim(), _oldIb = String(_old.iban || '').trim();
    if ((_newNo && _newNo !== _oldNo) || (_newIb && _newIb !== _oldIb)) {
      const _isOwnerAcc = (() => { try { return require('./backupx').ownerNames().includes(String(u.username || '').toLowerCase()); } catch (e) { return false; } })();
      if (!(String(u.role || '') === 'admin' || _isOwnerAcc)) { try { D.audit(u.username, 'pay_account_change_denied', 'pay_transfer_accounts', String(id), { channel, from: _oldNo, to: _newNo }); } catch (e) {} throw bad('تغيير رقم حساب التحويل (اللي العملاء بتحوّل عليه) للمالك أو مدير النظام بس.'); }
      _accChg = { at: D.now(), prev: _oldNo || null };
      D.audit(u.username, 'pay_account_changed', 'pay_transfer_accounts', String(id), { channel, from: _oldNo, to: _newNo, iban_changed: _newIb !== _oldIb });
    }
  }
  const vals = [channel, f('holder'), f('bank'), f('account_no'), f('iban'), f('address'), f('note'), b.active === false ? 0 : 1, lim('daily_limit'), lim('monthly_limit'), u.username, D.now()];
  if (id) {
    D.db.prepare('UPDATE pay_transfer_accounts SET channel=?,holder=?,bank=?,account_no=?,iban=?,address=?,note=?,active=?,daily_limit=?,monthly_limit=?,updated_by=?,updated_at=? WHERE id=?').run(...vals, id);
    if (_accChg) D.db.prepare('UPDATE pay_transfer_accounts SET account_changed_at=?, account_no_prev=? WHERE id=?').run(_accChg.at, _accChg.prev, id);
    D.audit(u.username, 'update', 'pay_transfer_accounts', String(id), { channel, active: b.active !== false, daily_limit: lim('daily_limit'), monthly_limit: lim('monthly_limit') });
  } else {
    const r = D.db.prepare('INSERT INTO pay_transfer_accounts(channel,holder,bank,account_no,iban,address,note,active,daily_limit,monthly_limit,updated_by,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)').run(...vals);
    D.audit(u.username, 'create', 'pay_transfer_accounts', String(r.lastInsertRowid), { channel, daily_limit: lim('daily_limit'), monthly_limit: lim('monthly_limit') });
  }
  D.bump();
  return accounts(true);
}

// ---------- المبلغ المستحق على الطلب ----------
function opInfo(code) {
  const t = D.db.prepare(`SELECT o.code, o.status, o.c_cur, o.delivery_date, o.start_date, f.client AS client
    FROM operations o LEFT JOIN offers f ON f.code=o.offer WHERE o.code=?`).get(String(code || '').trim());
  if (!t) return null;
  let due = 0, cinv = 0, camt = 0, cst = '';
  try {
    const c = K.computeAll();
    const o = c && c.maps && c.maps.ops ? c.maps.ops.get(t.code) : null;
    if (o) { due = Math.max(0, r2(o.crem || 0)); cinv = r2(o.cinv || 0); camt = r2(o.camt || 0); cst = o.cst || ''; }
  } catch (e) { /* الحساب مش متاح: بنرجع صفر وبنقولها في الواجهة */ }
  return { operation: t.code, status: t.status || '', client: t.client || '', cur: 'EGP', due, cinv, camt, cst };
}

function nextRef(operation) {
  up();
  const n = Number((D.db.prepare('SELECT COUNT(*) c FROM client_transfers WHERE operation=?').get(String(operation)).c) || 0);
  return String(operation) + '-T' + (n + 1);
}

function stateOf(operation) {
  up();
  const row = D.db.prepare('SELECT * FROM client_transfers WHERE operation=? ORDER BY id DESC LIMIT 1').get(String(operation || ''));
  if (!row) return null;
  return { id: row.id, status: row.status, transfer_ref: row.transfer_ref, amount: row.amount, channel: row.channel, at: row.created_at, note: row.decision_note || '' };
}

// ---------- العميل يبعت التحويل ----------
function create(u, partyCode, b, bad, forbid, nf) {
  up();
  if (!enabled()) throw forbid('قناة التحويل مقفولة حاليًا');
  const info = opInfo(b.operation);
  if (!info) throw nf('الطلب غير موجود');
  if (String(info.client) !== String(partyCode)) throw forbid('هذا الطلب ليس على حسابك');
  const channel = String(b.channel || '').trim();
  if (!channels().includes(channel)) throw bad('اختار طريقة الدفع');
  const amount = r2(num(b.amount));
  if (!(amount > 0)) throw bad('اكتب المبلغ الذي حوّلته');
  if (!(info.due > 0)) throw bad('هذا الطلب محصّل بالكامل — لا مبلغ مستحق عليه');
  const refNo = String(b.ref_no || '').trim().slice(0, 60);
  if (refNo.length < 3) throw bad('اكتب رقم عملية التحويل من البنك أو المحفظة');
  const pend = D.db.prepare('SELECT id FROM client_transfers WHERE operation=? AND status=?').get(info.operation, PENDING);
  if (pend) throw bad('هناك تحويل على هذا الطلب في انتظار التأكيد بالفعل. انتظر رد الحسابات.');
  const file = EX.storeUpload(b.file_name, b.data, bad, ['.jpg', '.jpeg', '.png', '.webp', '.pdf']);
  const ref = nextRef(info.operation);
  const note = String(b.note || '').trim().slice(0, 200);
  const now = D.now();
  let id = 0, picked = null;
  D.tx(() => {
    //     الرقم يُختار داخل نفس المعاملة، وعداداته تتحدث معه — لا رقم يُحسب مرتين
    picked = pick(channel, amount);
    if (!picked) { const e = new Error('لا رقم تحصيل متاح لـ' + channel + ' الآن (استُخدمت الحدود اليومية أو الشهرية). تواصل مع الحسابات.'); e.status = 400; throw e; }
    const r = D.db.prepare(`INSERT INTO client_transfers(operation,party,amount,cur,channel,ref_no,transfer_ref,status,note,receipt_name,receipt_mime,receipt_size,receipt_stored,pay_number_id,pay_number,created_by,created_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(info.operation, partyCode, amount, 'EGP', channel, refNo, ref, PENDING, note || null, file.name, file.mime, file.size, file.stored, picked.id, picked.address || picked.account_no || picked.iban || '', u.username, now);
    id = Number(r.lastInsertRowid);
    // 2026-12-17 (ملاحظة #٨): زيادة تراكمية ذرية بدل حساب القيمة المطلقة — تحويلين متزامنين ما يضيّعوش بعض.
    require('./moneyatomic').addUsage(D.db, picked.id, amount, dayKey(), monthKey());
    D.audit(u.username, 'client_transfer', 'client_transfers', String(id), { operation: info.operation, amount, channel, ref: refNo, transfer_ref: ref, number_tail: String(picked.address || picked.account_no || picked.iban || '').slice(-4) });
  }, 'immediate');
  D.bump();
  return { id, operation: info.operation, amount, channel, transfer_ref: ref, status: PENDING, due: info.due, match: Math.abs(amount - info.due) <= EPS, pay_number: picked ? (picked.address || picked.account_no || picked.iban || '') : '' };
}

function mine(partyCode) {
  up();
  return D.db.prepare('SELECT id,operation,amount,cur,channel,ref_no,transfer_ref,status,note,created_at,decided_at,decision_note FROM client_transfers WHERE party=? ORDER BY id DESC LIMIT 30').all(String(partyCode || ''));
}

// ---------- الحسابات ----------
function queue(status) {
  up();
  let _exp = 0;
  try { _exp = expireConfirms(); } catch (e) { _exp = -1; console.error('paytransfer expire tick: ' + ((e && e.message) || e)); }
  if (_exp === -1) {   // PAYTRANSFER-EXPIRE-ZERO: فشل الفحص بيتسجل تحذير صريح مش بيتبلع
    try { D.audit('system', 'client_transfer_expire_queue_warn', 'client_transfers', null, { note: 'expireConfirms failed — التحويلات المعلّقة لسه محتاجة فحص', hours: CONFIRM_HOURS() }); } catch (e) { }
    try { require('./procsafe').note('client_transfer_expire_queue_warn', new Error('expireConfirms failed'), { where: 'paytransfer.queue' }); } catch (e) { }
  }
  const st = status && status !== 'all' ? String(status) : PENDING;
  const rows = D.db.prepare('SELECT * FROM client_transfers WHERE status=? ORDER BY id ASC LIMIT 200').all(st);
  return rows.map((r) => {
    const info = opInfo(r.operation) || { due: null, cinv: null, camt: null, status: '', client: '' };
    const diff = info.due == null ? null : r2(r.amount - info.due);
    let name = r.party; try { const p = D.db.prepare('SELECT name FROM parties WHERE code=?').get(r.party); if (p && p.name) name = p.name; } catch (e) {}
    return Object.assign({}, r, { party_name: name, due: info.due, op_status: info.status, diff, match: diff != null && Math.abs(diff) <= EPS, receipt: !!r.receipt_stored });
  });
}

function get(id) { up(); return D.db.prepare('SELECT * FROM client_transfers WHERE id=?').get(Number(id)) || null; }

function receipt(res, id, url, nf) {
  up();
  const r = get(id);
  if (!r || !r.receipt_stored) throw nf('لا إيصال على هذا التحويل');
  return EX.sendStored(res, url, r.receipt_stored, r.receipt_name || 'receipt', nf);
}

function confirm(u, id, b, bad, nf, forbid) {
  up();
  const r = get(id);
  if (!r) throw nf('التحويل غير موجود');
  if (r.status !== PENDING) throw bad('هذا التحويل تم البتّ فيه بالفعل (' + r.status + ')');
  const info = opInfo(r.operation);
  if (!info) throw nf('الطلب غير موجود');
  const diff = r2(r.amount - info.due);
  // PARTIAL-PAYMENT-REJECTED (بند 292 · قرار محمد ٢٥ ديسمبر ٢٠٢٦): الدفعة الجزئية تتقبل.
  // اللي اتدفع فعلًا بيتسجل تحصيل على النقلة بالمبلغ المدفوع، والباقي يفضل مستحق زي ما هو —
  // مفيش تصفير ولا توزيع ولا أي قاعدة تقسيط/غرامة جديدة. الزيادة عن المستحق لسه مرفوضة (القرار عن الجزئي بس).
  const partial = diff < -EPS;
  const remaining = partial ? r2(-diff) : 0;
  if (diff > EPS) throw bad('المبلغ أكبر من المستحق على الطلب: المستحق ' + info.due + ' ج.م والمبلغ الذي حُوّل ' + r.amount + ' ج.م (الفرق ' + diff + '). راجع التحويل أو ارفضه بسبب مكتوب.');
  // 2026-12-17 (بند 464 — الخيار ب): تأكيد المالك مطلوب فوق السقف أو على حساب بنكي جديد/متغيّر
  { const gate = require('./ownerconfirm')({ db: D.db, audit: (uu, a, e, id, x) => D.audit(uu, a, e, id, x), roles: require('./moneyroles').APPROVE, settings: () => D.getSettings() || {}, now: () => D.now() });
    const acc = (accounts() || []).find((x) => x.channel === r.channel) || null;
    const v = gate.evaluate({ entity: 'client_transfers', amount: r.amount, requester: r.created_by || null, account: acc ? { changedAt: acc.account_changed_at, accountNo: acc.account_no, lastUsedAccountNo: acc.account_no_prev } : null });
    if (v.needed && !gate.isConfirmed('client_transfers', r.id)) {
      gate.request({ entity: 'client_transfers', entityId: r.id, amount: r.amount, cur: r.cur, reason: v.reason, requester: u.username, isTest: null, party: r.party, operation: r.operation });
      D.audit(u.username, 'client_transfer_hold', 'client_transfers', String(r.id), { amount: r.amount, reason: v.reason });
      return { ok: false, status: r.status, need_confirm: true, reason: v.reason, msg: 'هذا التحويل يحتاج تأكيد المالك قبل أن يتحول إلى قيد. سُجّل طلب التأكيد.' };
    } }
  const now = D.now();
  const today = String(now).slice(0, 10);
  let ledgerCode = null;
  D.tx(() => {
    ledgerCode = D.insert('ledger', {
      date: today, type: 'تحصيل من عميل', party: r.party, operation: r.operation,
      net: r.amount, currency: r.cur, method: r.channel, ref_no: r.transfer_ref,
      pay_proof: 'مرجع', pay_by: u.name || u.username, pay_at: today,
      notes: (r.channel + ' — مرجع التحويل ' + r.transfer_ref + ' · رقم العملية ' + r.ref_no + (partial ? ' · دفعة جزئية — المتبقي ' + remaining + ' ' + r.cur : '') + (r.note ? ' · ' + r.note : '')).slice(0, 400),
    }, u.username);
    D.db.prepare('UPDATE client_transfers SET status=?,decided_by=?,decided_at=?,decision_note=?,ledger_code=? WHERE id=?').run(PAID, u.username, now, b.note ? String(b.note).slice(0, 300) : null, ledgerCode, r.id);
    D.audit(u.username, 'client_transfer_confirm', 'client_transfers', String(r.id), { operation: r.operation, amount: r.amount, ledger: ledgerCode, transfer_ref: r.transfer_ref, partial: partial, due: info.due, remaining: remaining });
  });
  D.bump();
  return { ok: true, status: PAID, ledger: ledgerCode, transfer_ref: r.transfer_ref, partial: partial, due: info.due, paid: r.amount, remaining: remaining };
}

function reject(u, id, b, bad, nf) {
  up();
  const r = get(id);
  if (!r) throw nf('التحويل غير موجود');
  if (r.status !== PENDING) throw bad('هذا التحويل تم البتّ فيه بالفعل (' + r.status + ')');
  const why = String(b.reason || '').trim().slice(0, 300);
  if (why.length < 5) throw bad('اكتب سبب الرفض (5 أحرف على الأقل) — يُسجَّل باسمك ويُرسل إلى العميل');
  const now = D.now();
  D.tx(() => {
    D.db.prepare('UPDATE client_transfers SET status=?,decided_by=?,decided_at=?,decision_note=? WHERE id=?').run(REJECTED, u.username, now, why, r.id);
    D.db.prepare("DELETE FROM money_confirms WHERE entity='client_transfers' AND entity_id=?").run(String(r.id));   // 2026-12-18: جوه D.tx — البلع كان بيسيب تأكيدات قديمة والرفض بيكمل
    // المبلغ المحجوز على الرقم بيتحرر لأنه ما اتحصلش
    if (r.pay_number_id) {
      const n = D.db.prepare('SELECT * FROM pay_transfer_accounts WHERE id=?').get(Number(r.pay_number_id));
      if (n) {
        const uu = usedOf(n);
        const t = n.used_today_date === dayKey() ? Math.max(0, uu.today - r.amount) : uu.today;
        const m = n.used_month_key === monthKey() ? Math.max(0, uu.month - r.amount) : uu.month;
        D.db.prepare('UPDATE pay_transfer_accounts SET used_today=?,used_today_date=?,used_month=?,used_month_key=? WHERE id=?').run(t, dayKey(), m, monthKey(), n.id);
      }
    }
    D.audit(u.username, 'client_transfer_reject', 'client_transfers', String(r.id), { operation: r.operation, amount: r.amount, reason: why, transfer_ref: r.transfer_ref });
  });
  D.bump();
  return { ok: true, status: REJECTED };
}

// ١ يناير ٢٠٢٧ (عيب فلوس على برود): مفيش أي مسار كان بيلغي تحويل مؤكد — القيد اللي كتبه confirm() كان بيفضل حي
//   والرصيد يفضل متحسب. نفس نمط إلغاء دفعة الفاتورة/إيصال العربون: القيد بيتلغي جوّه نفس D.tx،
//   ولو القيد مش موجود الإلغاء يتوقف بدل ما نسيب التحويل ملغي والفلوس محسوبة.
function voidTransfer(u, id, b, bad, nf) {
  up();
  const r = get(id);
  if (!r) throw nf('التحويل غير موجود');
  if (r.status === VOIDED) throw bad('التحويل ملغي بالفعل');
  if (r.status !== PAID) throw bad('الإلغاء للتحويل المؤكد بس — الحالة الحالية: ' + r.status);
  const why = String((b && b.reason) || '').trim().slice(0, 300);
  if (why.length < 5) throw bad('اكتب سبب الإلغاء (5 أحرف على الأقل)');
  const lc = String(r.ledger_code || '').trim();
  if (!lc) throw bad('التحويل مش مربوط بقيد في الدفتر — مفيش حاجة تتلغي بأمان، راجع الدفتر الأول');
  const now = D.now();
  let out = null;
  D.tx(() => {
    const l = D.db.prepare("SELECT code, COALESCE(void,'') AS v FROM ledger WHERE code=?").get(lc);
    if (!l) throw bad('قيد التحويل (' + lc + ') مش موجود في دفتر اليومية — الإلغاء اتوقف عشان الكشف والدفتر يفضلوا متطابقين');
    const already = String(l.v).trim() === 'نعم';
    if (!already) D.db.prepare("UPDATE ledger SET void='نعم', notes=COALESCE(notes,'')||' — ملغى: '||? WHERE code=?").run(why, lc);
    out = { code: lc, already_void: already };
    // decided_by/decided_at بيفضلوا صاحب التأكيد — الإلغاء بيتسجل في decision_note وفي audit باسم اللي ألغى
    D.db.prepare('UPDATE client_transfers SET status=?, decision_note=? WHERE id=?').run(VOIDED, ('إلغاء: ' + why).slice(0, 300), r.id);
    // المبلغ المحجوز على رقم التحصيل بيتحرر — نفس منطق الرفض (الفلوس مش محصّلة)
    if (r.pay_number_id) {
      const n = D.db.prepare('SELECT * FROM pay_transfer_accounts WHERE id=?').get(Number(r.pay_number_id));
      if (n) {
        const uu = usedOf(n);
        const t = n.used_today_date === dayKey() ? Math.max(0, uu.today - r.amount) : uu.today;
        const m = n.used_month_key === monthKey() ? Math.max(0, uu.month - r.amount) : uu.month;
        D.db.prepare('UPDATE pay_transfer_accounts SET used_today=?,used_today_date=?,used_month=?,used_month_key=? WHERE id=?').run(t, dayKey(), m, monthKey(), n.id);
      }
    }
    D.audit(u.username, 'client_transfer_void', 'client_transfers', String(r.id), { operation: r.operation, amount: r.amount, ledger: lc, reason: why });
  });
  D.bump();
  return { ok: true, status: VOIDED, ledger: out, transfer_ref: r.transfer_ref };
}

// ---------- المسارات ----------
const ACC_ROLES = require('./moneyroles').TRANSFER_APPROVE;
const SEE_ROLES = require('./moneyroles').TRANSFER_SEE;

function clientPermsOk(u) {
  // 2026-12-17: صلاحية واحدة للتطبيق كله (portal.permsOf) بدل نسخة محلية افتراضها «مسموح».
  // القياس على قاعدة برود: الأربعة حسابات العملاء النشطين كلهم accounts=true أو owner — صفر تغيّر في الوصول.
  const p = require('./portal').permsOf(u);
  if (p.accounts === true) return true;
  //   2026-12-17 (قرار محمد): «owner» أيضًا يجب أن يكون صريحًا — الغياب ليس موافقة.
  // مقيس على برود: كل حسابات العملاء النشطين عندهم accounts:true أو owner:true صريح، فمفيش حساب بيتكسر.
  let raw = {};
  try { raw = JSON.parse(u.perms || '{}') || {}; } catch (e) { raw = {}; }
  return raw.owner === true;
}
function isClientParty(u) {
  try { const p = D.db.prepare('SELECT type FROM parties WHERE code=?').get(String(u.party || '')); return !!(p && String(p.type || '').startsWith('عميل')); } catch (e) { return false; }
}

async function route({ req, res, url, p, method, u, send, readBody, bad, forbid, nf }) {
  const client = p[0] === 'portal' && p[1] === 'transfer';
  const staff = p[0] === 'pay' && ['transfers', 'transfer-info', 'transfer-accounts', 'transfer-flag'].includes(p[1]);
  if (!client && !staff) return false;
  if (!u) throw forbid('سجّل الدخول الأول');
  const q = url.searchParams;

  if (client) {
    if (u.role !== 'portal' || !isClientParty(u)) throw forbid('قناة التحويل لحسابات العملاء');
    if (!clientPermsOk(u)) throw forbid('رفع إيصالات الدفع تحتاج صلاحية الحسابات. كلّم الشخص المفوَّض في مؤسستك.');
    if (method === 'GET' && p[2] === 'info') {
      const info = opInfo(q.get('operation'));
      if (!info) throw nf('الطلب غير موجود');
      if (String(info.client) !== String(u.party)) throw forbid('هذا الطلب ليس على حسابك');
      const on = enabled();
      const ch = String(q.get('channel') || '');
      const pv = on && channels().includes(ch) ? pick(ch, info.due) : null;
      // من غير `channel`: كل القنوات المفعّلة. من غيره كانت الشاشة بترجع فاضية
      //       والعميل لا يعرف إلى أين يحوّل.
      const accs = !on ? [] : (ch ? (channels().includes(ch) ? accounts(false).filter((a) => a.channel === ch) : []) : accounts(false));
      return send(res, 200, {
        enabled: on,
        operation: info.operation, due: info.due, cur: info.cur, cst: info.cst,
        ref: nextRef(info.operation),
        channel: ch || null,
        pay_number: pv ? (pv.address || pv.account_no || pv.iban || '') : '',
        no_number: !!(on && channels().includes(ch) && !pv),
        accounts: accs.map((a) => ({ id: a.id, channel: a.channel, holder: a.holder, bank: a.bank, account_no: a.account_no, iban: a.iban, address: a.address, note: a.note })),
        state: stateOf(info.operation),
      }), true;
    }
    if (method === 'GET' && p[2] === 'list') return send(res, 200, { rows: mine(u.party), enabled: enabled() }), true;
    if (method === 'POST' && !p[2]) {
      const b = await readBody(req, 12e6);
      return send(res, 200, create(u, u.party, b, bad, forbid, nf)), true;
    }
    throw nf();
  }

  if (!SEE_ROLES.includes(u.role)) throw forbid('تحويلات العملاء للحسابات والعمليات فقط');
  if (method === 'GET' && p[1] === 'transfers' && p[2] === 'receipt') return receipt(res, p[3] || p[2], url, nf), true;
  if (method === 'GET' && p[1] === 'transfers') return send(res, 200, { enabled: enabled(), rows: queue(q.get('status') || PENDING) }), true;
  if (method === 'GET' && p[1] === 'transfer-info') {
    const info = opInfo(q.get('operation'));
    if (!info) throw nf('الطلب غير موجود');
    return send(res, 200, Object.assign({}, info, { enabled: enabled(), ref: nextRef(info.operation), accounts: accounts(true), state: stateOf(info.operation) })), true;
  }
  if (p[1] === 'transfer-accounts') {
    if (!ACC_ROLES.includes(u.role)) throw forbid('بيانات حسابات الشركة للحسابات والإدارة فقط');
    if (method === 'GET') return send(res, 200, { enabled: enabled(), accounts: accounts(true) }), true;
    if (method === 'POST') { const b = await readBody(req); return send(res, 200, { enabled: enabled(), accounts: saveAccount(u, b, bad) }), true; }
  }
  if (p[1] === 'transfer-flag' && method === 'POST') {
    if (u.role !== 'admin') throw forbid('فتح أو قفل القناة لمدير النظام فقط');
    const b = await readBody(req);
    return send(res, 200, { enabled: setEnabled(u, b.enabled === true) }), true;
  }
  if (method === 'POST' && p[1] === 'transfers' && p[3] === 'cancel-confirm') {   // 2026-12-17: إلغاء طلب التأكيد المعلّق بمسار تدقيق (مش رفض التحويل)
    const MR2 = require('./moneyroles'); const SC2 = require('./scope');
    if (!(MR2.APPROVE.includes(u.role) || (SC2.moneyBoss && SC2.moneyBoss(u)))) throw forbid('إلغاء طلب التأكيد للأدوار المالية المعتمدة أو المالك');
    const b3 = await readBody(req); const why3 = String((b3 && b3.reason) || '').trim().slice(0, 300);
    if (why3.length < 5) throw bad('اكتب سبب الإلغاء (5 حروف على الأقل)');
    const id3 = Number(p[2]); if (!id3) throw bad('حدد التحويل');
    const del = D.db.prepare("DELETE FROM money_confirms WHERE entity='client_transfers' AND entity_id=?").run(String(id3));
    if (!del.changes) throw nf('لا يوجد طلب تأكيد معلّق على هذا التحويل');
    D.audit(u.username, 'client_transfer_confirm_cancelled', 'client_transfers', String(id3), { reason: why3 });
    return send(res, 200, { ok: true, cancelled: true }), true;
  }
  if (method === 'POST' && p[1] === 'transfers' && p[3] === 'confirm-approve') {   // 2026-12-17 (بند 464): المالك يأكّد، والقيد بيتكتب بالمسار العادي بعدها
    const MR = require('./moneyroles'); const SC = require('./scope');
    if (!(MR.APPROVE.includes(u.role) || (SC.moneyBoss && SC.moneyBoss(u)))) throw forbid('تأكيد المالك للحسابات المالية فقط');
    const b2 = await readBody(req); const id2 = Number(p[2]); if (!id2) throw bad('حدد التحويل');
    const gate = require('./ownerconfirm')({ db: D.db, audit: (uu, a, e, id, x) => D.audit(uu, a, e, id, x), roles: MR.APPROVE, settings: () => D.getSettings() || {}, now: () => D.now() });
    const res2 = gate.confirm({ entity: 'client_transfers', entityId: id2, user: u.username, role: u.role, note: b2 && b2.note });
    if (!res2 || !res2.ok) throw forbid((res2 && res2.msg) || 'التأكيد غير مسموح');
    D.audit(u.username, 'client_transfer_confirmed', 'client_transfers', String(id2), { note: (b2 && b2.note) || null });
    return send(res, 200, { ok: true, confirmed: true }), true;
  }
  if (method === 'POST' && p[1] === 'transfers' && p[3] === 'confirm') {
    if (!ACC_ROLES.includes(u.role)) throw forbid('تأكيد التحويلات للحسابات فقط');
    const b = await readBody(req);
    return send(res, 200, confirm(u, p[2], b, bad, nf, forbid)), true;
  }
  if (method === 'POST' && p[1] === 'transfers' && p[3] === 'reject') {
    if (!ACC_ROLES.includes(u.role)) throw forbid('رفض التحويلات للحسابات فقط');
    const b = await readBody(req);
    return send(res, 200, reject(u, p[2], b, bad, nf)), true;
  }
  // ١ يناير ٢٠٢٧: إلغاء تحويل مؤكد — بيلغي القيد المرتبط ويرجّع الرصيد زي ما كان
  if (method === 'POST' && p[1] === 'transfers' && p[3] === 'void') {
    if (!ACC_ROLES.includes(u.role)) throw forbid('إلغاء التحويلات المؤكدة للحسابات بس');
    const b = await readBody(req);
    return send(res, 200, voidTransfer(u, p[2], b, bad, nf)), true;
  }
  throw nf();
}

// بند 464 (إصلاح 2026-12-17): الدالتين دول كانوا مستخدمين في السطر 195 وفي قائمة التصدير
// من غير تعريف على برود — الموديول كان بيرمي ReferenceError عند التحميل ويرجّع 500 على أي مسار بيحمّله.
const CONFIRM_HOURS = () => { const v = Number(D.getSettings().money_confirm_hours); return Number.isFinite(v) && v > 0 ? v : 24; };
function expireConfirms() {
  try {
    const cut = new Date(Date.now() - CONFIRM_HOURS() * 3600e3).toISOString();
    const rows = D.db.prepare("SELECT entity_id, requested_at FROM money_confirms WHERE entity='client_transfers' AND confirmed_at IS NULL AND requested_at < ?").all(cut);
    for (const x of rows) {
      const r = get(Number(x.entity_id)); if (!r || r.status !== PENDING) { D.db.prepare("DELETE FROM money_confirms WHERE entity='client_transfers' AND entity_id=?").run(String(x.entity_id)); continue; }
      D.db.prepare('UPDATE client_transfers SET status=?,decided_by=?,decided_at=?,decision_note=? WHERE id=?').run(REJECTED, 'system', D.now(), 'انتهت المهلة — اترفض تلقائيًا', r.id);
      D.db.prepare("DELETE FROM money_confirms WHERE entity='client_transfers' AND entity_id=?").run(String(x.entity_id));
      D.audit('system', 'client_transfer_expired', 'client_transfers', String(r.id), { hours: CONFIRM_HOURS(), requested_at: x.requested_at });
    }
    return rows.length;
  } catch (e) {
    // 2026-12-25 (PAYTRANSFER-EXPIRE-SILENT): كان بيرجّع 0 = «صفر تحويلات منتهية» في السكوت،
    // فتحويلات معلّقة تفضل معلّقة بلا رفض ولا أثر.
    // ٢٦ ديسمبر ٢٠٢٦ (PAYTRANSFER-EXPIRE-ZERO): الرمي كان بيوقّع المستدعي — بقى -1 = «الفحص نفسه فشل»،
    // وده مش رقم كدب: 0 = اتنفّذ ومفيش حاجة انتهت · -1 = الفحص وقع. مسجّل في audit وprocsafe وstderr.
    try { D.audit('system', 'client_transfer_expire_failed', 'client_transfers', null, { error: String((e && e.message) || e).slice(0, 200) }); } catch (x) { }
    try { require('./procsafe').note('client_transfer_expire_failed', e, { where: 'paytransfer.expireConfirms' }); } catch (x) { }
    console.error('paytransfer expireConfirms: ' + ((e && e.message) || e));
    return -1;
  }
}

module.exports = { clientPermsOk, CHANNELS: DEFAULT_CHANNELS, channels, PENDING, PAID, REJECTED, VOIDED, CFG, route, numbers, pick, ensure, enabled, setEnabled, accounts, saveAccount, opInfo, nextRef, stateOf, create, mine, queue, get, receipt, confirm, reject, voidTransfer, expireConfirms, CONFIRM_HOURS };
