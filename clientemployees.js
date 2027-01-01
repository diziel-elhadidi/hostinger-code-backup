'use strict';
// clientemployees.js — UJ-SC-02 (٢٥ ديسمبر ٢٠٢٦، أمر main): كيان موظفي العميل على السيرفر.
// كان فيه حسابات بوابة (users.role='portal') وبس — مفيش كيان موظفين للعميل نفسه، ولا صلاحيات لكل موظف
// على حدة. هنا: جدول client_employees + /api/client-employees (إضافة · تعديل · تعطيل · عرض)،
// ومحصور في العميل صاحب الحساب (طرف الحساب نفسه) — مفيش موظف عميل تاني يبان أو يتعدل.
// مفاتيح الصلاحيات نفس مفاتيح تطبيق Flutter عند clientEmployee (packages/diziel_core/lib/src/team/team.dart
// — TeamPermission.availableFor(EmployerKind.client))، مفيش مفتاح مخترع.
const D = require('./db');

const PERMS = [
  { k: 'order.create', ar: 'ينشئ طلب باسم الشركة' },
  { k: 'order.approve_quote', ar: 'يوافق على السعر وعلى العربيات' },
  { k: 'order.view_all', ar: 'يشوف كل طلبات الشركة مش طلباته بس' },
  { k: 'order.cancel', ar: 'يلغي طلب قبل التحميل' },
  { k: 'finance.view', ar: 'يشوف الحسابات والفواتير' },
  { k: 'finance.pay', ar: 'يسجّل دفعات ويرفع الإيصالات' },
  { k: 'tracking.view', ar: 'يتابع العربيات على الخريطة' },
  { k: 'tracking.share', ar: 'يبعت رابط التتبع للمستلم' },
  { k: 'team.manage', ar: 'يضيف موظفين ويغيّر صلاحياتهم' },
];
const KEYS = PERMS.map((x) => x.k);
const ACTIVE = 'نشط', SUSPENDED = 'موقوف';
const STATUSES = [ACTIVE, SUSPENDED];

function ensure() {
  D.db.exec("CREATE TABLE IF NOT EXISTS client_employees (id INTEGER PRIMARY KEY AUTOINCREMENT, client TEXT NOT NULL, name TEXT NOT NULL, phone TEXT, national_id TEXT, status TEXT NOT NULL DEFAULT 'نشط', perms TEXT, created_at TEXT, created_by TEXT, updated_at TEXT, updated_by TEXT)");
  D.db.exec('CREATE INDEX IF NOT EXISTS ix_client_employees_client ON client_employees(client)');
}

// صلاحيات: بناخد المفاتيح المعروفة بس، والقيمة true/false — مفتاح غريب = رفض (مش تجاهل صامت)
function permsOf(body) {
  const src = (body && typeof body === 'object' && body.perms && typeof body.perms === 'object') ? body.perms : {};
  const out = {};
  for (const k of Object.keys(src)) {
    if (!KEYS.includes(k)) throw Object.assign(new Error('صلاحية غير معروفة: ' + k + '. الصلاحيات المتاحة: ' + KEYS.join(' · ')), { status: 400 });
  }
  for (const k of KEYS) out[k] = src[k] === true || src[k] === 'true' || src[k] === 1;
  return out;
}
const nid = (v) => String(v == null ? '' : v).replace(/[^0-9]/g, '');
const phone = (v) => String(v == null ? '' : v).replace(/[^0-9+]/g, '');

// الحساب لازم يكون حساب عميل مربوط بطرف — والكيان بيتقفل على الطرف ده لوحده
function scopeOf(u) {
  const code = String((u && (u.party || u.client)) || '').trim();
  if (!code) throw Object.assign(new Error('الحساب مش مربوط بعميل — كلّم الدعم.'), { status: 403, code: 'ACCOUNT_NOT_LINKED' });
  let p = null;
  try { p = require('./compute').computeAll().maps.par.get(code) || null; } catch (e) { p = null; }
  if (!p) { try { p = D.db.prepare('SELECT * FROM parties WHERE code=?').get(code) || null; } catch (e) { p = null; } }
  if (!p) throw Object.assign(new Error('الحساب مش مربوط بعميل في النظام (كود ' + code + ').'), { status: 403, code: 'ACCOUNT_NOT_LINKED' });
  if (!String(p.type || '').includes('عميل')) throw Object.assign(new Error('موظفي العميل على حساب العميل نفسه بس.'), { status: 403, code: 'NOT_A_CLIENT' });
  return { party: p.code };
}

// NATIONAL-ID-EXPOSURE (٣١ ديسمبر ٢٠٢٦): الرقم القومي بيطلع من السيرفر مقنّع (آخر ٤) لكل حد مالوش
// صلاحية الأرقام الكاملة — نفس قاعدة nidguard المستخدمة في شاشة السواقين والتصدير.
const rowOut = (r, u) => {
  let pm = {}; try { pm = JSON.parse(r.perms || '{}') || {}; } catch (e) { pm = {}; }
  const NG = require('./nidguard');
  return { id: r.id, name: r.name, phone: r.phone || '', national_id: NG.forDisplay(r.national_id || '', u), status: r.status, active: r.status === ACTIVE,
    perms: Object.fromEntries(KEYS.map((k) => [k, pm[k] === true])), created_at: r.created_at, updated_at: r.updated_at };
};

