'use strict';
/* ================= HEAVY-HAUL-OVERSIZE — إدارة النقل الثقيل والأوزان الاستثنائية (٣٠ ديسمبر ٢٠٢٦) =================
 * البند (٢٧٨١): الشحنة الثقيلة/الخارجة عن المقاسات مش زي أي شحنة — ليها تصريح، ومرافقة، ومسار، وحساب.
 *  ١) التصنيف من الأرقام نفسها: الوزن والعرض والارتفاع والطول — مش من كلام البيع.
 *     عادي · ثقيل · خارج المقاسات · ثقيل جدًا (سوبر) — والحدود من الإعدادات، ومفيش رقم مدفون.
 *  ٢) كل تصنيف بيولّد قايمة اللي ناقص قبل التحرك: تصريح نقل ثقيل · تصريح مرور · مرافقة · موافقة مرور.
 *  ٣) حالة التصاريح: موجود وساري · منتهي · ناقص — والجاهزية للتحرك بتتحسب من الاتنين (تصنيف + تصاريح).
 * ⚠ قراءة بس من النقلة. الموديول بيكتب تصاريحه وفحوصه هو بس — مش بيغيّر سعر ولا حالة ولا أي حساب.
 */
const LABELS = {
  classes: {
    NORMAL: { ar: 'عادي', en: 'Normal' },
    HEAVY: { ar: 'ثقيل', en: 'Heavy' },
    OVERSIZE: { ar: 'خارج المقاسات', en: 'Oversize' },
    SUPER: { ar: 'ثقيل جدًا', en: 'Super heavy' },
  },
  flags: {
    OVERWEIGHT: { ar: 'الوزن فوق الحد العادي', en: 'Weight above the normal limit' },
    OVERWIDTH: { ar: 'العرض فوق الحد', en: 'Width above the limit' },
    OVERHEIGHT: { ar: 'الارتفاع فوق الحد', en: 'Height above the limit' },
    OVERLENGTH: { ar: 'الطول فوق الحد', en: 'Length above the limit' },
    NO_DIMS: { ar: 'مفيش مقاسات مسجلة', en: 'No dimensions recorded' },
  },
  permits: {
    HEAVY_PERMIT: { ar: 'تصريح نقل ثقيل', en: 'Heavy transport permit' },
    PASS_PERMIT: { ar: 'تصريح مرور', en: 'Pass permit' },
    ESCORT: { ar: 'مرافقة (دورية)', en: 'Escort' },
    TRAFFIC_APPROVAL: { ar: 'موافقة إدارة المرور', en: 'Traffic authority approval' },
  },
  states: {
    MISSING: { ar: 'ناقص', en: 'Missing' },
    EXPIRED: { ar: 'منتهي', en: 'Expired' },
    VALID: { ar: 'ساري', en: 'Valid' },
  },
};

// الحدود الافتراضية: لو الإعدادات مش موجودة، دي القيم الشائعة للنقل العادي على الطرق المصرية
const DEFAULTS = { weight_tons: 60, width_m: 2.5, height_m: 4.0, length_m: 18, super_tons: 100 };

const num = (v, d) => { const n = Number(v); return Number.isFinite(n) ? n : d; };

// التصنيف من الأرقام — نقي بالكامل
function classifyLoad(load, limits) {
  const L = Object.assign({}, DEFAULTS, limits || {});
  const l = load || {};
  const tons = num(l.tons, null), width = num(l.width_m, null), height = num(l.height_m, null), length = num(l.length_m, null);
  const flags = [];
  if (tons != null && tons > L.weight_tons) flags.push('OVERWEIGHT');
  if (width != null && width > L.width_m) flags.push('OVERWIDTH');
  if (height != null && height > L.height_m) flags.push('OVERHEIGHT');
  if (length != null && length > L.length_m) flags.push('OVERLENGTH');
  if (tons == null && width == null && height == null && length == null) flags.push('NO_DIMS');
  const oversize = flags.some((f) => ['OVERWIDTH', 'OVERHEIGHT', 'OVERLENGTH'].includes(f));
  let cls = 'NORMAL';
  if (tons != null && tons > L.super_tons) cls = 'SUPER';
  else if (oversize) cls = 'OVERSIZE';
  else if (flags.includes('OVERWEIGHT')) cls = 'HEAVY';
  const permits = [];
  if (cls === 'HEAVY' || cls === 'SUPER') permits.push('HEAVY_PERMIT');
  if (oversize || cls === 'SUPER') permits.push('PASS_PERMIT');
  if (oversize || cls === 'SUPER') permits.push('TRAFFIC_APPROVAL');
  if (cls === 'SUPER' || (oversize && (width != null && width > L.width_m * 1.2))) permits.push('ESCORT');
  return {
    class: cls, class_ar: LABELS.classes[cls].ar, class_en: LABELS.classes[cls].en,
    flags: flags.map((f) => ({ code: f, ar: LABELS.flags[f].ar, en: LABELS.flags[f].en })),
    required_permits: permits.map((p) => ({ code: p, ar: LABELS.permits[p].ar, en: LABELS.permits[p].en })),
    measured: { tons, width_m: width, height_m: height, length_m: length },
    limits: L,
  };
}

