'use strict';
// h55: فلترة وبحث على السيرفر + فلاتر محفوظة لكل مستخدم.
//   - الفلترة تُعمل على الصفوف بعد أن تعدي على صلاحيات الشاشة (visibleRow)، فلا فلتر يسرّب صفًا ليس من حقه.
//   - الشكل: /api/<entity>?f.status=متاحة&f.tons=>=20&q=بحث&sort=-code&page=0&per=100
//   - من غير أي باراميتر، يبقى الرد قائمة كما في الأول (توافق مع الشاشات القديمة).
const D = require('./db');

const NUM_T = new Set(['number', 'money', 'pct', 'int', 'rating']);
const norm = (s) => String(s == null ? '' : s).toLowerCase()
  .replace(/[\u064B-\u065F\u0670]/g, '')
  .replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
  .replace(/\s+/g, ' ').trim();

// مقارنة أرقام: >=100 | <=100 | >50 | <5 | 10-50 | 100
function matchNum(v, expr) {
  const n = (v == null || v === '') ? null : +v;
  const e = String(expr).trim().replace(/^=/, '');
  let m;
  if ((m = e.match(/^(>=|<=|>|<)\s*(-?[\d.]+)$/))) { if (n == null || Number.isNaN(n)) return false; const x = +m[2]; return m[1] === '>=' ? n >= x : m[1] === '<=' ? n <= x : m[1] === '>' ? n > x : n < x; }
  if ((m = e.match(/^(-?[\d.]+)\s*-\s*(-?[\d.]+)$/))) { if (n == null || Number.isNaN(n)) return false; return n >= +m[1] && n <= +m[2]; }
  if (/^-?[\d.]+$/.test(e)) { if (n == null || Number.isNaN(n)) return false; return n === +e; }
  return norm(v).includes(norm(e));
}

// مقارنة تواريخ (ISO نص): >=2026-01-01 | <=2026-01-01 | 2026-01-01~2026-02-01
function matchDate(v, expr) {
  const s = String(v || '').slice(0, 10); if (!s) return false;
  const e = String(expr).trim(); let m;
  if ((m = e.match(/^(>=|<=|>|<)\s*(\d{4}-\d{2}-\d{2})$/))) { const x = m[2]; return m[1] === '>=' ? s >= x : m[1] === '<=' ? s <= x : m[1] === '>' ? s > x : s < x; }
  if ((m = e.match(/^(\d{4}-\d{2}-\d{2})\s*(?:~|\.\.)\s*(\d{4}-\d{2}-\d{2})$/))) return s >= m[1] && s <= m[2];
  return s === e || s.startsWith(e);
}

function matchField(f, v, expr) {
  const e = String(expr == null ? '' : expr).trim(); if (!e) return true;
  if (f && f.t === 'select' && norm(e) === norm('غير محدد')) return String(v == null ? '' : v).trim() === '';   // 2026-12-14: شريحة «غير محدد» بتفلتر القيم الفاضية
  if (f && f.t === 'date') return matchDate(v, e);
  if (f && NUM_T.has(f.t)) return matchNum(v, e);
  return norm(v).includes(norm(e));
}


