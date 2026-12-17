'use strict';
// h49: الأماكن (تحميل/تنزيل) + مستندات المكان
//   - المكان يتخزن مرة واحدة ويتستخدم في كل الشحنات بعده.
//   - وصف العنوان بالعربي إلزامي (الإحداثيات لوحدها مش كفاية).
//   - مستندات المكان: تصريح دخول / تفويض سيارة وسائق / متطلبات سلامة، بنوع ورقم وجهة مصدرة وتواريخ وملف.
//   - تحذيرات قبل التشغيل: مستند منتهي أو ناقص، أو شاحنة من غير مقطورة/سائق (بتظهر في شاشة الشحنة).
//   - canSeeOpDocs: مكان واحد لقرار مين يشوف مستندات الشحنة والمكان.
const fs = require('node:fs'); const path = require('node:path');
const D = require('./db'); const EX = require('./extras'); const K = require('./compute'); const M = require('./meta');


// p88: لزق لينك مكان من خرائط جوجل ← إحداثيات + اسم + عنوان (من السيرفر، عشان الـredirect والـCORS)
const HTTPS = require('node:https');
const OKHOST = (h) => /^(www\.|maps\.)?google\.[a-z.]{2,6}$/.test(h) || h === 'maps.app.goo.gl' || h === 'goo.gl' || h === 'g.co';
const dec = (s) => { try { return decodeURIComponent(s); } catch { return s; } };
function coordsOf(raw) {
  const s = dec(dec(String(raw || ''))); const ok = (a, b) => isFinite(a) && isFinite(b) && Math.abs(a) <= 90 && Math.abs(b) <= 180 && (a !== 0 || b !== 0);
  const pats = [/!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/, /@(-?\d{1,2}\.\d+),(-?\d{1,3}\.\d+)/, /[?&](?:q|query|ll|destination|center|daddr)=(-?\d{1,2}\.\d+)[,+ ]+(-?\d{1,3}\.\d+)/, /\/(?:search|place|dir)\/(-?\d{1,2}\.\d+),\+?(-?\d{1,3}\.\d+)/, /^\s*(-?\d{1,2}\.\d+)\s*[,،\s]\s*(-?\d{1,3}\.\d+)\s*$/];
  for (const re of pats) { const m = s.match(re); if (m && ok(+m[1], +m[2])) return { lat: +m[1], lng: +m[2] }; }
  return null; }
function nameOf(raw) { const m = dec(dec(String(raw || ''))).match(/\/place\/([^/@?]+)/); if (!m) return null; const t = m[1].split('&')[0].replace(/\+/g, ' ').replace(/[\u202a-\u202e]/g, '').trim(); if (!t || /^-?\d+\.\d+,/.test(t)) return null;
  const i = t.search(/[,،]/); const cl = (x) => String(x).replace(/&.*$/, '').replace(/^[\s,،]+/, '').replace(/[\s,،]+$/, '').trim(); return i > 0 ? { name: cl(t.slice(0, i)), addr: cl(t.slice(i + 1)) } : { name: cl(t), addr: '' }; }
const hop = (u) => new Promise((resolve, reject) => { const x = new URL(u); if (x.protocol !== 'https:' || !OKHOST(x.hostname)) return reject(new Error('host'));
  const rq = HTTPS.request(x, { method: 'GET', headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh) Safari/605.1.15', 'Accept-Language': 'ar' }, timeout: 8000 }, (r) => { r.resume(); resolve({ status: r.statusCode, loc: r.headers.location ? new URL(r.headers.location, u).toString() : null }); });
  rq.on('timeout', () => rq.destroy(new Error('timeout'))); rq.on('error', reject); rq.end(); });
async function resolveOne(url) { let s0 = String(url || '').trim(); const mU = s0.match(/https?:\/\/[^\s]+/i); let u = mU ? mU[0].replace(/[)\]}>"'\u060c\u061b,.]+$/, '') : s0.split(/\s+/).pop(); if (!/^https?:\/\//i.test(u)) { const c = coordsOf(u); return c ? { final: u } : null; } u = u.replace(/^http:/i, 'https:');
  for (let i = 0; i < 6; i++) { const c = coordsOf(u); if (c && nameOf(u)) return { final: u }; let r; try { r = await hop(u); } catch { return c ? { final: u } : (i ? { final: u } : null); } if (r.status >= 300 && r.status < 400 && r.loc) { u = r.loc; continue; } break; }
  return { final: u }; }
async function resolveLink(url) { const s0 = String(url || '').trim(); const mU = s0.match(/https?:\/\/[^\s]+/i); const base = mU ? mU[0].replace(/[)\]}>"'\u060c\u061b,.]+$/, '') : s0.split(/\s+/).pop(); const r = await resolveOne(base); if (!r) return null;
  const rest = mU ? s0.slice(mU.index + mU[0].length).trim() : ''; if (coordsOf(r.final) || !rest || /https?:\/\//i.test(rest) || !/\/place\//.test(r.final)) return r;
  const w = rest.split(/\s+/).slice(0, 6); const j = await resolveOne(base + '%20' + w.join('%20')); return j && nameOf(j.final) ? j : r; }
