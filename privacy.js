'use strict';
// بند ٢٩٤ — مسؤول الخصوصية وإخفاء البيانات الشخصية (privacy_officer + mask_pii).
// الفكرة: البيانات الشخصية (اسم/تليفون/إيميل/رقم قومي/عنوان) مالهاش لازمة تظهر كاملة لكل شاشة.
// شاشة الخصوصية بتعرضها مقنّعة، والكشف عن قيمة كاملة بيحتاج سبب، وبيتسجل في سجل مستقل (privacy_reveal)
// فيه مين كشف إيه وامتى وليه. الدور الجديد privacy_officer بيشوف الشاشة دي بس (مفيش صلاحيات مالية).
const crypto = require('node:crypto');
const D = require('./db');
const ROLE = 'privacy_officer';

// الحقل → نوع البيانات الشخصية
const FIELD_KIND = {
  name: 'name', client_name: 'name', driver_name: 'name', supplier_name: 'name', owner_name: 'name', contact_name: 'name', receiver_name: 'name', notify_name: 'name', employee_name: 'name',
  phone: 'phone', phone2: 'phone', mobile: 'phone', contact_phone: 'phone', receiver_phone: 'phone', notify_phone: 'phone', driver_phone: 'phone', owner_phone: 'phone', whatsapp: 'phone', emergency_phone: 'phone',
  email: 'email', contact_email: 'email', owner_email: 'email', contact: 'name',
  national_id: 'id', id_no: 'id', tax_id: 'id', passport_no: 'id',
  address: 'address', home_address: 'address', owner_address: 'address',
};
const PII_FIELDS = Object.keys(FIELD_KIND);

// التقنيع: بيسيب حاجة صغيرة تخلّي الشخص معروف للستاف اللي شايفه قبل كده، من غير ما يكون رقم كامل.
function maskPII(v, kind) {
  const s = String(v == null ? '' : v).trim();
  if (!s) return s;
  const k = String(kind || '').toLowerCase();
  if (k === 'email' || (!k && s.includes('@'))) { const [a, b] = s.split('@'); return String(a || '').slice(0, 2) + '•••@' + String(b || ''); }
  if (k === 'id' || (!k && /^\d{14}$/.test(s))) { const d = s.replace(/\D/g, ''); return '••••••••••' + d.slice(-4); }
  if (k === 'phone' || (!k && /^\+?[\d\s\-()]{7,}$/.test(s))) { const d = s.replace(/\D/g, ''); return '••••••' + d.slice(-3); }
  if (k === 'address') return '•••';
  if (k === 'name') return s.slice(0, 1) + '•••';
  return '•••';
}

function maskValue(field, value) { return maskPII(value, FIELD_KIND[field] || 'other'); }

// صف كامل بأي حقل شخصي مقنّع (نسخة، الأصل ما بيتغيّرش)
function maskRow(row) {
  if (!row || typeof row !== 'object') return row;
  const out = Object.assign({}, row);
  for (const f of PII_FIELDS) if (out[f] != null && out[f] !== '') out[f] = maskValue(f, out[f]);
  return out;
}
const maskList = (rows) => (Array.isArray(rows) ? rows.map(maskRow) : []);

function isOwner(u) {
  try { return !!u && require('./backupx').ownerNames().map((x) => String(x).toLowerCase()).includes(String(u.username || '').toLowerCase()); } catch (e) { return false; }
}
function roleOf(u) {
  try { const R = require('./roles'); const v = R.view(u); return String((v && v.role) || ''); } catch (e) { return String((u && u.role) || ''); }
}
// مين يشوف شاشة الخصوصية: مسؤول الخصوصية أو مدير النظام أو المالك — وكل كشف بيتسجل باسمه وسببه
function can(u) { if (!u) return false; const r = roleOf(u), r2 = String(u.role_full || u.role || ''); return r === ROLE || r2 === ROLE || isOwner(u); }   // 2026-12-19 (قرار المستخدم): الصلاحية تتضيّق — مسؤول الخصوصية أو المالك بس، ومدير النظام ممنوع   // قرار محمد ١٨ ديسمبر: مسؤول الخصوصية + مدير النظام. الكشف بيتسجل للكل بلا استثناء

D.db.exec(`CREATE TABLE IF NOT EXISTS privacy_reveal (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL, role TEXT, kind TEXT NOT NULL, ref TEXT NOT NULL,
  field TEXT NOT NULL, reason TEXT, at TEXT NOT NULL, ip TEXT
)`);