// ---------- فلتر متعدد الشروط (و/أو) — 2026-12-08 ----------
// الشكل: ?flt={"op":"and","c":[{"k":"status","op":"eq","v":"مفتوحة"}]}
// العمليات: eq, ne, contains, starts, gt, gte, lt, lte, between (v و v2), empty, notempty
const FLT_OPS = new Set(['eq', 'ne', 'contains', 'starts', 'gt', 'gte', 'lt', 'lte', 'between', 'empty', 'notempty']);
const numOf = (x) => { if (x == null || x === '') return null; const n = +String(x).replace(/,/g, ''); return Number.isNaN(n) ? null : n; };
function matchCond(f, v, c) {
  const op = String(c.op || 'eq').toLowerCase(); if (!FLT_OPS.has(op)) return true;
  const raw = String(v == null ? '' : v).trim();
  if (op === 'empty') return raw === '';
  if (op === 'notempty') return raw !== '';
  const isNum = !!(f && NUM_T.has(f.t)), isDate = !!(f && f.t === 'date');
  const a = isNum ? numOf(v) : null;
  const n1 = numOf(c.v), n2 = numOf(c.v2);
  const cmp = (x, y) => (x < y ? -1 : x > y ? 1 : 0);
  if (op === 'between') {
    if (isDate) { const d = raw.slice(0, 10), f1 = String(c.v || '').slice(0, 10), f2 = String(c.v2 || '').slice(0, 10); if (!d) return false; return (!f1 || d >= f1) && (!f2 || d <= f2); }
    if (a == null || n1 == null || n2 == null) return false;
    return a >= Math.min(n1, n2) && a <= Math.max(n1, n2);
  }
  if (op === 'gt' || op === 'gte' || op === 'lt' || op === 'lte') {
    if (isDate) { const d = raw.slice(0, 10), t = String(c.v || '').slice(0, 10); if (!d || !t) return false; const r = cmp(d, t); return op === 'gt' ? r > 0 : op === 'gte' ? r >= 0 : op === 'lt' ? r < 0 : r <= 0; }
    if (a == null || n1 == null) return false;
    return op === 'gt' ? a > n1 : op === 'gte' ? a >= n1 : op === 'lt' ? a < n1 : a <= n1;
  }
  if (op === 'eq') { if (isNum && a != null && n1 != null) return a === n1; return norm(raw) === norm(c.v); }
  if (op === 'ne') { if (isNum && a != null && n1 != null) return a !== n1; return norm(raw) !== norm(c.v); }
  if (op === 'starts') return norm(raw).startsWith(norm(c.v));
  return norm(raw).includes(norm(c.v));
}
function fltNode(node, byKey) {
  if (!node || typeof node !== 'object') return null;
  const kids = Array.isArray(node.c) ? node.c : (Array.isArray(node.conds) ? node.conds : null);
  if (kids) {
    const op = String(node.op || 'and').toLowerCase() === 'or' ? 'or' : 'and';
    const fns = kids.map((k) => fltNode(k, byKey)).filter(Boolean);
    if (!fns.length) return null;
    return (r) => (op === 'or' ? fns.some((fn) => fn(r)) : fns.every((fn) => fn(r)));
  }
  const k = String(node.k || '').trim(); if (!k) return null;
  const op = String(node.op || 'eq').toLowerCase(); if (!FLT_OPS.has(op)) return null;
  const f = byKey[k];
  return (r) => matchCond(f, r[k], node);
}
function parseFlt(raw, byKey) {
  if (!raw) return null;
  let o; try { o = JSON.parse(String(raw)); } catch { return null; }
  return fltNode(o, byKey);
}

const hasParams = (sp) => {
  for (const k of sp.keys()) if (k.startsWith('f.') || ['q', 'page', 'per', 'sort', 'pside', 'flt'].includes(k)) return true;
  return false;
};
// h57: عميل/مورد على السيرفر — الإجمالي يُحسب على الجدول كله لا على ما جُلب في الصفحة
const PARTY_SIDE = { clients: (t) => String(t || '').startsWith('عميل'), suppliers: (t) => !String(t || '').startsWith('عميل') };