const nomi = (q) => new Promise((resolve) => { const rq = HTTPS.get('https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=eg&accept-language=ar&q=' + encodeURIComponent(q), { headers: { 'User-Agent': 'Diziel-Ops/1.0 (ops@diziel.app)' }, timeout: 8000 }, (r) => { let b = ''; r.on('data', (c) => { b += c; if (b.length > 50000) r.destroy(); }); r.on('end', () => { try { const j = JSON.parse(b)[0]; resolve(j ? { lat: +j.lat, lng: +j.lon } : null); } catch { resolve(null); } }); });
  rq.on('timeout', () => rq.destroy()); rq.on('error', () => resolve(null)); });
async function parseLink(raw) { const r = await resolveLink(raw); if (!r) return null; const c = coordsOf(r.final), n = nameOf(r.final);
  if (c) return Object.assign({ approx: false, name: n ? n.name : '', addr: n ? n.addr : '' }, c);
  if (n) { const tries = [n.addr, n.addr.replace(/^\d+\s+/, ''), n.addr.split(/[,،]/).slice(0, 2).join(' ')].filter(Boolean); for (const q of tries) { const g = await nomi(q); if (g) return Object.assign({ approx: true, name: n.name, addr: n.addr }, g); } return { nocoords: true, name: n.name, addr: n.addr }; }
  return null; }

const READ = ['admin', 'executive', 'sales', 'operations', 'accountant', 'data'];   // 7 ديسمبر: المحاسب شغال على الأماكن، لكن المقر والفروع مقفول عليه تحت
const WRITE = ['admin', 'executive', 'operations'];
const DEL = ['admin', 'executive'];
const KINDS = ['تحميل', 'تنزيل', 'تحميل وتنزيل'];
const SITE_TYPES = ['مقر رئيسي', 'فرع', 'موقع تحميل/تنزيل'];
const OPEN_TASK = ['جديدة', 'قيد التنفيذ', 'بانتظار الاعتماد'], CLOSED_OPS = ['تم التسليم', 'مقفلة مالياً', 'ملغاة'];
const DOC_KINDS = ['تصريح دخول', 'تفويض سيارة وسائق', 'ساملة', 'متطلبات سلامة', 'أخرى'];
const ACTIVE_OPS = ['جاري التنفيذ', 'تم التحميل', 'في الطريق'];

const canRead = (u) => READ.includes(u.role);
const canWrite = (u) => WRITE.includes(u.role);

function nextCode() {
  const rows = D.db.prepare("SELECT code FROM places WHERE 1=1" + D.noTest('places')).all();
  let n = 0; for (const r of rows) { const m = /^PL-(\d+)$/.exec(String(r.code || '')); if (m) n = Math.max(n, +m[1]); }
  return 'PL-' + String(n + 1).padStart(3, '0');
}
const num = (v) => (v === null || v === undefined || v === '' ? null : (isFinite(+v) ? +v : null));
const dayOf = (v) => String(v || '').slice(0, 10);
function expiryOf(doc, today) {
  if (!doc.expires_at) return { state: 'غير محدد', days: null };
  const days = Math.round((Date.parse(dayOf(doc.expires_at)) - Date.parse(today)) / 86400000);
  return { state: days < 0 ? 'منتهي' : days <= 30 ? 'ينتهي قريباً' : 'ساري', days };
}

// كل مستندات مكان مع حالة الصلاحية
function docsOf(code, today) {
  const t = today || new Date().toISOString().slice(0, 10);
  return D.db.prepare('SELECT id, place, kind, number, issuer, issued_at, expires_at, name, mime, size, note, created_at, created_by FROM place_docs WHERE place=? ORDER BY id DESC').all(String(code || ''))
    .map(d => Object.assign(d, expiryOf(d, t)));
}
// مكان واحد مع مستنداته
function placeOf(code) { return D.db.prepare('SELECT * FROM places WHERE 1=1' + D.noTest('places') + ' AND code=?').get(String(code || '')) || null; }

// تحذيرات مكان: مستند منتهي أو نوع مستند مطلوب ناقص
function placeWarnings(code, today) {
  const p = placeOf(code); if (!p) return [{ kind: 'place_missing', text: `المكان ${code} مش مسجل في الأماكن` }];
  const docs = docsOf(code, today); const out = [];
  const exp = docs.filter(d => d.state === 'منتهي');
  if (exp.length) out.push({ kind: 'place_doc_expired', place: code, text: `مستند منتهي في ${p.name || code}: ${exp.map(d => d.kind + (d.number ? ' ' + d.number : '')).join('، ')}` });
  const soon = docs.filter(d => d.state === 'ينتهي قريباً');
  if (soon.length) out.push({ kind: 'place_doc_soon', place: code, text: `مستند قرب ينتهي في ${p.name || code}: ${soon.map(d => d.kind + ' (' + d.days + ' يوم)').join('، ')}` });
  if (!docs.length) out.push({ kind: 'place_doc_none', place: code, text: `${p.name || code} مفيهوش أي مستندات مسجلة (تصاريح دخول/تفويض/سلامة)` });
  return out;
}