// فحص التصاريح: كل نوع مطلوب — موجود؟ ساري في تاريخ التحرك؟
function permitStatus(classification, permits, atDate) {
  const need = (classification && classification.required_permits || []).map((p) => p.code);
  const list = Array.isArray(permits) ? permits : [];
  const at = String(atDate || new Date().toISOString()).slice(0, 10);
  const rows = need.map((code) => {
    const found = list.filter((p) => String(p.kind || '').toUpperCase() === code);
    if (!found.length) return { code, state: 'MISSING', state_ar: LABELS.states.MISSING.ar, state_en: LABELS.states.MISSING.en, permit: null };
    const valid = found.find((p) => !p.expires_at || String(p.expires_at).slice(0, 10) >= at);
    if (valid) return { code, state: 'VALID', state_ar: LABELS.states.VALID.ar, state_en: LABELS.states.VALID.en, permit: valid };
    return { code, state: 'EXPIRED', state_ar: LABELS.states.EXPIRED.ar, state_en: LABELS.states.EXPIRED.en, permit: found[0] };
  });
  const missing = rows.filter((r) => r.state !== 'VALID');
  return {
    ready: missing.length === 0,
    at,
    rows,
    missing: missing.map((r) => r.code),
    counts: { required: rows.length, valid: rows.filter((r) => r.state === 'VALID').length, missing: rows.filter((r) => r.state === 'MISSING').length, expired: rows.filter((r) => r.state === 'EXPIRED').length },
  };
}

// ---------- جزء القاعدة ----------
let D = null;
const db = () => (D || (D = require('./db')));
const STAFF_ROLES = ['operations', 'ops_mgr', 'admin', 'executive', 'fleet_mgr'];
const canManage = (u) => !!u && STAFF_ROLES.indexOf(String(u.role || '')) >= 0;

let ready = false;
function ensure() {
  if (ready) return;
  db();
  D.db.exec(`CREATE TABLE IF NOT EXISTS heavy_permits (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    operation TEXT NOT NULL, kind TEXT NOT NULL, number TEXT,
    authority TEXT, issued_at TEXT, expires_at TEXT, status TEXT,
    note TEXT, created_at TEXT, created_by TEXT)`);
  D.db.exec(`CREATE TABLE IF NOT EXISTS heavy_checks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    operation TEXT NOT NULL, class TEXT, flags TEXT, required TEXT,
    ready INTEGER DEFAULT 0, missing TEXT, at TEXT, by TEXT)`);
  try { D.db.exec('CREATE INDEX IF NOT EXISTS heavy_permits_op ON heavy_permits(operation, kind)'); } catch (e) { console.error('heavyhaul index: ' + (e && e.message)); }
  ready = true;
}

function limitsFromSettings() {
  try { const s = D.getSettings() || {}; if (s.heavy_limits && typeof s.heavy_limits === 'object') return Object.assign({}, DEFAULTS, s.heavy_limits); } catch (e) { console.error('heavyhaul limits: ' + (e && e.message)); }
  return Object.assign({}, DEFAULTS);
}