function applyList(rows, def, sp, opt) {
  const fields = def.fields || []; const byKey = {}; for (const f of fields) byKey[f.k] = f;
  const arch = String(sp.get('arch') || '') === '1';   // h56: المؤرشف بس
  const archCount = rows.filter(r => r._arch).length; rows = rows.filter(r => !!r._arch === arch);
  const side = PARTY_SIDE[String(sp.get('pside') || '')]; if (side) rows = rows.filter(r => side(r.type));   // h57: عميل/مورد قبل أي عدّ أو صفحة
  const filters = []; for (const [k, v] of sp.entries()) if (k.startsWith('f.') && String(v) !== '') filters.push([k.slice(2), v]);
  const q = String(sp.get('q') || '').trim();
  const tree = parseFlt(sp.get('flt'), byKey);
  // 2026-12-19 (طلب المالك): فلترة واحدة في دالة، والـfacets بتتحسب قبل فلتر الحقل نفسه
  const scopeFn = (() => { const sc = String(sp.get('scope') || ''); if (!sc || sc === 'الكل') return null; const autoOf = (r) => !!(opt && opt.isAutoCreated && opt.isAutoCreated(r.created_by)); const humOf = (r) => !!(opt && opt.isHumanCreated && opt.isHumanCreated(r.created_by)); const autoQ = String(sp.get('auto') || '') === '1';
    return (r) => { const k = String(r.kind || ''); if (sc === 'مولّدة') return autoOf(r); if (sc === 'شغل') return !autoOf(r) && humOf(r); if (sc === 'مراجعة') return !autoOf(r) && !humOf(r); if (sc === 'فريق AI') return k === 'وظيفة دور' && !autoOf(r); return k !== 'وظيفة دور' && !autoOf(r) && humOf(r) && (!autoQ || r.source === 'تلقائي'); }; })();   // 2026-12-19 (قرار المستخدم)
  const pre = (skipK) => { let o = rows;
    if (filters.length) o = o.filter(r => filters.every(([k, e]) => k === skipK || matchField(byKey[k], r[k], e)));
    if (tree) o = o.filter(tree);
    if (q) o = o.filter(r => fields.some(f => matchField({ t: 'text' }, r[f.k], q)));
    if (scopeFn) o = o.filter(scopeFn);
    return o; };
  let out = pre(null);
  const sort = String(sp.get('sort') || '');
  if (sort) {
    const desc = sort.startsWith('-'); const k = desc ? sort.slice(1) : sort;
    out = out.slice().sort((a, b) => {
      const x = a[k], y = b[k];
      const r = (typeof x === 'number' && typeof y === 'number') ? x - y : String(x == null ? '' : x).localeCompare(String(y == null ? '' : y), 'ar');
      return desc ? -r : r;
    });
  }
  const total = out.length;
  const per = Math.min(500, Math.max(1, +(sp.get('per') || 100)));
  const page = Math.max(0, +(sp.get('page') || 0));
  //   h56: عدّادات الأشرطة (نوع/حالة/مرحلة) من نفس الفلتر، حتى لا تحتاج الشاشة تحميل القائمة كلها
  const facets = {};
  for (const f of fields) {
    const want = f.k === 'type' || f.k === 'status' || f.k === 'stage' || f.filter === 'select' || f.t === 'select';
    if (!want) continue;
    const m = {}; const _undef = f.t === 'select'; for (const r of (filters.some(([k2]) => k2 === f.k) ? pre(f.k) : out)) { const v = r[f.k]; if (v == null || v === '') { if (_undef) m['غير محدد'] = (m['غير محدد'] || 0) + 1; continue; } m[v] = (m[v] || 0) + 1; }   // 2026-12-14: الفاضي بيتعد في شريحة بدل ما يختفي من المجموع
    if (Object.keys(m).length <= 60) facets[f.k] = m;   // قيم الفلاتر المنسدلة
  }
  return { rows: out.slice(page * per, page * per + per), total, page, per, filters: filters.length, tree: !!tree, q, facets, archived: archCount };
}