// تحذيرات التشغيل لعملية: المكانين + الشاحنة + السائق
function opWarnings(op, today) {
  if (!op) return [];
  const out = [];
  const truck = op.truck ? K.computeAll().maps.trk.get(op.truck) : null;
  if (op.truck && !op.trailer_code && !op.trailer) out.push({ kind: 'no_trailer', text: `الشاحنة ${truck ? truck.head_plate || truck.code : op.truck} من غير مقطورة` });
  if (!op.driver) out.push({ kind: 'no_driver', text: 'الشحنة من غير سائق' });
  if (op.driver) {
    const d = D.db.prepare('SELECT code, name, license_exp FROM drivers WHERE 1=1' + D.noTest('drivers') + ' AND code=?').get(String(op.driver));
    if (d && d.license_exp && dayOf(d.license_exp) < (today || new Date().toISOString().slice(0, 10))) out.push({ kind: 'driver_license', text: `رخصة ${require('./notifytext').cleanName(d.name || '') || 'السائق'} منتهية (${dayOf(d.license_exp)})` });
    if (d && !d.license_exp) out.push({ kind: 'driver_license_none', text: `${require('./notifytext').cleanName(d.name || '') || 'السائق'} من غير تاريخ انتهاء رخصة` });
  }
  const seen = new Set(); for (const code of [...new Set([op.from_place_id, op.to_place_id].filter(Boolean))]) for (const w of placeWarnings(code, today)) { const k = w.kind + '|' + w.text; if (!seen.has(k)) { seen.add(k); out.push(w); } }   // نفس المكان في التحميل والتنزيل = تحذير واحد
  return out;
}

// ===== الرؤية: مكان واحد لقرار مين يشوف مستندات الشحنة والمكان =====
// المكتب والإدارة دايماً. السواق والعميل/المورد بس طول ما العملية مفتوحة وهم معنيين بيها.
// بعد إقفال العملية: يرجع للصلاحيات العادية (السواق ما يفضلش شايف مستندات عميل تاني).
function canSeeOpDocs(u, op) {
  if (!u || !op) return false;
  if (['admin', 'executive', 'operations', 'accountant', 'data', 'sales'].includes(u.role)) return true;
  const open = ACTIVE_OPS.includes(op.status);
  if (!open) return false;
  if (u.role === 'driver') return String(op.driver || '') === String(u.party || '');
  if (u.role === 'portal') { const p = String(u.party || ''); return !!p && (String(op.client || '') === p || String(op.supplier || '') === p); }
  return false;
}


