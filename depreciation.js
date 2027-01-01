'use strict';
// ============================================================================
// depreciation.js — الأصول والإهلاك (قرار محمد ٢٨ ديسمبر ٢٠٢٦: «اه»)
//   • جدول أصول + إهلاك شهري بقسط ثابت (straight-line).
//   • قيد إهلاك شهري تلقائي في gl_entries/gl_lines، مربوط بالأصل، مرة واحدة لكل شهر (idempotent).
//   • مصدر واحد للحساب: monthly() و schedule() — مفيش حساب تاني في أي مكان.
//   • يظهر في قائمة الدخل كمصروف، وما بيغيّرش أي مبلغ مدفوع فعلاً (قيد دفتر مش حركة نقدية).
// ============================================================================
const D = require('./db');
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;
const N = (x) => (x == null || x === '' ? 0 : +x);
const ACC_DEP = 'مجمع إهلاك الأصول';
const ACC_EXP = 'مصروف الإهلاك';
// عملة الأساس في النظام (نفس عملة الدفتر) — القيد بعملة واحدة زي باقي القيود
const BASE = (() => { try { return require('./compute').BASE; } catch (e) { return 'EGP'; } })();

let ready = false;
function ensure() {
  if (ready) return;
  D.db.exec("CREATE TABLE IF NOT EXISTS fixed_assets (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE NOT NULL, name TEXT NOT NULL, cost REAL NOT NULL, salvage REAL NOT NULL DEFAULT 0, months INTEGER NOT NULL, start_month TEXT NOT NULL, currency TEXT, created_by TEXT, created_at TEXT, is_test INTEGER NOT NULL DEFAULT 0)");
  D.db.exec("CREATE TABLE IF NOT EXISTS dep_posted (id INTEGER PRIMARY KEY AUTOINCREMENT, asset TEXT NOT NULL, period TEXT NOT NULL, amount REAL NOT NULL, entry_id INTEGER, created_at TEXT, UNIQUE(asset, period))");
  ready = true;
}

// ---- الحساب (المصدر الواحد) ----
function baseOf(a) { return r2(N(a.cost) - N(a.salvage)); }
// القسط الشهري: (التكلفة − القيمة المتبقية) ÷ عدد الشهور
function monthly(a) { const m = Math.max(1, Math.round(N(a.months))); return r2(baseOf(a) / m); }
// جدول الإهلاك: شهر لكل قسط، والشهر الأخير بياخد فرق التقريب عشان المجموع = الأساس بالقرش
function schedule(a) {
  const months = Math.max(1, Math.round(N(a.months)));
  const base = baseOf(a);
  const per = r2(base / months);
  const start = String(a.start_month || '').slice(0, 7);
  const out = []; let sum = 0;
  for (let i = 0; i < months; i++) {
    const period = addMonths(start, i);
    let amount = per;
    if (i === months - 1) amount = r2(base - sum);   // آخر شهر = الباقي بالقرش
    sum = r2(sum + amount);
    out.push({ period, amount });
  }
  return out;
}
function addMonths(ym, n) {
  const m = /^(\d{4})-(\d{2})$/.exec(String(ym || ''));
  if (!m) return ym;
  let y = +m[1], mo = +m[2] + (+n || 0);
  y += Math.floor((mo - 1) / 12); mo = ((mo - 1) % 12) + 1;
  return String(y) + '-' + String(mo).padStart(2, '0');
}

// ---- الكتابة ----
function addAsset(body, u) {
  ensure();
  const bad = (m) => Object.assign(new Error(m), { status: 400 });
  const code = String((body && body.code) || '').trim();
  const name = String((body && body.name) || '').trim();
  const cost = N(body && body.cost), salvage = N(body && body.salvage), months = Math.round(N(body && body.months));
  const start = String((body && body.start_month) || '').slice(0, 7);
  if (!code) throw bad('كود الأصل مطلوب');
  if (!name) throw bad('اسم الأصل مطلوب');
  if (!(cost > 0)) throw bad('تكلفة الأصل يجب أن تكون أكبر من صفر');
  if (salvage < 0 || salvage >= cost) throw bad('القيمة المتبقية يجب أن تكون من صفر لأقل من التكلفة');
  if (!(months > 0 && months <= 600)) throw bad('عدد شهور الإهلاك يجب أن يكون بين ١ و٦٠٠');
  if (!/^\d{4}-\d{2}$/.test(start)) throw bad('شهر البداية لازم يكون YYYY-MM');
  D.db.prepare('INSERT INTO fixed_assets(code,name,cost,salvage,months,start_month,currency,created_by,created_at,is_test) VALUES(?,?,?,?,?,?,?,?,?,?)')
    .run(code, name, cost, salvage, months, start, (body && body.currency) || null, (u && u.username) || null, D.now(), (body && body.is_test) ? 1 : 0);
  try { D.audit((u && u.username) || 'system', 'asset_add', 'fixed_assets', code, { cost, salvage, months, start_month: start }); } catch (e) { }
  return getAsset(code);
}
function getAsset(code) { ensure(); try { return D.db.prepare('SELECT * FROM fixed_assets WHERE code=?').get(String(code)) || null; } catch (e) { return null; } }
function listAssets() { ensure(); try { return D.db.prepare('SELECT * FROM fixed_assets ORDER BY code').all(); } catch (e) { return []; } }