// ---------- البحث الشامل ----------
const LINK = {
  trucks: (r) => '#/trucks/' + encodeURIComponent(r.code), trailers: (r) => '#/trailers/' + encodeURIComponent(r.code),
  drivers: (r) => '#/drivers/' + encodeURIComponent(r.code), parties: (r) => '#/party/' + encodeURIComponent(r.code),
  operations: (r) => '#/operations/' + encodeURIComponent(r.code), offers: (r) => '#/offers/' + encodeURIComponent(r.code),
  ledger: () => '#/ledger',
};
const TITLE = {
  trucks: (r) => r.head_plate || r.code, trailers: (r) => r.plate || r.code, drivers: (r) => r.name || r.code,
  parties: (r) => r.name || r.code, operations: (r) => r.code, offers: (r) => r.code, ledger: (r) => r.descr || r.code || '',
};
const SUB = {
  trucks: (r) => [r.code, r.type, r.status, r.supplier_name].filter(Boolean).join(' • '),
  trailers: (r) => [r.code, r.type, r.status].filter(Boolean).join(' • '),
  drivers: (r) => [r.code, r.phone, r.status].filter(Boolean).join(' • '),
  parties: (r) => [r.code, r.type, r.phone].filter(Boolean).join(' • '),
  operations: (r) => [r.from_place, r.to_place, r.status, r.plate].filter(Boolean).join(' • '),
  offers: (r) => [r.client_name, r.from_place, r.to_place, r.status].filter(Boolean).join(' • '),
  ledger: (r) => [r.date, r.type, r.amount, r.party_name].filter(Boolean).join(' • '),
};
const LABEL = { trucks: 'الشاحنات', trailers: 'المقطورات', drivers: 'السائقين', parties: 'العملاء والموردين', operations: 'العمليات', offers: 'الطلبات والعروض', ledger: 'الحسابات' };