function list(client, u) {
  ensure();
  return D.db.prepare('SELECT * FROM client_employees WHERE client=? ORDER BY id').all(String(client)).map((r) => rowOut(r, u));
}

function add(client, body, u) {
  ensure();
  const b = Object.assign({}, body || {});
  if (b.national_id != null && require('./nidguard').isMasked(b.national_id)) delete b.national_id;   // DEF-005: قيمة مقنّعة راجعة من الشاشة تتجاهل
  const name = String(b.name || '').trim().slice(0, 120);
  if (name.length < 2) throw Object.assign(new Error('اكتب اسم الموظف'), { status: 400 });
  const ph = phone(b.phone), ni = nid(b.national_id);
  if (b.phone && ph.replace(/\D/g, '').length < 8) throw Object.assign(new Error('تليفون الموظف مش صحيح'), { status: 400 });
  if (b.national_id && ni.length !== 14) throw Object.assign(new Error('الرقم القومي ١٤ رقم'), { status: 400 });
  const pm = permsOf(b);
  const id = Number(D.db.prepare('INSERT INTO client_employees(client,name,phone,national_id,status,perms,created_at,created_by,updated_at,updated_by) VALUES(?,?,?,?,?,?,?,?,?,?)')
    .run(String(client), name, ph || null, ni || null, ACTIVE, JSON.stringify(pm), D.now(), String((u && u.username) || 'system'), D.now(), String((u && u.username) || 'system')).lastInsertRowid);
  try { D.audit(String((u && u.username) || 'system'), 'client_employee_add', 'client_employees', String(id), { client, name, perms: pm }); } catch (e) { /* التدقيق مايوقفش الإضافة */ }
  return rowOut(D.db.prepare('SELECT * FROM client_employees WHERE id=? AND client=?').get(id, String(client)), u);
}

function one(client, id) {
  ensure();
  const r = D.db.prepare('SELECT * FROM client_employees WHERE id=? AND client=?').get(Number(id), String(client));
  if (!r) throw Object.assign(new Error('الموظف غير موجود على حسابك'), { status: 404 });
  return r;
}

function update(client, id, body, u) {
  const cur = one(client, id);
  const b = Object.assign({}, body || {});
  if (b.national_id != null && require('./nidguard').isMasked(b.national_id)) delete b.national_id;   // DEF-005: الرقم المقنّع الراجع من الشاشة مايتكتبش في القاعدة
  const name = b.name == null ? cur.name : String(b.name).trim().slice(0, 120);
  if (name.length < 2) throw Object.assign(new Error('اكتب اسم الموظف'), { status: 400 });
  const ph = b.phone == null ? cur.phone : (phone(b.phone) || null);
  const ni = b.national_id == null ? cur.national_id : (nid(b.national_id) || null);
  if (b.national_id && String(ni || '').length !== 14) throw Object.assign(new Error('الرقم القومي ١٤ رقم'), { status: 400 });
  const pm = b.perms == null ? JSON.parse(cur.perms || '{}') : permsOf(b);
  const st = b.status == null ? cur.status : String(b.status).trim();
  if (!STATUSES.includes(st)) throw Object.assign(new Error('حالة الموظف: ' + STATUSES.join(' أو ')), { status: 400 });
  D.db.prepare('UPDATE client_employees SET name=?, phone=?, national_id=?, status=?, perms=?, updated_at=?, updated_by=? WHERE id=? AND client=?')
    .run(name, ph, ni, st, JSON.stringify(pm), D.now(), String((u && u.username) || 'system'), Number(id), String(client));
  try { D.audit(String((u && u.username) || 'system'), 'client_employee_update', 'client_employees', String(id), { client, name, status: st, perms: pm, before_status: cur.status }); } catch (e) { }
  return rowOut(D.db.prepare('SELECT * FROM client_employees WHERE id=? AND client=?').get(Number(id), String(client)), u);
}

function setStatus(client, id, status, u) {
  const st = String(status || '').trim();
  if (!STATUSES.includes(st)) throw Object.assign(new Error('حالة الموظف: ' + STATUSES.join(' أو ')), { status: 400 });
  return update(client, id, { status: st }, u);
}

// راوتر /api/client-employees — كله محصور في عميل الحساب
async function route(ctx) {
  const { req, res, p, method, u, send, readBody, forbid, bad } = ctx;
  if (!p || p[0] !== 'client-employees') return false;
  if (!u) throw forbid('سجّل الدخول');
  const sc = scopeOf(u);
  if (method === 'GET' && !p[1]) {
    ensure();
    return send(res, 200, { client: sc.party, employees: list(sc.party, u), perms: PERMS, statuses: STATUSES }), true;
  }
  if (method === 'POST' && !p[1]) {
    const b = await readBody(req) || {};
    return send(res, 200, add(sc.party, b, u)), true;
  }
  if ((method === 'PUT' || method === 'PATCH' || method === 'POST') && p[1]) {
    const id = Number(p[1]);
    if (!(id > 0)) throw bad('رقم الموظف غلط');
    if (p[2] === 'disable') return send(res, 200, setStatus(sc.party, id, SUSPENDED, u)), true;
    if (p[2] === 'enable') return send(res, 200, setStatus(sc.party, id, ACTIVE, u)), true;
    const b = await readBody(req) || {};
    return send(res, 200, update(sc.party, id, b, u)), true;
  }
  return false;
}

module.exports = { ensure, scopeOf, list, add, update, setStatus, permsOf, route, PERMS, KEYS, STATUSES, ACTIVE, SUSPENDED };
