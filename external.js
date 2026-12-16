'use strict';
// رحلات خارجية (3ب): المالك أو الوكيل يشغّل رحلة خارج ديزل بعد إقرار، وبكود تتبع، وبموافقة الإدارة.
// الحسابات بينه وبين جهته. ديزل بتشوف الرحلة وسعرها لمراقبة السوق بس، وهي **جدول مستقل**: مش في دفتر ديزل ولا العمولة ولا التقييم ولا تقارير الأرباح.
// قاعدة 27 نوفمبر: ما فيش رحلة لعربية برا الامتثال، وما فيش رحلة تبدأ من غير موافقة الأدمن أو مسؤول التشغيل.
const crypto = require('node:crypto');
const D = require('./db'); const M = require('./meta'); const K = require('./compute'); const S = require('./states');

const ST = { pending: 'بانتظار الموافقة', approved: 'معتمدة', rejected: 'مرفوضة', done: 'تمت', cancelled: 'ملغاة' };
const clip = (v, n) => String(v ?? '').trim().slice(0, n);
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;
const cfg = () => { const S = D.getSettings(); return { enabled: S.external_trips_enabled !== false, ack: String(S.external_trip_ack || ''), maxOpen: Number.isFinite(+S.external_trip_max_open) && +S.external_trip_max_open > 0 ? +S.external_trip_max_open : 20 }; };
const deciders = (u) => M.MANAGERS.includes(u.role) || u.role === 'operations';