// أرقام النقلة: الوزن من النقلة/العرض، والمقاسات من العربية أو من مدخلات التشغيل
function loadOf(code) {
  const key = String(code || '').trim().toUpperCase();
  try {
    const row = D.db.prepare(`SELECT o.code, COALESCE(o.tons, 0) AS tons, COALESCE(o.truck,'') AS truck
      FROM operations o WHERE o.code=?`).get(key);
    if (!row) return null;
    let dims = {};
    if (row.truck) {
      const t = D.db.prepare('SELECT COALESCE(width_m,0) AS width_m, COALESCE(height_m,0) AS height_m, COALESCE(len_m,0) AS length_m FROM trucks WHERE code=?').get(String(row.truck));
      if (t) dims = { width_m: t.width_m || null, height_m: t.height_m || null, length_m: t.length_m || null };
    }
    return { code: row.code, tons: num(row.tons, 0), ...dims };
  } catch (e) { console.error('heavyhaul load: ' + (e && e.message)); return null; }
}

function permitsOf(code) {
  try { return D.db.prepare('SELECT * FROM heavy_permits WHERE operation=? ORDER BY id DESC').all(String(code || '').toUpperCase()); }
  catch (e) { console.error('heavyhaul permits: ' + (e && e.message)); return []; }
}

async function route({ req, res, p, method, u, send, readBody, bad, forbid, nf }) {
  if (p[0] !== 'heavyhaul') return false;
  ensure();
  if (!u) throw forbid('سجّل الدخول');
  if (!canManage(u)) throw forbid('النقل الثقيل للتشغيل أو الأسطول أو الإدارة');

  // تصنيف + جاهزية نقلة
  if (p[1] === 'check' && (method === 'GET' || method === 'POST')) {
    const b = method === 'POST' ? ((await readBody(req, 20000)) || {}) : {};
    const code = String(b.operation || (new URL('http://x' + String(req.url || '')).searchParams.get('operation')) || '').trim().toUpperCase();
    if (!code) throw bad('اكتب كود النقلة');
    const base = loadOf(code);
    if (!base) throw nf('النقلة غير موجودة');
    const merged = Object.assign({}, base, b.tons != null ? { tons: b.tons } : {}, b.width_m != null ? { width_m: b.width_m } : {}, b.height_m != null ? { height_m: b.height_m } : {}, b.length_m != null ? { length_m: b.length_m } : {});
    const cls = classifyLoad(merged, limitsFromSettings());
    const ps = permitStatus(cls, permitsOf(code), b.at);
    if (b.save === true) {
      D.db.prepare('INSERT INTO heavy_checks (operation, class, flags, required, ready, missing, at, by) VALUES (?,?,?,?,?,?,?,?)')
        .run(code, cls.class, JSON.stringify(cls.flags), JSON.stringify(cls.required_permits), ps.ready ? 1 : 0, JSON.stringify(ps.missing), new Date().toISOString(), u.username || '');
      D.audit(u.username, 'heavyhaul_check', 'operations', code, { class: cls.class, ready: ps.ready, missing: ps.missing });
    }
    return send(res, 200, { operation: code, classification: cls, permits: ps }), true;
  }

  // تسجيل تصريح
  if (p[1] === 'permit' && method === 'POST') {
    const b = (await readBody(req, 20000)) || {};
    const code = String(b.operation || '').trim().toUpperCase();
    const kind = String(b.kind || '').toUpperCase();
    if (!code) throw bad('اكتب كود النقلة');
    if (!LABELS.permits[kind]) throw bad('نوع التصريح لازم يكون واحد من: ' + Object.keys(LABELS.permits).join(' · '));
    D.db.prepare('INSERT INTO heavy_permits (operation, kind, number, authority, issued_at, expires_at, status, note, created_at, created_by) VALUES (?,?,?,?,?,?,?,?,?,?)')
      .run(code, kind, String(b.number || ''), String(b.authority || ''), String(b.issued_at || ''), String(b.expires_at || ''), String(b.status || 'ACTIVE'), String(b.note || ''), new Date().toISOString(), u.username || '');
    D.audit(u.username, 'heavyhaul_permit', 'operations', code, { kind, expires_at: b.expires_at || null });
    return send(res, 200, { ok: true, operation: code, kind }), true;
  }

  if (p[1] === 'permits' && method === 'GET' && p[2]) {
    const rows = permitsOf(p[2]);
    return send(res, 200, { operation: String(p[2]).toUpperCase(), count: rows.length, rows }), true;
  }

  return false;
}

module.exports = { LABELS, DEFAULTS, classifyLoad, permitStatus, limitsFromSettings, loadOf, permitsOf, ensure, route, canManage };