// ---- h55+: مساعدات البحث (تطبيع الأرقام العربية، مطابقة جزئية، ترتيب) ----
const DZ_AR2EN = { '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4', '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9', '۰': '0', '۱': '1', '۲': '2', '۳': '3', '۴': '4', '۵': '5', '۶': '6', '۷': '7', '۸': '8', '۹': '9' };
function dzNorm(s) { return String(s == null ? '' : s).replace(/[٠-٩۰-۹]/g, (d) => DZ_AR2EN[d] || d).replace(/[\u200e\u200f]/g, '').replace(/\s+/g, ' ').trim().toLowerCase(); }
function SQ(col) {   // تعبير SQL يطبّع الهمزات والمسافات والشرطات لأجل البحث بالشكل الذي يكتبه الناس
  let e = "lower(COALESCE(" + col + ",''))";
  for (const [a, b] of [["أ", "ا"], ["إ", "ا"], ["آ", "ا"], ["ة", "ه"], ["ى", "ي"], [" ", ""], ["-", ""], ["_", ""]]) e = "replace(" + e + ",'" + a + "','" + b + "')";
  return e;
}
function dzFlatLike(q) { return "%" + dzFlat(q).replace(/[\\%_]/g, (c) => "\\" + c) + "%"; }
function dzLike(q) { return '%' + dzNorm(q).replace(/[\\%_]/g, (c) => '\\' + c) + '%'; }
// 2026-12-08: مطبّع واحد لكل الحقول — همزات وة/ه وى/ي، ونسخة تانية من غير مسافات وشرطات للمساحات واللوحات
const dzFold = (s) => dzNorm(s).replace(/[أإآ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه");
const dzFlat = (s) => dzFold(s).replace(/[\s\-_.\/\\]/g, "");
function dzHas(v, q) { const n = dzFold(q), nf = dzFlat(q); if (nf.length < 2) return false; return dzFold(v).includes(n) || dzFlat(v).includes(nf); }
function dzRank(code, q) { const n = dzFold(q), c = dzFold(code); if (c === n) return 0; if (c.startsWith(n)) return 1; if (c.includes(n)) return 2; return 3; }
function dzCanSee(u, M, entity, roles) { const def = M && M.entities ? M.entities[entity] : null; if (def && Array.isArray(def.read) && def.read.length) return def.read.includes(u.role); return (roles || []).includes(u.role); }

function search(u, q, comp, M) {
  const qq = String(q || '').trim();
  if (qq.length < 2) return { q: qq, groups: [] };
  const groups = []; const SCs = require('./scope');   // فحص الصف نفسه فوق صلاحية الشاشة (طلب محمد 65776260)
  for (const e of Object.keys(LABEL)) {
    const def = M.entities[e]; if (!def || !(def.read || []).includes(u.role)) continue;   // نفس صلاحيات الشاشة
    const rows = (comp.R[e] || []).filter(r => !r._arch && !r._deleted && SCs.see(e, r, u, comp));   // البحث لا يرجع سجلًا ليس من حق المستخدم
    const hits = rows.filter(r => (def.fields || []).some(f => matchField({ t: 'text' }, r[f.k], qq) || dzHas(r[f.k], qq)))
      .sort((a, b) => dzRank(a && a.code, qq) - dzRank(b && b.code, qq)).slice(0, 8);
    if (hits.length) groups.push({ entity: e, label: LABEL[e], rows: hits.map(r => ({ code: r.code, title: TITLE[e](r), sub: SUB[e](r), link: LINK[e](r) })) });
  }
  // ---- h55+: مجموعات إضافية في البحث (عملاء محتملين، مستندات، مهام، بوالص، قرارات) ----
  const dzExtra = [
    { entity: 'leads', label: 'العملاء المحتملون', roles: ['admin', 'executive', 'sales', 'data', 'operations'],
      sql: "SELECT code, name, contact, phone, email, stage, address FROM leads WHERE " + SQ('code') + " LIKE ?2 OR " + SQ('name') + " LIKE ?2 OR " + SQ('contact') + " LIKE ?2 OR " + SQ('phone') + " LIKE ?2 OR lower(COALESCE(email,'')) LIKE ?1 LIMIT 5",
      row: (r) => ({ code: r.code, title: r.name || r.code, sub: [r.code, r.contact, r.phone, r.stage, r.address].filter(Boolean).join(' • '), link: '#/leads/' + encodeURIComponent(r.code) }) },
    { entity: 'documents', label: 'المستندات', roles: ['admin', 'executive', 'sales', 'operations', 'accountant', 'data'],
      // ٣١ ديسمبر ٢٠٢٦ (2964 DOC-META-LEAK): البحث العام كان بيرجّع اسم/قسم/وسوم/رقم نقلة أي مستند
      //   لأي دور مسموح له بالمستندات — يعني موظف مبيعات كان بيشوف عناوين «الورق الرسمي» اللي مش من حقه.
      //   الفلتر بقى على أقسام المستخدم نفسه (نفس canSection بتاع المستودع) — الأقسام بتتضاف كـ ?2,?3…
      sql: "SELECT code, name, tags, section, shipment_ref FROM documents WHERE COALESCE(deleted_at,'') = '' AND (lower(COALESCE(code,'')) LIKE ?1 OR lower(COALESCE(name,'')) LIKE ?1 OR lower(COALESCE(tags,'')) LIKE ?1) LIMIT 5",
      scoped: true,
      row: (r) => ({ code: r.code, title: r.name || r.code, sub: [r.code, r.section, r.tags, r.shipment_ref].filter(Boolean).join(' • '), link: '#/documents' }) },
    { entity: 'tasks', label: 'المهام', roles: ['admin', 'executive', 'sales', 'operations', 'accountant', 'data'],
      sql: "SELECT code, title, status, assignee, project FROM tasks WHERE lower(COALESCE(code,'')) LIKE ?1 OR lower(COALESCE(title,'')) LIKE ?1 LIMIT 5",
      row: (r) => ({ code: r.code, title: r.title || r.code, sub: [r.code, r.status, r.assignee, r.project].filter(Boolean).join(' • '), link: '#/tasks/' + encodeURIComponent(r.code) }) },
    { entity: 'bols', label: 'البوالص', roles: ['admin', 'executive', 'operations', 'accountant', 'data'],
      sql: "SELECT bol_no, op_code, status, issued_at FROM bols WHERE 1=1" + D.noTest('bols') + " AND (lower(COALESCE(bol_no,'')) LIKE ?1 OR lower(COALESCE(op_code,'')) LIKE ?1) LIMIT 5",
      row: (r) => ({ code: r.bol_no, title: 'بوليصة ' + r.bol_no, sub: [r.op_code, r.status, r.issued_at].filter(Boolean).join(' • '), link: r.op_code ? '#/operations/' + encodeURIComponent(r.op_code) : '#/waybills' }) },
    { entity: 'sys_decisions', label: 'القرارات', roles: ['admin', 'executive', 'data'],
      sql: "SELECT code, title, status, area, msg_no FROM sys_decisions WHERE lower(COALESCE(code,'')) LIKE ?1 OR lower(COALESCE(title,'')) LIKE ?1 LIMIT 5",
      row: (r) => ({ code: r.code, title: r.title || r.code, sub: [r.code, r.area, r.status, r.msg_no].filter(Boolean).join(' • '), link: '#/sysdec' }) },
  ];
  const dzQ = dzLike(qq), dzQf = dzFlatLike(qq);
  for (const g of dzExtra) {
    try {
      if (!dzCanSee(u, M, g.entity, g.roles)) continue;
      // 2964: المجموعات المعلّمة scoped بتتحصر في أقسام المستخدم — مفيش قسم مسموح ⇒ مفيش نتايج خالص
      let sql = g.sql, args;
      if (g.scoped) {
        const vis = require('./documents').visibleSections(u);
        if (!vis.length) continue;
        sql = g.sql.replace(/\s+LIMIT\s+5\s*$/i, ' AND section IN (' + vis.map((_, i) => '?' + (i + 2)).join(',') + ') LIMIT 5');
        args = [dzQ].concat(vis);
      } else {
        args = g.entity === 'leads' ? [dzQ, dzQf] : [dzQ];
      }
      const found = D.db.prepare(sql).all(...args);
      if (found.length) groups.push({ entity: g.entity, label: g.label, rows: found.map(g.row) });
    } catch { }
  }
  //   الأماكن: جدول مستقل (لا من comp.R)
  try {
    if (['admin', 'executive', 'sales', 'operations', 'accountant', 'data'].includes(u.role)) {
      const pl = D.db.prepare('SELECT code, name, kind, addr_desc FROM places WHERE 1=1' + D.noTest('places')).all()
        .filter(p => dzNorm(p.name).includes(dzNorm(qq)) || dzNorm(p.addr_desc).includes(dzNorm(qq)) || dzNorm(p.code).includes(dzNorm(qq)))
        .slice(0, 8);
      if (pl.length) groups.push({ entity: 'places', label: 'الأماكن', rows: pl.map(p => ({ code: p.code, title: p.name, sub: [p.code, p.kind, p.addr_desc].filter(Boolean).join(' • '), link: '#/places/' + encodeURIComponent(p.code) })) });
    }
  } catch { }
  return { q: qq, groups, count: groups.reduce((s, g) => s + g.rows.length, 0) };
}

// ---------- الفلاتر المحفوظة (لكل مستخدم) ----------
function ensureTable() {
  D.db.exec(`CREATE TABLE IF NOT EXISTS saved_filters (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, entity TEXT NOT NULL, name TEXT NOT NULL, query TEXT NOT NULL, created_at TEXT);
    CREATE UNIQUE INDEX IF NOT EXISTS saved_filters_u ON saved_filters(user_id, entity, name);`);
  //   2026-12-08: مشاركة الفلتر المحفوظ مع كل من بنفس الدور
  const cols = new Set(D.db.prepare('PRAGMA table_info(saved_filters)').all().map((r) => r.name));
  if (!cols.has('shared_role')) D.db.exec('ALTER TABLE saved_filters ADD COLUMN shared_role TEXT');
  if (!cols.has('owner_name')) D.db.exec('ALTER TABLE saved_filters ADD COLUMN owner_name TEXT');
}
const savedList = (u, entity) => { ensureTable();
  const e = String(entity || '');
  const own = D.db.prepare('SELECT id, entity, name, query, created_at, shared_role, owner_name FROM saved_filters WHERE user_id=? AND entity=? ORDER BY name').all(u.id, e);
  const shared = D.db.prepare('SELECT id, entity, name, query, created_at, shared_role, owner_name FROM saved_filters WHERE user_id<>? AND entity=? AND shared_role=? ORDER BY name').all(u.id, e, String(u.role || ''));
  return own.map((r) => Object.assign({}, r, { mine: 1 })).concat(shared.map((r) => Object.assign({}, r, { mine: 0 })));
};
const savedSave = (u, b) => {
  const entity = String(b.entity || '').slice(0, 40), name = String(b.name || '').trim().slice(0, 60), query = String(b.query || '').slice(0, 1000);
  if (!entity || !name) return { error: 'اسم الفلتر مطلوب' };
  ensureTable();
  const ex = D.db.prepare('SELECT id FROM saved_filters WHERE user_id=? AND entity=? AND name=?').get(u.id, entity, name);
  const shareRole = b.share ? String(u.role || '') : null; const owner = String(u.name || u.username || '').slice(0, 60);
  if (ex) D.db.prepare('UPDATE saved_filters SET query=?, created_at=?, shared_role=?, owner_name=? WHERE id=?').run(query, D.now(), shareRole, owner, ex.id);
  else D.db.prepare('INSERT INTO saved_filters (user_id, entity, name, query, created_at, shared_role, owner_name) VALUES (?,?,?,?,?,?,?)').run(u.id, entity, name, query, D.now(), shareRole, owner);
  return { ok: true, shared_role: shareRole };
};
const savedDelete = (u, id) => { ensureTable();
  const row = D.db.prepare('SELECT id, user_id, shared_role FROM saved_filters WHERE id=?').get(+id);
  if (!row) return { ok: true };
  const admin = u.role === 'admin' || u.role === 'executive';
  if (row.user_id !== u.id && !(admin && row.shared_role === String(u.role || ''))) return { error: 'هذا الفلتر ليس لك' };
  D.db.prepare('DELETE FROM saved_filters WHERE id=?').run(+id); return { ok: true };
};

async function route(ctx) {
  const { req, res, url, p, method, u, send, readBody, bad } = ctx;
  if (p[0] === 'refs' && method === 'GET') {   // h56: كل قوائم الربط التي تحتاجها الشاشة في طلب واحد
    const keys = String(url.searchParams.get('keys') || '').split(',').map(s => s.trim()).filter(Boolean).slice(0, 12);
    const out = {};
    for (const k of keys) {
      const def = ctx.M.entities[k]; if (!def || def.custom || !(def.read || []).includes(u.role)) continue;
      out[k] = (ctx.comp.R[k] || []).filter(r => !ctx.hideRow(k, r)).map(r => ctx.visibleRow(k, r, u));
    }
    return send(res, 200, out), true;
  }
  if (p[0] === 'search' && method === 'GET') return send(res, 200, search(u, url.searchParams.get('q'), ctx.comp, ctx.M)), true;
  if (p[0] === 'savedfilters') {
    if (method === 'GET') return send(res, 200, { rows: savedList(u, url.searchParams.get('entity')) }), true;
    if (method === 'POST' && p[1] === 'delete') { const b = await readBody(req); return send(res, 200, savedDelete(u, b.id)), true; }
    if (method === 'POST') { const b = await readBody(req); const r = savedSave(u, b); if (r.error) throw bad(r.error); return send(res, 200, r), true; }
  }
  return false;
}

module.exports = { route, applyList, hasParams, search, matchField, norm, savedList, savedSave, savedDelete, ensureTable, dzFold, dzFlat, dzLike, dzFlatLike, SQ, dzHas, dzRank };