// ===== شاشة المقر/الفروع: كل الأرقام من مفاتيح حقيقية (الشاحنة.base_place / المهمة.place_id / العملية.from_place_id,to_place_id / العهدة ← العملية) =====
const sees = (u, e, row) => { const d = M.entities[e]; return !!d && require('./roles').allows(u, d, 'read') && EX.canSeeRow(e, row, u); };
function hubData(u) {
  const R = K.computeAll().R; const places = D.db.prepare('SELECT * FROM places WHERE 1=1' + D.noTest('places') + ' ORDER BY CASE site_type WHEN \'مقر رئيسي\' THEN 0 WHEN \'فرع\' THEN 1 ELSE 2 END, code').all();   // TEST-FILTER: نفس السبب
  const can = (e) => !!M.entities[e] && require('./roles').allows(u, M.entities[e], 'read');
  const trucks = can('trucks') ? R.trucks.filter(t => t.base_place) : [];
  const tasks = can('tasks') ? R.tasks.filter(t => t.place_id && sees(u, 'tasks', t)) : [];
  const ops = can('operations') ? R.operations.filter(o => o.from_place_id || o.to_place_id) : [];
  const opBy = new Map(R.operations.map(o => [o.code, o]));
  const cust = can('custody') ? R.custody.filter(c => sees(u, 'custody', c)) : [];
  const out = places.map(pl => {
    const c = pl.code;
    const tk = trucks.filter(t => t.base_place === c), tsk = tasks.filter(t => t.place_id === c);
    const st = ops.filter(o => o.from_place_id === c), en = ops.filter(o => o.to_place_id === c);
    const cu = cust.filter(x => { const o = opBy.get(x.operation); return o && (o.from_place_id === c || o.to_place_id === c); });
    const live = (x) => !CLOSED_OPS.includes(x.status);
    return { place: pl, trucks: tk, tasks: tsk, starts: st, ends: en, custody: cu,
      counts: { trucks: tk.length, trucks_busy: tk.filter(t => t.status === 'في عملية').length, tasks_open: tsk.filter(t => OPEN_TASK.includes(t.status)).length, tasks_all: tsk.length,
        trips_start: st.length, trips_start_open: st.filter(live).length, trips_end: en.length, trips_end_open: en.filter(live).length, custody: cu.filter(x => x._on).length, custody_wait: cu.filter(x => x._wait).length } };
  });
  return { out, can: { trucks: can('trucks'), tasks: can('tasks'), operations: can('operations'), custody: can('custody') } };
}
const pick = (o, ks) => { const r = {}; for (const k of ks) r[k] = o[k] ?? null; return r; };
function hubRoute(ctx, today) {
  const { res, url, p, method, u, send, nf } = ctx;
  const { out, can } = hubData(u); const q = (k) => String(url.searchParams.get(k) || '').trim();
  if (!p[2]) {   // قائمة + عدّادات + فلتر (type / region / q)
    let rows = out; const ty = q('type'), rg = q('region'), qq = q('q');
    if (ty) rows = rows.filter(r => r.place.site_type === ty); if (rg) rows = rows.filter(r => r.place.region === rg);
    if (qq) rows = rows.filter(r => (r.place.name + ' ' + r.place.code + ' ' + (r.place.addr_desc || '')).includes(qq));
    const sum = (k) => rows.reduce((a, r) => a + r.counts[k], 0);
    return send(res, 200, { site_types: SITE_TYPES, regions: [...new Set(out.map(r => r.place.region).filter(Boolean))].sort(), can,
      totals: { places: rows.length, trucks: sum('trucks'), tasks_open: sum('tasks_open'), trips_start_open: sum('trips_start_open'), trips_end_open: sum('trips_end_open'), custody: sum('custody') },
      rows: rows.map(r => ({ code: r.place.code, name: r.place.name, site_type: r.place.site_type || 'موقع تحميل/تنزيل', region: r.place.region || '', lat: r.place.lat, lng: r.place.lng, addr_desc: r.place.addr_desc, active: r.place.active, counts: r.counts })) }), true;
  }
  const r = out.find(x => x.place.code === p[2]); if (!r) throw nf('المكان غير موجود');
  const opRow = (o) => Object.assign(pick(o, ['code', 'status', 'start_date', 'from_place', 'to_place', 'plate', 'driver_name', 'client_name']), { from_place_id: o.from_place_id, to_place_id: o.to_place_id });
  const R = K.computeAll().R;
  const free = { trucks: can.trucks ? R.trucks.filter(t => !t.base_place).map(t => ({ code: t.code, plate: t.head_plate })) : [], tasks: can.tasks ? R.tasks.filter(t => !t.place_id && OPEN_TASK.includes(t.status) && sees(u, 'tasks', t)).map(t => ({ code: t.code, title: t.title })) : [] };
  return send(res, 200, { place: Object.assign({}, r.place, { docs_list: undefined }), can, counts: r.counts, free,
    trucks: r.trucks.map(t => pick(t, ['code', 'head_plate', 'status', 'supplier_name', 'tons'])),
    tasks: r.tasks.map(t => pick(t, ['code', 'title', 'status', 'priority', 'due', 'assignee_name', 'due_status'])),
    starts: r.starts.map(opRow), ends: r.ends.map(opRow),
    custody: r.custody.map(c => ({ code: c.code, operation: c.operation, state: c.state, amount: c.amount, cur: c.cur || null, date: c.date, plate: c.plate })) }), true;
}

