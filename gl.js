'use strict';
// دفتر الأستاذ: قيود اليومية اليدوية.
// إضافة فوق الدفتر المشتق في journal.js: القيود المشتقة زي ما هي (محسوبة)، والقيود اليدوية بتتخزن هنا
// وبتتضاف لعرض الدفتر عبر entries() — journal.js بينده عليها في آخر build() ومش بيتغير أي قيد مشتق.
const D = require('./db'); const M = require('./meta');

const N = (v) => { const n = Number(String(v == null ? '' : v).replace(/[,٬\s]/g, '')); return isFinite(n) ? n : 0; };
const r2 = (v) => Math.round((N(v) + Number.EPSILON) * 100) / 100;
const BASE = M.BASE_CUR;
const WRITE_ROLES = ['admin', 'accountant', 'fin_mgr'];
const READ_ROLES = ['admin', 'executive', 'accountant', 'fin_mgr'];
const nowISO = () => new Date().toISOString();
const err = (code, m) => { const e = new Error(m); e.status = code; return e; };
// صيغة صفوف الاختبار المعتمدة في النظام: «بيانات اختبار» في آخر البيان (نفس المستخدم في النقلات والأوامر)
const TST = 'بيانات اختبار';
// سجل الإجراءات: كل كتابة على القيود اليدوية بتتسجل في action_log زي أي كتابة تانية
const logAct = (action, e, extra) => { try { const ref = e && (e.no || (e.id != null ? 'gl:' + e.id : '')); require('./actionlog').log(Object.assign({ action, entity: 'gl_entries', entity_id: ref || null, surface: 'system' }, extra || {})); } catch (x) { console.error('gl.alog', x.message); try { require('./actionlog').fallbackWrite(Object.assign({ action, entity: 'gl_entries', entity_id: (e && (e.no || (e.id != null ? 'gl:' + e.id : ''))) || null, surface: 'system' }, extra || {}), x); } catch (y) { } } };

// 2026-12-25 (بند «سجل تدقيق لكل حركة مالية»): كل كتابة على القيود اليدوية بتتسجل كمان في جدول التدقيق الموحّد `audit`
// بنفس شكل paytransfer.js/invoices.js: مين · إيه · على أي قيد · القيمة قبل وبعد. فوق action_log — مش بداله
// (action_log سجل حركة، وaudit سجل التدقيق الموحّد اللي باقي الموديولات بتكتب فيه).
// فشل كتابة التدقيق مايعطّلش الكتابة الأصلية (نفس قاعدة GOV-003) — بس بيطلع في اللوج وبيتكتب في ملف الطوارئ.
const auditGl = (u, action, e, detail) => {
  const code = (e && (e.no || (e.id != null ? 'gl:' + e.id : ''))) || null;
  const who = (u && u.username) || 'system';
  try { D.audit(who, action, 'gl_entries', code, detail || null); }
  catch (x) {
    console.error('gl.audit ' + action + ' ' + code + ': ' + (x && x.message));
    try { require('./actionlog').fallbackWrite({ action: 'audit_' + action, entity: 'gl_entries', entity_id: code, surface: 'system' }, x); } catch (y) { }
  }
};