// ترحيل إهلاك شهر واحد لكل أصل بدأ في أو قبل الشهر ده. idempotent: لو الشهر اترحّل مابيتكررش.
function postMonth(period, u) {
  ensure();
  const ym = String(period || '').slice(0, 7);
  if (!/^\d{4}-\d{2}$/.test(ym)) throw Object.assign(new Error('الشهر لازم يكون YYYY-MM'), { status: 400 });
  const made = [];
  for (const a of listAssets()) {
    const row = schedule(a).find((s) => s.period === ym);
    if (!row || !(row.amount > 0)) continue;
    const already = D.db.prepare('SELECT * FROM dep_posted WHERE asset=? AND period=?').get(String(a.code), ym);
    if (already) continue;
    const cur = a.currency || BASE;
    const info = D.db.prepare("INSERT INTO gl_entries (entry_date,memo,ref,source,status,period,currency,total,created_by,created_at,is_test) VALUES (?,?,?,?,?,?,?,?,?,?,?)")
      .run(ym + '-28', 'إهلاك شهر ' + ym + ' — ' + a.name, 'DEP-' + a.code + '-' + ym, 'depreciation', 'posted', ym, cur, row.amount, (u && u.username) || 'system', D.now(), a.is_test ? 1 : 0);
    const id = Number(info.lastInsertRowid);
    D.db.prepare('UPDATE gl_entries SET no=? WHERE id=?').run('JE-' + String(id).padStart(5, '0'), id);
    const ins = D.db.prepare('INSERT INTO gl_lines (entry_id,seq,account_code,party_code,op_code,debit,credit,note) VALUES (?,?,?,?,?,?,?,?)');
    ins.run(id, 1, ACC_EXP, null, a.code, row.amount, 0, 'إهلاك ' + a.code);
    ins.run(id, 2, ACC_DEP, null, a.code, 0, row.amount, 'مجمع إهلاك ' + a.code);
    D.db.prepare('INSERT INTO dep_posted(asset,period,amount,entry_id,created_at) VALUES(?,?,?,?,?)').run(String(a.code), ym, row.amount, id, D.now());
    try { D.audit((u && u.username) || 'system', 'depreciation_post', 'fixed_assets', String(a.code), { period: ym, amount: row.amount, entry: id }); } catch (e) { }
    made.push({ asset: a.code, period: ym, amount: row.amount, entry_id: id });
  }
  return made;
}

// قيود الإهلاك للقوائم المالية — نفس شكل قيود الدفتر (account/group/debit/credit)
function entriesFor(from, to) {
  ensure();
  let rows = [];
  try { rows = D.db.prepare("SELECT * FROM gl_entries WHERE source='depreciation' AND coalesce(status,'')<>'void'").all(); } catch (e) { return []; }
  const out = [];
  for (const e of rows) {
    const date = String(e.entry_date || '');
    if (from && date < from) continue;
    if (to && date > to) continue;
    let ls = [];
    try { ls = D.db.prepare('SELECT * FROM gl_lines WHERE entry_id=?').all(e.id); } catch (x) { ls = []; }
    out.push({ date, cur: e.currency || BASE, ref: e.ref, lines: ls.map((l) => ({ account: l.account_code, group: l.account_code, debit: r2(N(l.debit)), credit: r2(N(l.credit)) })) });
  }
  return out;
}
// إجمالي الإهلاك المرحّل لفترة (مصروف)
function totalFor(from, to) {
  // مصروف الإهلاك = مدين سطور حساب المصروف بس (السطر المقابل دائن مجمع — لو جمعناه كان الناتج صفر)
  return r2(entriesFor(from, to).reduce((s, e) => s + e.lines.filter((l) => l.account === ACC_EXP).reduce((x, l) => x + r2(N(l.debit) - N(l.credit)), 0), 0));
}

module.exports = { ensure, addAsset, getAsset, listAssets, monthly, schedule, addMonths, postMonth, entriesFor, totalFor, ACC_DEP, ACC_EXP };