async function route(ctx) {
  const { req, res, url, p, method, u, send, readBody, bad, forbid, nf } = ctx;
  if (p[0] !== 'places') return false;
  if (!canRead(u)) throw forbid('الأماكن للتشغيل والإدارة'); if (u.role === 'accountant' && String(p[1] || '') === 'hub') throw forbid('المقر والفروع مش من شغل الحسابات');   // 7 ديسمبر
  const today = new Date().toISOString().slice(0, 10);

  if (method === 'GET' && p[1] === 'hub') return hubRoute(ctx, today);
  if (method === 'GET' && !p[1]) {
    const rows = D.db.prepare('SELECT * FROM places WHERE 1=1' + D.noTest('places') + ' ORDER BY code').all().map(r => {   // TEST-FILTER: الأماكن مش من M.entities فمش بتمر على scope.see
      const docs = docsOf(r.code, today);
      return Object.assign({}, r, { docs: docs.length, expired: docs.filter(d => d.state === 'منتهي').length, soon: docs.filter(d => d.state === 'ينتهي قريباً').length, docs_list: docs });
    });
    return send(res, 200, { rows, kinds: KINDS, doc_kinds: DOC_KINDS }), true;
  }
  if (method === 'GET' && p[1] && p[2] === 'docs' && p[3] && p[4] === 'file') {   // /places/CODE/docs/ID/file
    const d = D.db.prepare('SELECT * FROM place_docs WHERE id=? AND place=?').get(+p[3], String(p[1])); if (!d) throw nf('المستند غير موجود');
    EX.sendStored(res, url, d.stored, d.name || 'file', nf); return true;
  }
  if (method === 'GET' && p[1] === 'warnings') {   // /places/warnings?op=OP-CODE
    const code = String(url.searchParams.get('op') || ''); const op = K.computeAll().R.operations.find(o => o.code === code);
    return send(res, 200, { warnings: opWarnings(op, today), from: op ? op.from_place_id || '' : '', to: op ? op.to_place_id || '' : '' }), true;
  }
  if (method === 'GET' && p[1]) {   // /places/CODE
    const r = placeOf(p[1]); if (!r) throw nf('المكان غير موجود');
    return send(res, 200, Object.assign({}, r, { docs_list: docsOf(r.code, today), doc_kinds: DOC_KINDS })), true;
  }

  const body = method === 'POST' ? await readBody(req, 12e6) : {};
  if (method === 'POST' && p[1] === 'parse-link') {
    if (!canWrite(u)) throw forbid('إضافة الأماكن للتشغيل والإدارة'); if (require('./track').tooMany('plink|' + u.id, 12)) throw bad('محاولات كتير. استنى دقيقة وجرّب تاني.');
    const r = await parseLink(String(body.url || '').slice(0, 800)); if (!r) throw bad('اللينك ده مش مقروء، الصق لينك المكان من خرائط جوجل');
    if (r.nocoords) return send(res, 200, { ok: true, nocoords: true, name: r.name || '', addr: r.addr || '' }), true;
    return send(res, 200, { ok: true, lat: +r.lat.toFixed(6), lng: +r.lng.toFixed(6), name: r.name || '', addr: r.addr || '', approx: !!r.approx }), true;
  }
  // 2026-12-14 (طلب محمد عبر main): مسافة الطريق بين مكاني النقلة.
  // الترتيب: مسافة مسجّلة على النقلة → جدول مسافات الطرق → محرك التوجيه (OSRM).
  // بند 85 (2026-12-17): لو المحرك رجّع خط مستقيم، بنقبل ونسجّل distance_kind=straight — المسافة معلومة مش شرط.
  // الرفض بقى للمحرك اللي مش راجع أي مسافة خالص.
  if (method === 'POST' && p[1] === 'road-distance') {
    if (!canWrite(u)) throw forbid('حساب المسافة للتشغيل والإدارة');
    const code = String(body.op || '').trim();
    const op = D.db.prepare('SELECT code,from_place_id,to_place_id,distance_km FROM operations WHERE code=?').get(code);
    if (!op) throw nf('النقلة غير موجودة');
    if (op.distance_km != null && +op.distance_km > 0) return send(res, 200, { ok: true, km: +op.distance_km, source: 'trip', unchanged: true }), true;
    const a = op.from_place_id, b = op.to_place_id;
    if (!a || !b) throw bad('النقلة محتاجة مكان التحميل ومكان التنزيل الأول');
    const pair = D.db.prepare('SELECT km FROM place_distances WHERE (a_code=? AND b_code=?) OR (a_code=? AND b_code=?) ORDER BY km LIMIT 1').get(a, b, b, a);
    if (pair && +pair.km > 0) {
      D.db.prepare('UPDATE operations SET distance_km=?, updated_at=? WHERE code=?').run(+pair.km, D.now(), code); D.bump();
      D.audit(u.username, 'op_distance_table', 'operations', code, { km: +pair.km, from: a, to: b });
      return send(res, 200, { ok: true, km: +pair.km, source: 'table' }), true;
    }
    const pa = D.db.prepare('SELECT lat,lng,name FROM places WHERE code=?').get(a), pb = D.db.prepare('SELECT lat,lng,name FROM places WHERE code=?').get(b);
    if (!pa || !pb || pa.lat == null || pb.lat == null) throw bad('المكانين لازم يكون لهم إحداثيات على الخريطة');
    const g = await require('./geo').roadKm(+pa.lat, +pa.lng, +pb.lat, +pb.lng);
    if (!g || !(+g.km > 0)) throw bad('محرك التوجيه مش راجع مسافة للنقطتين دلوقتي. سجّل المسافة يدويًا.');   // بند 85: الخط المستقيم مقبول
    const KIND = (g.kind === 'road') ? 'road' : 'straight';
    // بند 85 (قرار محمد 2026-12-17): مفيش خصم بسبب فرق الطريق — الفرق سطر معلومة على النقلة وخلاص، مفيش فلوس بتتغير.
    const SKM = (g.straight_km != null && +g.straight_km > 0) ? Math.round(+g.straight_km * 10) / 10 : null;
    const DIFF = (KIND === 'straight' && SKM != null) ? Math.round((+g.km - SKM) * 10) / 10 : null;
    const NOTE = KIND === 'straight'
      ? ('مسافة خط مستقيم مقبولة ' + (+g.km) + ' كم' + (SKM != null ? ' · الخط المستقيم الخام ' + SKM + ' كم · الفرق ' + DIFF + ' كم مسجّل للمعلومة' : ' — مفيش مسافة طريق للمقارنة') + ' — مفيش خصم ولا تعديل سعر.')
      : null;
    D.tx(() => {
      D.db.prepare('INSERT INTO place_distances(a_code,b_code,km,source,computed_at) VALUES(?,?,?,?,?) ON CONFLICT(a_code,b_code) DO UPDATE SET km=excluded.km, source=excluded.source, computed_at=excluded.computed_at').run(a, b, +g.km, 'osrm', D.now());
      D.db.prepare('UPDATE operations SET distance_km=?, distance_kind=?, distance_note=?, updated_at=? WHERE code=?').run(+g.km, KIND, NOTE, D.now(), code);   // بند 85: النوع وسطر الفرق بيتسجلوا
      D.audit(u.username, 'op_distance_' + KIND, 'operations', code, { km: +g.km, kind: KIND, straight_km: SKM, diff_km: DIFF, from: a, to: b });
    });
    D.bump();
    return send(res, 200, { ok: true, km: +g.km, source: KIND, straight: KIND === 'straight', straight_km: SKM, diff_km: DIFF, note: NOTE }), true;
  }
  if (method === 'POST' && !p[1]) {   // إضافة مكان
    if (!canWrite(u)) throw forbid('إضافة الأماكن للتشغيل والإدارة');
    const name = String(body.name || '').trim().slice(0, 120), desc = String(body.addr_desc || '').trim().slice(0, 600);
    if (!name) throw bad('اسم المكان مطلوب');
    if (!desc) throw bad('وصف العنوان بالعربي إلزامي — الإحداثيات لوحدها مش كفاية. اكتب علامة واضحة توصل المكان.');
    const lat = num(body.lat), lng = num(body.lng);
    if (lat != null && (lat < -90 || lat > 90)) throw bad('خط العرض غلط');
    if (lng != null && (lng < -180 || lng > 180)) throw bad('خط الطول غلط');
    // p54h49: نفس الاسم + نفس النقطة = مكان مكرر — نمنعه ونقول للمستخدم يعدّل الموجود
    if (lat != null && lng != null) { const n = name.replace(/\s+/g, ' ').trim(); const same = D.db.prepare('SELECT code, name, lat, lng FROM places WHERE 1=1' + D.noTest('places')).all().find(p => String(p.name || '').replace(/\s+/g, ' ').trim() === n && Math.abs((+p.lat || 0) - lat) < 0.00005 && Math.abs((+p.lng || 0) - lng) < 0.00005);
      if (same) throw bad(`المكان ده مسجل بالفعل (${same.code}) بنفس الاسم والنقطة. عدّله بدل ما تضيفه تاني.`); }
    const kind = KINDS.includes(body.kind) ? body.kind : 'تحميل';
    const st = SITE_TYPES.includes(body.site_type) ? body.site_type : 'موقع تحميل/تنزيل';
    if (st === 'مقر رئيسي' && D.db.prepare("SELECT 1 FROM places WHERE 1=1" + D.noTest('places') + " AND site_type='مقر رئيسي' AND active=1").get()) throw bad('فيه مقر رئيسي مسجل بالفعل. عدّله أو حوّله لفرع الأول.');
    if (st !== 'موقع تحميل/تنزيل' && (lat == null || lng == null)) throw bad('المقر والفرع لازم له إحداثيات عشان يظهر على الخريطة');
    const code = nextCode(); const now = D.now();
    const nameEn = String(body.name_en || '').trim().slice(0, 120) || null;   // 2026-12-15: الاسم الإنجليزي (فاضي = يدخل قايمة «ناقص ترجمة»)
    D.db.prepare('INSERT INTO places (code,name,name_en,kind,lat,lng,addr_desc,contact_name,contact_phone,work_hours,notes,active,site_type,region,created_at,created_by) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
      .run(code, name, nameEn, kind, lat, lng, desc, String(body.contact_name || '').slice(0, 80), String(body.contact_phone || '').slice(0, 30), String(body.work_hours || '').slice(0, 120), String(body.notes || '').slice(0, 400), 1, st, String(body.region || '').trim().slice(0, 80), now, u.username);
    D.audit(u.username, 'place_create', 'places', code, { name });
    return send(res, 200, { ok: true, code }), true;
  }
  if (method === 'POST' && p[1] && p[2] === 'link') {   // ربط شاحنة (base_place) أو مهمة (place_id) بمكان، أو فكّه
    const r = placeOf(p[1]); if (!r) throw nf('المكان غير موجود');
    const e = String(body.entity || ''); if (!['trucks', 'tasks'].includes(e)) throw bad('الربط للشاحنات والمهام فقط');
    if (!require('./roles').allows(u, M.entities[e], 'update') && !canWrite(u)) throw forbid('مالكش صلاحية الربط');
    const col = e === 'trucks' ? 'base_place' : 'place_id'; const row = K.computeAll().R[e].find(x => x.code === String(body.code || '')); if (!row) throw nf('السجل غير موجود');
    if (!EX.canSeeRow(e, row, u)) throw forbid('مالكش صلاحية على السجل ده');
    if (e === 'tasks' && !(EX.isMgr(u) || row.created_by === u.username || (!!u.employee && row.assignee === u.employee))) throw forbid('ربط المهمة لمن كلّف بها أو المكلّف أو الإدارة');
    const to = body.unlink ? null : r.code; D.tx(() => { D.db.prepare(`UPDATE "${e}" SET "${col}"=?, updated_at=?, updated_by=? WHERE code=?`).run(to, D.now(), u.username, row.code); D.audit(u.username, 'place_link', e, row.code, { place: to, was: row[col] || null }); }); D.bump();
    return send(res, 200, { ok: true }), true;
  }
  if (method === 'POST' && p[1] === 'link-op') {   // ربط مكانين بشحنة (من شاشة الشحنة)
    if (!canWrite(u)) throw forbid('ربط الأماكن بالشحنة للتشغيل والإدارة');
    const code = String(body.op || '').trim(); const op = K.computeAll().R.operations.find(o => o.code === code);
    if (!op) throw nf('الشحنة غير موجودة');
    const from = body.from === undefined ? op.from_place_id : (String(body.from || '') || null);
    const to = body.to === undefined ? op.to_place_id : (String(body.to || '') || null);
    for (const c of [from, to].filter(Boolean)) if (!placeOf(c)) throw bad('المكان ' + c + ' مش مسجل في الأماكن');
    // تغيير مكان التحميل أو التعتيق بيغيّر بروفايل العطلة: العطلة بالساعات المعتمدة ترجع للاعتماد
    const reopen = K.detHoursRec(op) && op.det_review === 'معتمدة' && ((from || null) !== (op.from_place_id || null) || (to || null) !== (op.to_place_id || null));
    D.tx(() => { D.db.prepare('UPDATE operations SET from_place_id=?, to_place_id=?, updated_at=?, updated_by=? WHERE code=?').run(from, to, D.now(), u.username, code);
      if (reopen) { D.db.prepare("UPDATE operations SET det_review='بانتظار الاعتماد', det_review_by=NULL, det_review_at=NULL, det_hours_amt=NULL, det_hours_c_amt=NULL, det_hours_nights=NULL, det_hours_cfg=NULL, det_hours_s_cur=NULL, det_hours_c_cur=NULL, det_client=NULL, det_client_by=NULL, det_client_at=NULL, det_client_note=NULL WHERE code=?").run(code); D.audit(u.username, 'detention_reopen', 'operations', code, { changed: { from_place_id: { from: op.from_place_id || null, to: from }, to_place_id: { from: op.to_place_id || null, to } }, amount_was: op.det_hours_amt ?? null }); }
      D.audit(u.username, 'op_places_link', 'operations', code, { from, to }); }); D.bump();
    return send(res, 200, { ok: true, warnings: opWarnings(Object.assign({}, op, { from_place_id: from, to_place_id: to }), today) }), true;
  }
  // بروفايل عطلة المكان: سماح وشرايح وبيات وبنود وعملة (المكان الدولي بعملته). null = يرجع للبروفايل المحلي الافتراضي.
  // تعديله ما يغيّرش العطلات المعتمدة قبل كده (مبلغها متثبّت على النقلة)
  if (method === 'POST' && p[1] && p[2] === 'det-profile') {
    if (!['admin', 'executive'].includes(u.role)) throw forbid('بروفايل العطلة للإدارة بس'); const r = placeOf(p[1]); if (!r) throw nf('المكان غير موجود');
    const pr = body.profile == null ? null : body.profile; if (pr) { const err = M.detProfileError(pr, (D.getSettings().lists || {}).currencies || []); if (err) throw bad('بروفايل العطلة: ' + err); }
    const old = D.db.prepare('SELECT det_profile FROM places WHERE 1=1' + D.noTest('places') + ' AND code=?').get(r.code).det_profile; const v = pr ? JSON.stringify(M.detProfileClean(pr)) : null;
    D.db.prepare('UPDATE places SET det_profile=?, updated_at=?, updated_by=? WHERE code=?').run(v, D.now(), u.username, r.code); D.audit(u.username, 'det_profile_place', 'places', r.code, { from: old ? JSON.parse(old) : null, to: v ? JSON.parse(v) : null }); D.bump();
    return send(res, 200, { ok: true, profile: v ? JSON.parse(v) : null }), true;
  }
  if (method === 'POST' && p[1] && !p[2]) {   // تعديل مكان
    if (!canWrite(u)) throw forbid('تعديل الأماكن للتشغيل والإدارة');
    const r = placeOf(p[1]); if (!r) throw nf('المكان غير موجود');
    const name = body.name === undefined ? r.name : String(body.name || '').trim().slice(0, 120);
    const desc = body.addr_desc === undefined ? r.addr_desc : String(body.addr_desc || '').trim().slice(0, 600);
    if (!name) throw bad('اسم المكان مطلوب');
    if (!desc) throw bad('وصف العنوان بالعربي إلزامي — الإمكان مايتحفظش من غير وصف');
    const st2 = body.site_type === undefined ? (r.site_type || 'موقع تحميل/تنزيل') : (SITE_TYPES.includes(body.site_type) ? body.site_type : (r.site_type || 'موقع تحميل/تنزيل'));
    if (st2 === 'مقر رئيسي' && D.db.prepare("SELECT 1 FROM places WHERE 1=1" + D.noTest('places') + " AND site_type='مقر رئيسي' AND active=1 AND code<>?").get(r.code)) throw bad('فيه مقر رئيسي تاني مسجل. حوّله لفرع الأول.');
    const lat2 = body.lat === undefined ? r.lat : num(body.lat), lng2 = body.lng === undefined ? r.lng : num(body.lng);
    if (st2 !== 'موقع تحميل/تنزيل' && (lat2 == null || lng2 == null)) throw bad('المقر والفرع لازم له إحداثيات عشان يظهر على الخريطة');
    D.db.prepare('UPDATE places SET site_type=?, region=?, name=?, name_en=?, kind=?, lat=?, lng=?, addr_desc=?, contact_name=?, contact_phone=?, work_hours=?, notes=?, active=?, updated_at=?, updated_by=? WHERE code=?')
      .run(st2, body.region === undefined ? (r.region || '') : String(body.region || '').trim().slice(0, 80), name, body.name_en === undefined ? (r.name_en || null) : (String(body.name_en || '').trim().slice(0, 120) || null), KINDS.includes(body.kind) ? body.kind : r.kind, lat2, lng2, desc,
        body.contact_name === undefined ? r.contact_name : String(body.contact_name || '').slice(0, 80), body.contact_phone === undefined ? r.contact_phone : String(body.contact_phone || '').slice(0, 30),
        body.work_hours === undefined ? r.work_hours : String(body.work_hours || '').slice(0, 120), body.notes === undefined ? r.notes : String(body.notes || '').slice(0, 400),
        body.active === undefined ? r.active : (body.active ? 1 : 0), D.now(), u.username, r.code);
    D.bump();   // D21: تحديث مكان بالـSQL مباشرة — لازم كاش compute يتبطل
    D.audit(u.username, 'place_update', 'places', r.code, { name });
    return send(res, 200, { ok: true }), true;
  }
  if (method === 'POST' && p[2] === 'docs' && !p[3]) {   // إضافة مستند مكان
    if (!canWrite(u)) throw forbid('مستندات المكان للتشغيل والإدارة');
    const r = placeOf(p[1]); if (!r) throw nf('المكان غير موجود');
    const kind = DOC_KINDS.includes(body.kind) ? body.kind : 'أخرى';
    if (!body.data) throw bad('الملف مطلوب');
    const up = EX.storeUpload(body.name, body.data, bad);
    const ins = D.db.prepare('INSERT INTO place_docs (place,kind,number,issuer,issued_at,expires_at,name,mime,size,stored,note,created_at,created_by) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)')
      .run(r.code, kind, String(body.number || '').slice(0, 80), String(body.issuer || '').slice(0, 120), dayOf(body.issued_at) || null, dayOf(body.expires_at) || null, up.name, up.mime, up.size, up.stored, String(body.note || '').slice(0, 300), D.now(), u.username);
    D.audit(u.username, 'place_doc_add', 'places', r.code, { kind, number: String(body.number || ''), expires: dayOf(body.expires_at) || null });
    return send(res, 200, { ok: true, id: Number(ins.lastInsertRowid) }), true;
  }
  if (method === 'POST' && p[2] === 'docs' && p[3] && p[4] === 'del') {   // حذف مستند
    if (!DEL.includes(u.role)) throw forbid('حذف مستندات المكان للإدارة');
    const d = D.db.prepare('SELECT * FROM place_docs WHERE id=? AND place=?').get(+p[3], String(p[1])); if (!d) throw nf('المستند غير موجود');
    EX.removeStored(d.stored); D.db.prepare('DELETE FROM place_docs WHERE id=?').run(d.id);
    D.audit(u.username, 'place_doc_del', 'places', d.place, { kind: d.kind, number: d.number || '' });
    return send(res, 200, { ok: true }), true;
  }
  throw nf();
}

module.exports = { route, canSeeOpDocs, opWarnings, placeWarnings, docsOf, placeOf, DOC_KINDS, KINDS, SITE_TYPES };