function nextCode() { const y = new Date().getFullYear(); const r = D.db.prepare("SELECT code FROM external_trips WHERE code LIKE ? ORDER BY id DESC LIMIT 1").get('EX-' + y + '-%'); const n = r ? parseInt(r.code.split('-')[2], 10) + 1 : 1; return `EX-${y}-${String(n).padStart(3, '0')}`; }
const linkOf = (code) => D.db.prepare('SELECT * FROM track_links WHERE operation=? AND revoked=0 ORDER BY id DESC LIMIT 1').get(code);
function view(r, admin) {
  const L = r.status === 'approved' ? linkOf(r.code) : null;
  const v = { id: r.id, code: r.code, status: r.status, status_label: ST[r.status], truck: r.truck, plate: r.plate || '', driver_name: r.driver_name || '', driver_code: r.driver || '',   // رقم السواق مبيتبعتش بره from_place: r.from_place, to_place: r.to_place, cargo: r.cargo || '', cargo_type: r.cargo_type || '', trip_scope: r.trip_scope, tons: r.tons, price: r.price, currency: r.currency || 'جنيه', start_date: r.start_date, ack_at: r.ack_at, reject_reason: r.reject_reason || '', created_at: r.created_at, done_at: r.done_at || null, notes: r.notes || '',
    tracking: L ? { token: L.token, path: '/t/' + L.token } : null, can_complete: r.status === 'approved', can_cancel: r.status === 'pending' };
  if (admin) { const who = r.kind === 'agent' ? D.db.prepare('SELECT name FROM agents WHERE code=?').get(r.by_party) : D.getRow('parties', r.by_party); Object.assign(v, { kind: r.kind, by_party: r.by_party, by_name: who ? who.name : '', ack_text: r.ack_text || '', approved_by: r.approved_by || '', approved_at: r.approved_at || null }); }
  return v;
}
function truckAllowed(kind, byCode, t) {
  if (!t) return false; if (kind === 'owner') return t.supplier === byCode || require('./linking').ownsTruck(t.code, byCode);   // 2026-12-15: الملكية من مصدر واحد
  return require('./links').fleetOf(byCode).includes(t.code);   // عربيات الوكيل الخاصة واللي بيديرها
}
function create({ kind, byCode, body, bad, nf }) {
  const c = cfg(); if (!c.enabled) throw bad('الرحلات الخارجية مقفولة حالياً.');
  if (body.ack !== true) throw bad('لازم توافق على الإقرار الأول.');
  const comp = K.computeAll(); const t = comp.maps.trk.get(String(body.truck || '').trim()); if (!truckAllowed(kind, byCode, t)) throw nf('العربية دي مش تابعة لك');
  if (t.approval && t.approval !== 'معتمد') throw bad('العربية لسه مش معتمدة من الإدارة.');
  if (t.license_status === 'منتهي' || t.license_status === 'غير مسجل') throw bad('ما ينفعش رحلة لعربية تراخيصها منتهية أو غير مسجلة. جدّدها الأول.');
  // 2026-12-17 (قرار محمد): التسجيل الذاتي — العربية ما تبقاش قابلة للتشغيل قبل رخصة + تأمين + صورة وش السواق، والرسالة بتقول الناقص بالاسم.
  { const _miss = [];
    if (!t.insurance_doc_id) _miss.push('صورة التأمين');
    if (String(t.driver_photo_state || '') !== 'approved') _miss.push('صورة وش السواق');
    if (_miss.length) throw bad('العربية مش جاهزة للتشغيل — ناقص: ' + _miss.join(' · ') + '. ارفعهم من صفحة العربية وهيتراجعوا قبل التشغيل.'); }
  const from = clip(body.from_place, 80), to = clip(body.to_place, 80); if (from.length < 2 || to.length < 2) throw bad('اكتب نقطة التحميل ووجهة التسليم.');
  // 2026-12-17 (قرار محمد): كان `DEFAULT_LISTS.trip_scopes` مش موجودة ⇒ TypeError ⇒ 500 لكل POST، ولو اتوجدت كان أي نطاق غلط بيرجع «داخلي» في سكوت. بقى رفض برسالة فيها المسموح.
  const scopes = M.tripScopes((D.getSettings() || {}).lists || {});
  const rawScope = String(body.trip_scope == null ? '' : body.trip_scope).trim();
  const scope = rawScope || (scopes.indexOf('داخلي') >= 0 ? 'داخلي' : (scopes[0] || 'داخلي'));
  if (scopes.length && scopes.indexOf(scope) < 0) throw bad('نطاق النقلة «' + clip(rawScope, 40) + '» مش معروف — المسموح: ' + scopes.join(' · '));
  const tons = body.tons === undefined || body.tons === '' || body.tons === null ? null : +body.tons; if (tons !== null && !(tons > 0 && tons < 1000)) throw bad('الحمولة بالطن: رقم صحيح.');
  const price = body.price === undefined || body.price === '' || body.price === null ? null : +body.price; if (price !== null && !(price >= 0 && price < 1e9)) throw bad('السعر: رقم صحيح.');
  let dname = clip(body.driver_name, 80), dphone = clip(body.driver_phone, 20); const dcode = clip(body.driver, 20); if (dcode) { const d = comp.maps.drv.get(dcode); if (d) { dname = dname || d.name; dphone = dphone || d.phone || ''; } }
  if (dname.length < 2) throw bad('اكتب اسم السائق.');
  const open = D.db.prepare("SELECT COUNT(*) n FROM external_trips WHERE by_party=? AND status IN ('pending','approved')").get(byCode).n; if (open >= c.maxOpen) throw bad('عندك رحلات خارجية كتير مفتوحة. اقفل اللي خلصت الأول.');
  const code = nextCode(); const now = D.now();
  D.db.prepare('INSERT INTO external_trips(code,kind,by_party,truck,plate,driver_name,driver_phone,from_place,to_place,cargo,cargo_type,trip_scope,tons,price,currency,start_date,status,ack_text,ack_at,created_at,notes) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .run(code, kind, byCode, t.code, t.head_plate || '', dname, dphone || null, from, to, clip(body.cargo, 120) || null, M.DEFAULT_LISTS.cargo_types.includes(body.cargo_type) ? body.cargo_type : (clip(body.cargo_type, 40) || null), scope, tons, price === null ? null : r2(price), clip(body.currency, 12) || 'جنيه', /^\d{4}-\d{2}-\d{2}$/.test(String(body.start_date || '')) ? body.start_date : K.todayISO(), 'pending', c.ack, now, now, clip(body.notes, 300) || null);
  D.audit(byCode, 'external_create', 'external_trips', code, { truck: t.code, from, to });
  const NT = require('./notify'); NT.safe(() => NT.notify(NT.staff([...M.MANAGERS, 'operations']), { title: 'رحلة خارجية بتستنى موافقتك', body: `${code}: ${from} ← ${to}`, url: '/staff/#/external', tag: 'ex-' + code }));
  return { code };
}
const mine = (kind, byCode, id) => D.db.prepare('SELECT * FROM external_trips WHERE id=? AND kind=? AND by_party=?').get(+id, kind, byCode);
function submitterAct({ kind, byCode, id, action, bad, nf }) {
  const r = mine(kind, byCode, id); if (!r) throw nf('الرحلة غير موجودة');
  if (action === 'cancel') { if (r.status !== 'pending') throw bad('الإلغاء قبل الموافقة بس.'); S.assertMove('external_trips', r.status, 'cancelled', undefined, bad); D.db.prepare("UPDATE external_trips SET status='cancelled' WHERE id=? AND status='pending'").run(r.id); }
  else if (action === 'complete') { if (r.status !== 'approved') throw bad('الرحلة مش معتمدة وجارية.'); S.assertMove('external_trips', r.status, 'done', undefined, bad); D.tx(() => { D.db.prepare("UPDATE external_trips SET status='done', done_at=? WHERE id=? AND status='approved'").run(D.now(), r.id); D.db.prepare('UPDATE track_links SET revoked=1 WHERE operation=?').run(r.code); }); }
  else throw nf();
  D.audit(byCode, 'external_' + action, 'external_trips', r.code, {}); return { ok: true };
}
function decide({ u, id, action, reason, bad, nf }) {
  const r = D.db.prepare('SELECT * FROM external_trips WHERE id=?').get(+id); if (!r) throw nf('الرحلة غير موجودة'); if (r.status !== 'pending') throw bad('الرحلة اتردّ عليها قبل كده.');
  if (action === 'approve' || action === 'reject') S.assertMove('external_trips', r.status, action === 'approve' ? 'approved' : 'rejected', u.role, bad);
  if (action === 'approve') { const token = crypto.randomBytes(24).toString('base64url');
    D.tx(() => { if (!D.db.prepare("UPDATE external_trips SET status='approved', approved_by=?, approved_at=? WHERE id=? AND status='pending'").run(u.username, D.now(), r.id).changes) throw bad('الرحلة اتردّ عليها قبل كده.'); D.db.prepare('INSERT INTO track_links(token,operation,created_at,created_by) VALUES(?,?,?,?)').run(token, r.code, D.now(), u.username); }); }
  else if (action === 'reject') { const why = clip(reason, 300); if (why.length < 3) throw bad('اكتب سبب الرفض.'); D.db.prepare("UPDATE external_trips SET status='rejected', reject_reason=?, approved_by=?, approved_at=? WHERE id=? AND status='pending'").run(why, u.username, D.now(), r.id); }
  else throw nf();
  D.audit(u.username, 'external_' + action, 'external_trips', r.code, { reason: clip(reason, 300) || undefined });
  const NT = require('./notify'); NT.safe(() => { const ids = r.kind === 'agent' ? D.db.prepare("SELECT id FROM users WHERE role='agent' AND active=1 AND party=?").all(r.by_party).map(x => x.id) : NT.party(r.by_party); if (ids.length) NT.notify(ids, { title: action === 'approve' ? 'اتعتمدت الرحلة الخارجية' : 'اترفضت الرحلة الخارجية', body: `${r.code}${action === 'reject' ? ': ' + clip(reason, 120) : ': رابط التتبع جاهز'}`, url: '/', tag: 'ex-' + r.code }); });
  return { ok: true };
}
const listFor = (kind, byCode) => D.db.prepare('SELECT * FROM external_trips WHERE kind=? AND by_party=? ORDER BY id DESC LIMIT 200').all(kind, byCode).map(r => view(r, false));
// مراقبة السوق: متوسط السعر والسعر للطن لكل خط ونوع رحلة (من الرحلات الخارجية المعتمدة والمنتهية اللي ليها سعر)
function market() {
  const rows = D.db.prepare("SELECT from_place, to_place, trip_scope, tons, price FROM external_trips WHERE status IN ('approved','done') AND price IS NOT NULL").all(); const g = new Map();
  for (const r of rows) { const k = r.from_place + '|' + r.to_place + '|' + r.trip_scope; const x = g.get(k) || { from_place: r.from_place, to_place: r.to_place, trip_scope: r.trip_scope, n: 0, sum: 0, tn: 0, ts: 0 }; x.n++; x.sum += r.price; if (r.tons > 0) { x.tn++; x.ts += r.price / r.tons; } g.set(k, x); }
  return [...g.values()].map(x => ({ from_place: x.from_place, to_place: x.to_place, trip_scope: x.trip_scope, trips: x.n, avg_price: r2(x.sum / x.n), avg_per_ton: x.tn ? r2(x.ts / x.tn) : null, avg_per_ton_note: 'استرشادي' })).sort((a, b) => b.trips - a.trips);
}
// شكل مناسب لصفحة التتبع العامة (track.js)
function asTrack(code) {
  const r = D.db.prepare('SELECT * FROM external_trips WHERE code=?').get(code); if (!r) return null;
  return { code: r.code, status: r.status === 'approved' ? 'جاري التنفيذ' : ST[r.status], approval: r.status === 'approved' ? 'معتمد' : 'مرفوض', from_place: r.from_place, to_place: r.to_place, plate: r.plate, driver_name: r.driver_name };
}
async function route({ req, res, url, p, method, u, send, readBody, bad, forbid, nf }) {
  if (p[0] !== 'external-trips') return false;
  const ok = (x) => (send(res, 200, x), true);
  if (!deciders(u) && !M.FINANCE.includes(u.role) && !require('./perms').can(u, 'operations', 'view')) throw forbid('الرحلات الخارجية للإدارة والتشغيل والحسابات');
  if (method === 'GET' && p[1] === 'market') return ok({ routes: market() });
  if (method === 'GET' && !p[1]) { const st = url && url.searchParams.get('status'); const rows = D.db.prepare('SELECT * FROM external_trips ' + (st && ST[st] ? 'WHERE status=? ' : '') + 'ORDER BY id DESC LIMIT 300').all(...(st && ST[st] ? [st] : [])).map(r => view(r, true)); return ok({ trips: rows, pending: rows.filter(x => x.status === 'pending').length }); }
  if (method === 'POST' && p[1] && p[2]) { if (!deciders(u)) throw forbid('الموافقة للإدارة ومسؤول التشغيل'); const b = await readBody(req); return ok(decide({ u, id: p[1], action: p[2], reason: b.reason, bad, nf })); }
  throw nf();
}
module.exports = { route, create, submitterAct, listFor, market, asTrack, cfg, ST };
