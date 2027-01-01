'use strict';
// partnershares.js — UJ-PTN-3 «الحصص والنسب» (WP-27 حوكمة الشركاء والقرارات)
// حصة لكل شريك بنسبة مئوية، والمجموع لازم ١٠٠٪ بالظبط — مفيش مجموع مفتوح ولا نسبة مكررة.
// التعديل من الإدارة العليا بس، وكل تعديل بيتسجل في التدقيق.
//   GET  /api/partner-shares   { rows, total }
//   POST /api/partner-shares   { rows:[{partner_code,partner_name,pct,from_date?,note?}] }
const D = require('./db');
const ROLES = ['admin', 'executive'];
const err = (m) => { const e = new Error(m); e.status = 400; return e; };
const forbid = (m) => { const e = new Error(m); e.status = 403; return e; };
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;

let _ready = false;
// الجدول موجود في المخطط الأساسي (partner_shares: code · date · partner · kind · pct · value · notes …)
// فبنستخدمه زي ما هو بدل ما نعمل جدول تاني بنفس الاسم.
const COLS = ['code', 'date', 'partner', 'kind', 'pct', 'value', 'notes', 'created_at', 'created_by'];
function ensure() {
  if (_ready) return true;
  const have = (() => { try { return D.db.prepare('PRAGMA table_info(partner_shares)').all().map((c) => c.name); } catch (e) { return []; } })();
  if (!have.length) D.db.exec(`CREATE TABLE partner_shares(id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, date TEXT, partner TEXT, kind TEXT, pct REAL, value REAL, notes TEXT, created_at TEXT, created_by TEXT, updated_at TEXT, updated_by TEXT)`);
  // UJ-GV-2: سجل تغيّر الحصص عبر الزمن — كل تعديل بيتحفظ بنسخته قبل وبعد، مفيش تعديل بيضيع
  D.db.exec(`CREATE TABLE IF NOT EXISTS partner_share_history(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    at TEXT NOT NULL, by_user TEXT, reason TEXT,
    before_json TEXT, after_json TEXT,
    before_total REAL, after_total REAL)`);
  _ready = true;
  return true;
}
function list() { ensure(); try { return D.db.prepare("SELECT * FROM partner_shares WHERE COALESCE(kind,'') IN ('','حصة','حصص') ORDER BY pct DESC, id").all(); } catch (e) { return []; } }
function total(rows) { const rs = rows || list(); return r2(rs.reduce((a, r) => a + (+r.pct || 0), 0)); }

// ضبط الحصص: بيستبدل صفوف الحصص مرة واحدة — عشان المجموع يتحقق قبل أي كتابة
function setShares(rows, u) {
  ensure();
  const role = String((u && u.role) || '');
  if (ROLES.indexOf(role) < 0) throw forbid('حصص الشركاء بتتعدل من الإدارة العليا بس');
  if (!Array.isArray(rows) || !rows.length) throw err('اكتب حصص الشركاء — مفيش قايمة فاضية');
  const clean = []; const seen = new Set();
  for (const r of rows) {
    const code = String((r && (r.partner_code || r.code || r.partner)) || '').trim().slice(0, 40);
    if (!code) throw err('يجب أن يكون لكل صف كود شريك');
    if (seen.has(code)) throw err('الشريك ' + code + ' متكرر — حصة واحدة لكل شريك');
    seen.add(code);
    const pct = +((r && r.pct) != null ? r.pct : NaN);
    if (!Number.isFinite(pct)) throw err('نسبة الشريك ' + code + ' مش رقم');
    if (pct < 0 || pct > 100) throw err('نسبة الشريك ' + code + ' يجب أن تكون بين ٠ و١٠٠');
    clean.push({ code, name: String((r.partner_name || r.name || code)).trim().slice(0, 160), pct: r2(pct), from: String(r.from_date || r.date || '').slice(0, 10) || D.now().slice(0, 10), note: String(r.note || r.notes || '').slice(0, 300) || null });
  }
  const sum = r2(clean.reduce((a, r) => a + r.pct, 0));
  if (Math.abs(sum - 100) > 0.009) throw err('مجموع الحصص ' + sum + '٪ — لازم ١٠٠٪ بالظبط');
  const at = D.now(), by = (u && u.username) || 'system';
  return D.tx(() => {
    const before = list().map((r) => ({ code: r.code, partner: r.partner, pct: r.pct }));
    const beforeTotal = r2(before.reduce((a, r) => a + (+r.pct || 0), 0));
    D.db.prepare("DELETE FROM partner_shares WHERE COALESCE(kind,'') IN ('','حصة','حصص')").run();
    const ins = D.db.prepare("INSERT INTO partner_shares(code,date,partner,kind,pct,notes,created_at,created_by) VALUES(?,?,?,?,?,?,?,?)");
    let i = 0;
    for (const r of clean) { i++; ins.run('PS-' + String(i).padStart(2, '0'), r.from, r.name, 'حصة', r.pct, r.note, at, by); }
    D.db.prepare('INSERT INTO partner_share_history(at,by_user,reason,before_json,after_json,before_total,after_total) VALUES(?,?,?,?,?,?,?)')
      .run(at, by, String((u && u.reason) || '').slice(0, 300) || null, JSON.stringify(before), JSON.stringify(clean.map((r) => ({ code: r.code, partner: r.name, pct: r.pct }))), beforeTotal, sum);
    try { D.audit(by, 'partner_shares_set', 'partner_shares', 'all', { rows: clean.map((r) => [r.code, r.pct]) }); } catch (e) { }
    return { ok: true, count: clean.length, total: sum, rows: list() };
  });
}

// سجل التغيّر: الأحدث الأول
function history(limit) {
  ensure();
  const n = Math.max(1, Math.min(200, +limit || 50));
  try {
    return D.db.prepare('SELECT * FROM partner_share_history ORDER BY id DESC LIMIT ' + n).all()
      .map((r) => ({ id: r.id, at: r.at, by: r.by_user, reason: r.reason || '',
        before: (() => { try { return JSON.parse(r.before_json || '[]'); } catch (e) { return []; } })(),
        after: (() => { try { return JSON.parse(r.after_json || '[]'); } catch (e) { return []; } })(),
        before_total: r.before_total, after_total: r.after_total }));
  } catch (e) { return []; }
}

async function route(ctx) {
  const { p, method, u, send, readBody } = ctx;
  if (!p || p[0] !== 'partner-shares') return false;
  if (!u) throw forbid('يتطلب تسجيل الدخول');
  if (method === 'GET' && p[1] === 'history') { send(ctx.res, 200, { rows: history(ctx.url && ctx.url.searchParams.get('limit')) }); return true; }
  if (method === 'GET') { const rows = list(); send(ctx.res, 200, { rows, total: total(rows) }); return true; }
  if (method === 'POST') { const b = await readBody(ctx.req, 65536); send(ctx.res, 200, setShares((b && b.rows) || b, u)); return true; }
  return false;
}

module.exports = { ensure, list, total, setShares, history, route, ROLES };