// دليل الحسابات الابتدائي: نفس أسماء الحسابات التي يستخدمها الدفتر المشتق،
// بنفس التجميع (grp) — حتى يجمع ميزان المراجعة الاثنين في سطر واحد.
// [code, name, name_en, type, grp, is_bank, sort]
const SEED = [
  ['1000', 'النقدية', 'Cash', 'asset', 'النقدية', 0, 10],
  ['1010', 'النقدية — كاش', 'Cash on hand', 'asset', 'النقدية', 0, 11],
  ['1020', 'النقدية — تحويل بنكي', 'Cash — bank transfer', 'asset', 'النقدية', 1, 12],
  ['1030', 'النقدية — إنستاباي', 'Cash — InstaPay', 'asset', 'النقدية', 1, 13],
  ['1040', 'النقدية — شيك', 'Cash — cheque', 'asset', 'النقدية', 1, 14],
  ['1050', 'النقدية — محفظة إلكترونية', 'Cash — e-wallet', 'asset', 'النقدية', 1, 15],
  ['1100', 'العملاء', 'Accounts receivable', 'asset', 'العملاء', 0, 20],
  ['1110', 'الموردين', 'Accounts payable', 'liability', 'الموردين', 0, 21],
  ['1120', 'موردين تحت التسوية', 'Suppliers under settlement', 'liability', 'موردين تحت التسوية', 0, 22],
  ['1200', 'عُهد على نقلات غير مسعّرة', 'Custody on unpriced trips', 'asset', 'عُهد على نقلات غير مسعّرة', 0, 23],
  ['2000', 'ضريبة القيمة المضافة', 'VAT', 'liability', 'ضريبة القيمة المضافة', 0, 30],
  ['2010', 'ضرائب مخصومة من العملاء (لنا عند المصلحة)', 'WHT receivable', 'asset', 'ضرائب مخصومة من العملاء (لنا عند المصلحة)', 0, 31],
  ['2020', 'ضرائب خصم وتحصيل (مستحقة للمصلحة)', 'WHT payable', 'liability', 'ضرائب خصم وتحصيل (مستحقة للمصلحة)', 0, 32],
  ['2030', 'تسويات ضريبية', 'Tax settlements', 'liability', 'تسويات ضريبية', 0, 33],
  ['3000', 'إيرادات النقل', 'Transport revenue', 'revenue', 'إيرادات النقل', 0, 40],
  ['3010', 'إيرادات أخرى', 'Other revenue', 'revenue', 'إيرادات أخرى', 0, 41],
  ['3020', 'إيرادات عمولات', 'Commission revenue', 'revenue', 'إيرادات عمولات', 0, 42],
  ['3030', 'إيرادات تأمين بضاعة', 'Cargo insurance revenue', 'revenue', 'إيرادات تأمين بضاعة', 0, 43],
  ['3040', 'إيرادات أوامر شغل لم تُنفذ بعد', 'Deferred work-order revenue', 'revenue', 'إيرادات أوامر شغل لم تُنفذ بعد', 0, 44],
  ['4000', 'تكلفة النقل', 'Transport cost', 'expense', 'تكلفة النقل', 0, 50],
  ['4010', 'تكاليف موردين أخرى', 'Other supplier costs', 'expense', 'تكاليف موردين أخرى', 0, 51],
  ['4020', 'تكلفة تأمين بضاعة', 'Cargo insurance cost', 'expense', 'تكلفة تأمين بضاعة', 0, 52],
  ['4030', 'مصروفات عامة', 'General expenses', 'expense', 'مصروفات عامة', 0, 53],
  ['4040', 'عمولات ومرتبات', 'Salaries and commissions', 'expense', 'عمولات ومرتبات', 0, 54],
  ['2100', 'أرباح موزعة مستحقة للشركاء', 'Partner profit distributions payable', 'liability', 'أرباح موزعة مستحقة للشركاء', 0, 25],
  ['5000', 'مستحق لشركات التأمين', 'Due to insurers', 'liability', 'مستحق لشركات التأمين', 0, 60],
  ['6000', 'رأس المال', 'Capital', 'equity', 'رأس المال', 0, 70],
  ['6010', 'أرباح مرحلة', 'Retained earnings', 'equity', 'أرباح مرحلة', 0, 71],
  ['6020', 'توزيعات أرباح الشركاء', 'Partner profit distributions', 'equity', 'توزيعات أرباح الشركاء', 0, 72],
  ['7000', 'قيود تسوية معلقة', 'Suspense', 'asset', 'قيود تسوية معلقة', 0, 80],
  // 2026-12-27 (بنود ٢٥٠٦–٢٥٢٤ · المحفظة الأم): حسابات الحركة المالية للمحفظة — إضافي، الأكواد القديمة زي ما هي.
  ['1130', 'مديونية عربيات/ملاك', 'Trucks and owners receivable', 'asset', 'مديونية عربيات/ملاك', 0, 24],
  ['1210', 'وقود مدفوع مقدمًا', 'Prepaid fuel', 'asset', 'وقود مدفوع مقدمًا', 0, 26],
  ['2110', 'أرصدة أطراف مقدمة — أم', 'Party prepaid balances', 'liability', 'أرصدة أطراف مقدمة', 0, 27],
  ['2111', 'أرصدة أطراف مقدمة — وقود', 'Party prepaid balances — fuel', 'liability', 'أرصدة أطراف مقدمة', 0, 28],
  ['2112', 'أرصدة أطراف مقدمة — رسوم طريق', 'Party prepaid balances — road fees', 'liability', 'أرصدة أطراف مقدمة', 0, 29],
  ['2113', 'أرصدة أطراف مقدمة — خدمات ديزل', 'Party prepaid balances — diesel services', 'liability', 'أرصدة أطراف مقدمة', 0, 35]
];

