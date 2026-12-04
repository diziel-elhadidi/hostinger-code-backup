'use strict';
// h55: فلترة وبحث على السيرفر + فلاتر محفوظة لكل مستخدم.
//   - الفلترة بتتعمل على الصفوف بعد ما بتعدي على صلاحيات الشاشة (visibleRow)، فمفيش فلتر يسرّب صف مش من حقه.
//   - الشكل: /api/<entity>?f.status=متاحة&f.tons=>=20&q=بحث&sort=-code&page=0&per=100
//   - من غير أي باراميتر، الرد بيفضل قايمة زي الأول (توافق مع الشاشات القديمة).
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
  if (f && f.t === 'date') return matchDate(v, e);
  if (f && NUM_T.has(f.t)) return matchNum(v, e);
  return norm(v).includes(norm(e));
}

const hasParams = (sp) => {
  for (const k of sp.keys()) if (k.startsWith('f.') || ['q', 'page', 'per', 'sort', 'pside'].includes(k)) return true;
  return false;
};
// h57: عميل/مورد على السيرفر — الإجمالي بيتحسب على الجدول كله مش على اللي اتجاب في الصفحة
const PARTY_SIDE = { clients: (t) => String(t || '').startsWith('عميل'), suppliers: (t) => !String(t || '').startsWith('عميل') };

function applyList(rows, def, sp) {
  const fields = def.fields || []; const byKey = {}; for (const f of fields) byKey[f.k] = f;
  const arch = String(sp.get('arch') || '') === '1';   // h56: المؤرشف بس
  const archCount = rows.filter(r => r._arch).length; rows = rows.filter(r => !!r._arch === arch);
  const side = PARTY_SIDE[String(sp.get('pside') || '')]; if (side) rows = rows.filter(r => side(r.type));   // h57: عميل/مورد قبل أي عدّ أو صفحة
  const filters = []; for (const [k, v] of sp.entries()) if (k.startsWith('f.') && String(v) !== '') filters.push([k.slice(2), v]);
  const q = String(sp.get('q') || '').trim();
  let out = rows;
  if (filters.length) out = out.filter(r => filters.every(([k, e]) => matchField(byKey[k], r[k], e)));
  if (q) out = out.filter(r => fields.some(f => matchField({ t: 'text' }, r[f.k], q)));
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
  // h56: عدّادات الأشرطة (نوع/حالة/مرحلة) من نفس الفلتر، عشان الشاشة متحتاجش تحمّل القايمة كلها
  const facets = {};
  for (const f of fields) {
    const want = f.k === 'type' || f.k === 'status' || f.k === 'stage' || f.filter === 'select' || f.t === 'select';
    if (!want) continue;
    const m = {}; for (const r of out) { const v = r[f.k]; if (v == null || v === '') continue; m[v] = (m[v] || 0) + 1; }
    if (Object.keys(m).length <= 60) facets[f.k] = m;   // قيم الفلاتر المنسدلة
  }
  return { rows: out.slice(page * per, page * per + per), total, page, per, filters: filters.length, q, facets, archived: archCount };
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

function search(u, q, comp, M) {
  const qq = String(q || '').trim();
  if (qq.length < 2) return { q: qq, groups: [] };
  const groups = [];
  for (const e of Object.keys(LABEL)) {
    const def = M.entities[e]; if (!def || !(def.read || []).includes(u.role)) continue;   // نفس صلاحيات الشاشة
    const rows = (comp.R[e] || []).filter(r => !r._arch && !r._deleted);
    const hits = rows.filter(r => (def.fields || []).some(f => matchField({ t: 'text' }, r[f.k], qq))).slice(0, 8);
    if (hits.length) groups.push({ entity: e, label: LABEL[e], rows: hits.map(r => ({ code: r.code, title: TITLE[e](r), sub: SUB[e](r), link: LINK[e](r) })) });
  }
  // الأماكن: جدول مستقل (مش من comp.R)
  try {
    if (['admin', 'executive', 'sales', 'operations', 'accountant', 'data'].includes(u.role)) {
      const pl = D.db.prepare('SELECT code, name, kind, addr_desc FROM places').all()
        .filter(p => norm(p.name).includes(norm(qq)) || norm(p.addr_desc).includes(norm(qq)) || norm(p.code).includes(norm(qq)))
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
}
const savedList = (u, entity) => D.db.prepare('SELECT id, entity, name, query, created_at FROM saved_filters WHERE user_id=? AND entity=? ORDER BY name').all(u.id, String(entity || ''));
const savedSave = (u, b) => {
  const entity = String(b.entity || '').slice(0, 40), name = String(b.name || '').trim().slice(0, 60), query = String(b.query || '').slice(0, 1000);
  if (!entity || !name) return { error: 'اسم الفلتر مطلوب' };
  ensureTable();
  const ex = D.db.prepare('SELECT id FROM saved_filters WHERE user_id=? AND entity=? AND name=?').get(u.id, entity, name);
  if (ex) D.db.prepare('UPDATE saved_filters SET query=?, created_at=? WHERE id=?').run(query, D.now(), ex.id);
  else D.db.prepare('INSERT INTO saved_filters (user_id, entity, name, query, created_at) VALUES (?,?,?,?,?)').run(u.id, entity, name, query, D.now());
  return { ok: true };
};
const savedDelete = (u, id) => { ensureTable(); D.db.prepare('DELETE FROM saved_filters WHERE id=? AND user_id=?').run(+id, u.id); return { ok: true }; };

async function route(ctx) {
  const { req, res, url, p, method, u, send, readBody, bad } = ctx;
  if (p[0] === 'refs' && method === 'GET') {   // h56: كل قوايم الربط اللي الشاشة محتاجاها في طلب واحد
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

module.exports = { route, applyList, hasParams, search, matchField, norm, savedList, savedSave, savedDelete, ensureTable };