function overview() {
  const cnt = (sql) => { try { return D.db.prepare(sql).get().n; } catch (e) { return 0; } };
  const reveals = (() => { try { return D.db.prepare('SELECT username,kind,ref,field,reason,at FROM privacy_reveal ORDER BY id DESC LIMIT 10').all(); } catch (e) { return []; } })();
  return {
    role: ROLE,
    officer: (() => { try { return D.db.prepare('SELECT username,name FROM users WHERE role=? AND active=1').all(ROLE); } catch (e) { return []; } })(),
    counts: {
      parties: cnt('SELECT COUNT(*) n FROM parties'),
      drivers: cnt('SELECT COUNT(*) n FROM drivers'),
      users_with_phone: cnt("SELECT COUNT(*) n FROM users WHERE COALESCE(phone,'')<>''"),
      reveals: cnt('SELECT COUNT(*) n FROM privacy_reveal'),
    },
    masked_fields: PII_FIELDS,
    last_reveals: reveals,
    policy: 'البيانات الشخصية بتظهر مقنّعة. الكشف عن قيمة كاملة بيتسجل باسم المستخدم والسبب والوقت.',
  };
}

// قايمة أطراف مقنّعة (بحث بالكود أو الاسم — البحث بيشتغل على القيمة الأصلية عشان الستاف يلاقي حد)
function parties(q, limit) {
  const lim = Math.max(1, Math.min(200, Number(limit) || 50));
  const term = '%' + String(q || '').trim() + '%';
  let rows = [];
  try {
    rows = D.db.prepare('SELECT code,name,type,status,phone,phone2,national_id,address,tax_no,contact FROM parties WHERE (?=\'%%\' OR code LIKE ? OR name LIKE ?) ORDER BY code LIMIT ?').all(String(q || '').trim(), term, term, lim);
  } catch (e) { rows = []; }
  return rows.map((r) => Object.assign(maskRow(r), { masked: true }));
}

function reveal({ user, kind, ref, field, reason, ip }) {
  const k = String(kind || 'parties');
  const f = String(field || '');
  if (!PII_FIELDS.includes(f)) { const e = new Error('الحقل مش من حقول البيانات الشخصية: ' + f); e.status = 400; throw e; }
  const why = String(reason || '').trim();
  if (why.length < 5) { const e = new Error('اكتب سبب الكشف (٥ حروف على الأقل) — بيتسجل في سجل الخصوصية.'); e.status = 400; throw e; }
  const table = k === 'drivers' ? 'drivers' : 'parties';
  const row = (() => { try { return D.db.prepare(`SELECT * FROM ${table} WHERE code=?`).get(String(ref || '')); } catch (e) { return null; } })();
  if (!row) { const e = new Error('السجل غير موجود'); e.status = 404; throw e; }
  const at = new Date().toISOString();
  D.db.prepare('INSERT INTO privacy_reveal(username,role,kind,ref,field,reason,at,ip) VALUES(?,?,?,?,?,?,?,?)')
    .run(String(user.username || ''), roleOf(user), table, String(ref), f, why.slice(0, 300), at, String(ip || ''));
  try { D.audit(user.username, 'pii_reveal', table, String(ref), { field: f, reason: why.slice(0, 120) }); } catch (e) {}
  return { ok: true, value: row[f] == null ? null : row[f], at, audited: true };
}

// الراوتر: /api/privacy/*
async function route({ req, res, p, method, u, send, readBody, forbid, bad, nf, ip }) {
  if (p[0] !== 'privacy') return false;
  if (!can(u)) throw forbid('شاشة الخصوصية لمسؤول الخصوصية أو المالك بس.');
  if ((p[1] === 'overview' || !p[1]) && method === 'GET') { send(res, 200, overview()); return true; }
  if (p[1] === 'parties' && method === 'GET') {
    const q = String((new URL(req.url, 'https://x')).searchParams.get('q') || '').trim();
    send(res, 200, { rows: parties(q, 200), masked: true });
    return true;
  }
  if (p[1] === 'parties' && method === 'POST') { const b = await readBody(req); send(res, 200, { rows: parties(b.q || '', b.limit), masked: true }); return true; }
  if (p[1] === 'reveal' && method === 'POST') {
    const b = await readBody(req);
    send(res, 200, reveal({ user: u, kind: b.kind, ref: b.ref || b.code, field: b.field, reason: b.reason, ip }));
    return true;
  }
  throw nf();
}

module.exports = { ROLE, PII_FIELDS, maskPII, maskValue, maskRow, maskList, can, isOwner, overview, parties, reveal, route };