let _ready = false;
function ensure() {
  if (_ready) return;
  const db = D.db;
  db.prepare("CREATE TABLE IF NOT EXISTS gl_accounts (code TEXT PRIMARY KEY, name TEXT NOT NULL, name_en TEXT, type TEXT NOT NULL DEFAULT 'asset', grp TEXT, parent_code TEXT, currency TEXT, is_bank INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1, sort INTEGER NOT NULL DEFAULT 100, note TEXT, created_at TEXT)").run();
  db.prepare("CREATE TABLE IF NOT EXISTS gl_entries (id INTEGER PRIMARY KEY AUTOINCREMENT, no TEXT UNIQUE, entry_date TEXT NOT NULL, memo TEXT, ref TEXT, source TEXT NOT NULL DEFAULT 'manual', status TEXT NOT NULL DEFAULT 'draft', reversal_of INTEGER, period TEXT, currency TEXT, total REAL NOT NULL DEFAULT 0, created_by TEXT, created_at TEXT, posted_by TEXT, posted_at TEXT, approved_by TEXT, approved_at TEXT, is_test INTEGER NOT NULL DEFAULT 0)").run();
  db.prepare("CREATE TABLE IF NOT EXISTS gl_lines (id INTEGER PRIMARY KEY AUTOINCREMENT, entry_id INTEGER NOT NULL, seq INTEGER NOT NULL DEFAULT 0, account_code TEXT NOT NULL, party_code TEXT, op_code TEXT, debit REAL NOT NULL DEFAULT 0, credit REAL NOT NULL DEFAULT 0, note TEXT)").run();
  db.prepare('CREATE INDEX IF NOT EXISTS gl_lines_entry ON gl_lines(entry_id)').run();
  db.prepare('CREATE INDEX IF NOT EXISTS gl_entries_date ON gl_entries(entry_date)').run();
  // كل مرة: الحسابات اللي ناقصة من الدليل الابتدائي بتتضاف (INSERT OR IGNORE) — الحسابات اللي المستخدم ضافها أو عدّلها ما بتتلمسش
  {
    const ins = db.prepare('INSERT OR IGNORE INTO gl_accounts (code,name,name_en,type,grp,is_bank,sort,created_at) VALUES (?,?,?,?,?,?,?,?)');
    const t = nowISO();
    for (const [code, name, en, type, grp, bank, sort] of SEED) ins.run(code, name, en, type, grp, bank, sort, t);
  }
  _ready = true;
}

const _pn = new Map();
function partyName(code) {
  if (!code) return '';
  if (_pn.has(code)) return _pn.get(code);
  let v = code;
  try { const p = D.db.prepare('SELECT name FROM parties WHERE code=?').get(code); if (p && p.name) v = p.name; } catch (e) { }
  _pn.set(code, v); return v;
}
function acctOf(code) {
  try { const a = D.db.prepare('SELECT code,name,name_en,type,grp,is_bank,active,sort FROM gl_accounts WHERE code=?').get(code); return a || null; } catch (e) { return null; }
}

// قيود اليومية اليدوية بصيغة journal.build() — حتى يدمجها الدفتر مع المشتقة
function entries(opts) {
  ensure();
  const showTest = !!(opts && opts.showTest);
  const sql = "SELECT * FROM gl_entries WHERE coalesce(status,'') <> 'void'" + (showTest ? '' : ' AND coalesce(is_test,0)=0') + ' ORDER BY entry_date, id';
  const rows = D.db.prepare(sql).all();
  const out = [];
  for (const e of rows) {
    const lines = D.db.prepare('SELECT * FROM gl_lines WHERE entry_id=? ORDER BY seq, id').all(e.id);
    if (!lines.length) continue;
    const ls = lines.map((l) => {
      const a = acctOf(l.account_code) || { name: l.account_code, grp: 'غير محدد' };
      const pn = l.party_code ? partyName(l.party_code) : '';
      return { account: pn ? a.name + ' — ' + pn : a.name, group: a.grp || a.name, party: l.party_code || null, debit: r2(l.debit), credit: r2(l.credit) };
    });
    out.push({
      id: e.id, manual: true, doc: e.no, ref: e.no, date: e.entry_date, kind: 'قيد يدوي', text: e.memo || '',
      cur: e.currency || BASE, lines: ls, status: e.status,
      pending: e.status === 'draft' || e.status === 'pending',
      reversal_of: e.reversal_of || null, created_by: e.created_by || null, is_test: e.is_test
    });
  }
  return out;
}

function detail(id) {
  ensure();
  const e = D.db.prepare('SELECT * FROM gl_entries WHERE id=?').get(+id);
  if (!e) return null;
  e.lines = D.db.prepare('SELECT * FROM gl_lines WHERE entry_id=? ORDER BY seq,id').all(e.id);
  for (const l of e.lines) { const a = acctOf(l.account_code); l.account_name = a ? a.name : l.account_code; l.party_name = partyName(l.party_code); }
  return e;
}

function list(opts) {
  ensure();
  const st = String((opts && opts.status) || '').trim();
  const showTest = !!(opts && opts.showTest);
  let sql = 'SELECT * FROM gl_entries WHERE 1=1';
  const args = [];
  if (st) { sql += ' AND status=?'; args.push(st); }
  if (!showTest) sql += ' AND coalesce(is_test,0)=0';
  sql += ' ORDER BY entry_date DESC, id DESC LIMIT 500';
  const rows = D.db.prepare(sql).all(...args);
  return rows.map((e) => { e.lines = D.db.prepare('SELECT * FROM gl_lines WHERE entry_id=? ORDER BY seq,id').all(e.id); return e; });
}

function cleanLines(raw) {
  if (!Array.isArray(raw) || !raw.length) throw err(400, 'القيد يجب أن يكون فيه سطر واحد على الأقل');
  const out = [];
  raw.forEach((l, i) => {
    const code = String((l && l.account_code) || '').trim();
    const d = r2(l && l.debit), c = r2(l && l.credit);
    if (!code && !d && !c) return;
    if (!code) throw err(400, 'السطر ' + (i + 1) + ': اختار الحساب');
    const a = acctOf(code);
    if (!a) throw err(400, 'السطر ' + (i + 1) + ': الحساب ' + code + ' غير موجود في الدليل');
    if (!a.active) throw err(400, 'السطر ' + (i + 1) + ': الحساب ' + a.name + ' مقفول');
    if (!d && !c) throw err(400, 'السطر ' + (i + 1) + ': لازم مدين أو دائن');
    if (d && c) throw err(400, 'السطر ' + (i + 1) + ': مدين أو دائن — لا الاثنان');
    // 2026-12-19 (مراجعة أمنية — بند ٥): المبالغ السالبة كانت بتعدّي — قيد «إجماليه ٥٠٠٠» بس بيحرّك ١٠٠٠٠
    //   (مدين ٥٠٠٠ / دائن ١٠٠٠٠ / دائن -٥٠٠٠) فيعدّي سقف الاعتماد. القيد السالب مش قيد: التصحيح بقيد عكسي.
    if (d < 0 || c < 0) throw err(400, 'السطر ' + (i + 1) + ': المبالغ السالبة ممنوعة — للتصحيح استخدم قيد عكسي');
    out.push({ seq: out.length + 1, account_code: code, party_code: String((l && l.party_code) || '').trim() || null, op_code: String((l && l.op_code) || '').trim() || null, debit: d, credit: c, note: String((l && l.note) || '').trim().slice(0, 200) || null });
  });
  if (!out.length) throw err(400, 'لا توجد سطور فيها مبالغ');
  const dr = r2(out.reduce((a, l) => a + l.debit, 0)), cr = r2(out.reduce((a, l) => a + l.credit, 0));
  if (dr !== cr) throw err(400, 'القيد غير متوازن: مدين ' + dr + ' / دائن ' + cr + ' — الفرق ' + r2(dr - cr));
  if (dr <= 0) throw err(400, 'مبلغ القيد لازم يكون أكبر من صفر');
  return { lines: out, total: dr };
}

function lockedPeriod(ym) {
  try { return !!D.db.prepare('SELECT month FROM period_locks WHERE month=?').get(String(ym)); } catch (e) { return false; }
}

function create(body, u) {
  ensure();
  const date = String((body && body.entry_date) || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw err(400, 'التاريخ لازم يكون بصيغة YYYY-MM-DD');
  if (lockedPeriod(date.slice(0, 7))) throw err(400, 'شهر ' + date.slice(0, 7) + ' مقفول — ممنوع قيد جديد فيه');
  const { lines, total } = cleanLines(body && body.lines);
  const cur = String((body && body.currency) || BASE).trim() || BASE;
  const info = D.db.prepare('INSERT INTO gl_entries (entry_date,memo,ref,source,status,period,currency,total,created_by,created_at,is_test) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
    .run(date, String((body && body.memo) || '').trim().slice(0, 400) || null, String((body && body.ref) || '').trim().slice(0, 80) || null, 'manual', 'draft', date.slice(0, 7), cur, total, (u && u.username) || null, nowISO(), (body && body.is_test) ? 1 : 0);
  const id = Number(info.lastInsertRowid);
  D.db.prepare('UPDATE gl_entries SET no=? WHERE id=?').run('JE-' + String(id).padStart(5, '0'), id);
  const ins = D.db.prepare('INSERT INTO gl_lines (entry_id,seq,account_code,party_code,op_code,debit,credit,note) VALUES (?,?,?,?,?,?,?,?)');
  for (const l of lines) ins.run(id, l.seq, l.account_code, l.party_code, l.op_code, l.debit, l.credit, l.note);
  const made = detail(id);
  logAct('create', made, { after: { no: made.no, entry_date: made.entry_date, total: made.total, currency: made.currency, memo: made.memo, is_test: made.is_test, lines: made.lines.length } });
  auditGl(u, 'create', made, { before: null, after: { no: made.no, entry_date: made.entry_date, total: made.total, currency: made.currency, memo: made.memo, status: made.status, lines: made.lines.length } });
  return made;
}

function updateEntry(id, body, u) {
  ensure();
  const e = D.db.prepare('SELECT * FROM gl_entries WHERE id=?').get(+id);
  if (!e) throw err(404, 'القيد غير موجود');
  if (e.status !== 'draft') throw err(400, 'القيد ' + e.no + ' ' + (e.status === 'posted' ? 'مرحّل' : e.status === 'pending' ? 'بانتظار الاعتماد' : e.status) + ' — مينفعش يتعدل. اعمل قيد عكسي.');
  const date = String((body && body.entry_date) || e.entry_date).trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw err(400, 'التاريخ لازم يكون بصيغة YYYY-MM-DD');
  if (lockedPeriod(date.slice(0, 7))) throw err(400, 'شهر ' + date.slice(0, 7) + ' مقفول');
  const { lines, total } = cleanLines(body && body.lines);
  // قبل التعديل: القيمة القديمة كاملة — السطور بتتمسح تحت، فلازم تتقرا قبل الحذف (التدقيق لازم يقول قبل/بعد فعليين، مش نسختين من نفس الكائن)
  const _oldLines = D.db.prepare('SELECT debit,credit FROM gl_lines WHERE entry_id=?').all(e.id);
  const beforeSnap = { entry_date: e.entry_date, total: e.total, currency: e.currency, memo: e.memo, ref: e.ref, status: e.status, lines: _oldLines.length, debit: r2(_oldLines.reduce((a, l) => a + N(l.debit), 0)), credit: r2(_oldLines.reduce((a, l) => a + N(l.credit), 0)) };
  D.db.prepare('UPDATE gl_entries SET entry_date=?, memo=?, ref=?, period=?, currency=?, total=? WHERE id=?')
    .run(date, String((body && body.memo) || '').trim().slice(0, 400) || null, String((body && body.ref) || '').trim().slice(0, 80) || null, date.slice(0, 7), String((body && body.currency) || e.currency || BASE), total, e.id);
  D.db.prepare('DELETE FROM gl_lines WHERE entry_id=?').run(e.id);
  const ins = D.db.prepare('INSERT INTO gl_lines (entry_id,seq,account_code,party_code,op_code,debit,credit,note) VALUES (?,?,?,?,?,?,?,?)');
  for (const l of lines) ins.run(e.id, l.seq, l.account_code, l.party_code, l.op_code, l.debit, l.credit, l.note);
  const upd = detail(e.id);
  logAct('update', upd, { before: { entry_date: e.entry_date, total: e.total }, after: { entry_date: upd.entry_date, total: upd.total, lines: upd.lines.length } });
  auditGl(u, 'update', upd, { before: beforeSnap, after: { entry_date: upd.entry_date, total: upd.total, currency: upd.currency, memo: upd.memo, ref: upd.ref, status: upd.status, lines: upd.lines.length, debit: r2(upd.lines.reduce((a, l) => a + N(l.debit), 0)), credit: r2(upd.lines.reduce((a, l) => a + N(l.credit), 0)) } });
  return upd;
}

// 2026-12-17 (بند ٢): السقف مفتاح إلزامي. صفر أو مفتاح فارغ = «غير مضبوط»، لا «بلا سقف».
const GL_APPROVE_LIMIT_DEFAULT = 5000;
function approveLimitRaw() { try { const s = D.getSettings() || {}; const v = s.gl_approve_limit; if (v == null || String(v).trim() === '') return null; const n = N(v); return Number.isFinite(n) ? n : null; } catch (e) { return null; } }
function approveLimitSet() { const v = approveLimitRaw(); return v != null && v > 0; }
function approveLimit() { const v = approveLimitRaw(); return v != null && v > 0 ? v : 0; }

function post(id, u) {
  ensure();
  const e = D.db.prepare('SELECT * FROM gl_entries WHERE id=?').get(+id);
  if (!e) throw err(404, 'القيد غير موجود');
  if (e.status === 'posted') return detail(e.id);
  if (e.status === 'reversed') throw err(400, 'القيد ' + e.no + ' معكوس — مينفعش يترحّل تاني');
  if (lockedPeriod(e.period || String(e.entry_date).slice(0, 7))) throw err(400, 'شهر ' + (e.period || String(e.entry_date).slice(0, 7)) + ' مقفول — ممنوع الترحيل فيه');
  const ls = D.db.prepare('SELECT debit,credit FROM gl_lines WHERE entry_id=?').all(e.id);
  const dr = r2(ls.reduce((a, l) => a + N(l.debit), 0)), cr = r2(ls.reduce((a, l) => a + N(l.credit), 0));
  if (dr !== cr || dr <= 0) throw err(400, 'القيد غير متوازن — مدين ' + dr + ' / دائن ' + cr);
  const limSet = approveLimitSet();
  const lim = approveLimit();
  const maker = String((e && e.created_by) || '').toLowerCase();
  const me = String((u && u.username) || '').toLowerCase();
  if (e.status === 'draft') {
    //     لا سقف مضبوط = لا ترحيل. (كان السقف صفر معناه «أي مبلغ يترحّل فورًا».)
    if (!limSet) throw err(400, 'سقف الاعتماد gl_approve_limit غير مضبوط في الإعدادات — الترحيل مقفول حتى تحدد الإدارة السقف (المقترح ' + GL_APPROVE_LIMIT_DEFAULT + ').');
    if (dr > lim) {
      // المنشئ يسلّم القيد للاعتماد (لا يعتمده)، والاعتماد نفسه من مستخدم آخر — التحقق تحت في فرع pending.
      D.db.prepare("UPDATE gl_entries SET status='pending' WHERE id=?").run(e.id);
      const pend = detail(e.id);
      logAct('submit', pend, { after: { status: 'pending', total: pend.total, limit: lim } });
      return pend;
    }
  }
  // 2026-12-25 (GL-FOUR-EYES-1225): الشرط كان `maker && maker === me` — يعني قيد معلّق بلا منشئ مسجّل (created_by فاضي)
  // كان بيسقط من الفحص بالكامل، وأي حد يعتمده. الحارس المالي مايسقطش لغياب بيانات: منشئ مجهول = مفيش اعتماد.
  if (e.status === 'pending') {
    if (!maker) throw err(403, 'القيد ' + e.no + ' معلّق بلا منشئ مسجّل — مينفعش يتعتمد قبل ما يبقى منشئه معروف (الأربع عيون).');    if (maker === me) throw err(403, 'اعتماد القيد يجب أن يكون من مستخدم آخر غير الذي أنشأه (الأربع عيون).');
  }
  D.db.prepare("UPDATE gl_entries SET status='posted', posted_by=?, posted_at=?, approved_by=?, approved_at=? WHERE id=?")
    .run((u && u.username) || null, nowISO(), e.status === 'pending' ? ((u && u.username) || null) : (e.approved_by || null), e.status === 'pending' ? nowISO() : (e.approved_at || null), e.id);
  const done = detail(e.id);
  logAct(e.status === 'pending' ? 'approve' : 'post', done, { before: { status: e.status }, after: { status: 'posted', total: done.total } });
  auditGl(u, e.status === 'pending' ? 'approve' : 'post', done, { before: { status: e.status, total: e.total }, after: { status: 'posted', total: done.total, posted_by: done.posted_by || null, approved_by: done.approved_by || null } });
  return done;
}

function reverse(id, u, why) {
  ensure();
  const e = D.db.prepare('SELECT * FROM gl_entries WHERE id=?').get(+id);
  if (!e) throw err(404, 'القيد غير موجود');
  if (e.status !== 'posted') throw err(400, 'القيد ' + e.no + ' ' + (e.status === 'draft' ? 'لا يزال مسودة' : e.status === 'pending' ? 'بانتظار الاعتماد' : 'معكوس بالفعل') + ' — لا شيء يُعكس');
  const today = require('./dzday').today();
  if (lockedPeriod(today.slice(0, 7))) throw err(400, 'شهر ' + today.slice(0, 7) + ' مقفول — ممنوع قيد عكسي فيه');
  const lines = D.db.prepare('SELECT * FROM gl_lines WHERE entry_id=? ORDER BY seq,id').all(e.id);
  const info = D.db.prepare('INSERT INTO gl_entries (entry_date,memo,ref,source,status,reversal_of,period,currency,total,created_by,created_at,posted_by,posted_at,is_test) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .run(today, 'قيد عكسي للقيد ' + e.no + (why ? ' — ' + String(why).slice(0, 200) : ''), e.ref, 'manual', 'posted', e.id, today.slice(0, 7), e.currency || BASE, N(e.total), (u && u.username) || null, nowISO(), (u && u.username) || null, nowISO(), e.is_test ? 1 : 0);
  const nid = Number(info.lastInsertRowid);
  D.db.prepare('UPDATE gl_entries SET no=? WHERE id=?').run('JE-' + String(nid).padStart(5, '0'), nid);
  const ins = D.db.prepare('INSERT INTO gl_lines (entry_id,seq,account_code,party_code,op_code,debit,credit,note) VALUES (?,?,?,?,?,?,?,?)');
  let seq = 0;
  for (const l of lines) ins.run(nid, ++seq, l.account_code, l.party_code, l.op_code, r2(l.credit), r2(l.debit), l.note);
  D.db.prepare("UPDATE gl_entries SET status='reversed' WHERE id=?").run(e.id);
  const rev = detail(nid);
  logAct('reverse', e, { after: { reversal_no: rev.no, reversal_of: e.no, reason: why || null, total: rev.total } });
  auditGl(u, 'reverse', e, { before: { no: e.no, status: 'posted', total: e.total, entry_date: e.entry_date }, after: { status: 'reversed', reversal_no: rev.no, reversal_total: rev.total, reversal_date: rev.entry_date, reason: why ? String(why).slice(0, 200) : null } });
  return rev;
}

function removeDraft(id, u) {
  ensure();
  const e = D.db.prepare('SELECT * FROM gl_entries WHERE id=?').get(+id);
  if (!e) throw err(404, 'القيد غير موجود');
  if (e.status !== 'draft') throw err(400, 'مينفعش تحذف قيد ' + e.status + ' — القيود المرحّلة بتتلغي بقيد عكسي بس');
  D.db.prepare('DELETE FROM gl_lines WHERE entry_id=?').run(e.id);
  D.db.prepare('DELETE FROM gl_entries WHERE id=?').run(e.id);
  logAct('delete', e, { before: { no: e.no, total: e.total, memo: e.memo } });
  auditGl(u, 'delete', e, { before: { no: e.no, entry_date: e.entry_date, total: e.total, currency: e.currency, memo: e.memo, status: e.status }, after: null });
  return { ok: true, deleted: e.no };
}

async function route({ req, res, p, method, u, send, readBody, bad, forbid, nf }) {
  if (p[0] !== 'gl') return false;
  ensure();
  const role = (u && u.role) || '';
  if (!READ_ROLES.includes(role) && role !== 'reviewer') throw forbid('دفتر الأستاذ للإدارة والحسابات فقط');
  const canWrite = WRITE_ROLES.includes(role);
  const need = () => { if (!canWrite) throw forbid('تسجيل القيود اليدوية للحسابات والإدارة فقط'); };
  const showTest = role === 'admin' && (p.includes('show_test') || String((req && req.url) || '').includes('show_test=1'));

  if (method === 'GET' && p[1] === 'accounts' && !p[2]) return send(res, 200, { accounts: D.db.prepare('SELECT * FROM gl_accounts WHERE active=1 ORDER BY sort, code').all() }), true;
  if (method === 'GET' && p[1] === 'entries' && !p[2]) return send(res, 200, { entries: list({ status: null, showTest }) }), true;
  if (method === 'GET' && p[1] === 'entry' && p[2]) { const e = detail(p[2]); if (!e) throw nf('القيد غير موجود'); return send(res, 200, e), true; }
  if (method === 'POST' && p[1] === 'entry' && !p[2]) { need(); const b = await readBody(req); return send(res, 200, create(b, u)), true; }
  if (method === 'POST' && p[1] === 'entry' && p[2] && p[3] === 'update') { need(); const b = await readBody(req); return send(res, 200, updateEntry(p[2], b, u)), true; }
  if (method === 'POST' && p[1] === 'entry' && p[2] && p[3] === 'post') {   // بند 306: اعتماد القيد المعلّق لمسؤول المال غير المُنشئ
    { const _e = detail(p[2]); if (_e && _e.status === 'pending' && !require('./scope').moneyBoss(u)) throw forbid('اعتماد القيود المعلّقة لمسؤول المال'); }
    need(); return send(res, 200, post(p[2], u)), true; }
  if (method === 'POST' && p[1] === 'entry' && p[2] && p[3] === 'reverse') { need(); const b = await readBody(req); return send(res, 200, reverse(p[2], u, b && b.reason)), true; }
  if (method === 'POST' && p[1] === 'entry' && p[2] && p[3] === 'delete') { need(); return send(res, 200, removeDraft(p[2], u)), true; }
  return false;
}


// 2026-12-27 (بنود ٢٥٠٦–٢٥٢٤ · المحفظة الأم): ترحيل قيد من داخل transaction المتصل.
// نفس فحوصات post(): توازن · شهر مقفول · سقف اعتماد — بس على الـhandle اللي جاي من المتصل،
// عشان القيد والحركة يبقوا في نفس الـtransaction (مفيش كتابة GL من مكانين).
// ref مفتاح تكرار: نفس ref + نفس source = نفس القيد، مش قيد تاني.
// source='wallet' بترحّل فورًا (posted): المحفظة عندها حراسها واعتمادها (wallet_orders) — والباقي draft/pending.
function glPost(tx, o) {
  ensure();
  const h = tx && typeof tx.prepare === 'function' ? tx : D.db;
  const b = o || {};
  const date = String(b.entry_date || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw err(400, 'glPost: التاريخ لازم يكون بصيغة YYYY-MM-DD');
  const ym = date.slice(0, 7);
  if (lockedPeriod(ym)) throw err(400, 'شهر ' + ym + ' مقفول — ممنوع الترحيل فيه');
  const src = String(b.source || 'manual').trim() || 'manual';
  const ref = String(b.ref || '').trim().slice(0, 80) || null;
  if (ref) {
    const ex = h.prepare('SELECT id,no FROM gl_entries WHERE ref=? AND source=? LIMIT 1').get(ref, src);
    if (ex) return { id: ex.id, no: ex.no, existing: true };
  }
  const { lines, total } = cleanLines(b.lines);
  const cur = String(b.currency || BASE).trim() || BASE;
  const auto = src === 'wallet';
  const who = String(b.created_by || 'system').slice(0, 80);
  const at = String(b.created_at || '').trim() || nowISO();
  const status = auto ? 'posted' : (approveLimitSet() && r2(total) > approveLimit() ? 'pending' : 'draft');
  const info = h.prepare('INSERT INTO gl_entries (entry_date,memo,ref,source,status,period,currency,total,created_by,created_at,posted_by,posted_at,approved_by,approved_at,is_test) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .run(date, String(b.memo || '').trim().slice(0, 400) || null, ref, src, status, ym, cur, total, who, at,
      auto ? who : null, auto ? at : null, auto ? who : null, auto ? at : null, b.is_test ? 1 : 0);
  const id = Number(info.lastInsertRowid);
  const no = 'JE-' + String(id).padStart(5, '0');
  h.prepare('UPDATE gl_entries SET no=? WHERE id=?').run(no, id);
  const ins = h.prepare('INSERT INTO gl_lines (entry_id,seq,account_code,party_code,op_code,debit,credit,note) VALUES (?,?,?,?,?,?,?,?)');
  for (const l of lines) ins.run(id, l.seq, l.account_code, l.party_code, l.op_code, l.debit, l.credit, l.note);
  const made = { id, no, status, total, currency: cur };
  try { logAct('post', made, { after: { no, entry_date: date, total, currency: cur, source: src, ref, status } }); } catch (e) { console.error('[gl] glPost: تسجيل الحركة فشل — ' + ((e && e.message) || e)); }   // 2026-12-27: كان catch فاضي بيكتم فشل الـaction log
  return { id, no, status, total };
}

module.exports = { ensure, entries, list, detail, create, updateEntry, post, glPost, reverse, removeDraft, route, SEED };
