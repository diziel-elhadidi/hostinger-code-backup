'use strict';
// ============================================================================
// vendortrucklinks.js — P40 · VENDOR-TRUCK-LINK-HISTORY
//   تاريخ مين كان مربوط بالعربية وإمتى: كل ربط/فك بيتسجل بصف (من · إلى · مين · ليه)،
//   والربط النشط واحد بس لكل عربية. مش مجرد عمود trucks.supplier اللي بيتكتب فوق بعضه.
//
//   GET  /api/vendor-admin/trucks/:code/history   تاريخ الربط لعربية
//   GET  /api/vendor-admin/trucks/history          تاريخ كل العربيات (تقرير)
//   POST /api/vendor-admin/trucks/:code/link      { supplier, reason } — ربط/نقل لمزود تاني
//   POST /api/vendor-admin/trucks/:code/unlink    { reason }        — فك الربط
// ============================================================================
const D = require('./db');

const ADMINS = ['admin', 'executive', 'data', 'operations'];
const ACTIVE = 'نشط', ENDED = 'منتهي';
// نفس قايمة الحالات الفعّالة في assist.js:17 — مصدر واحد معناها
const ACTIVE_TRIP = ['جاري التنفيذ', 'تم التحميل', 'في الطريق'];

const err = (m) => { const e = new Error(m); e.status = 400; return e; };
const forbid = (m) => { const e = new Error(m); e.status = 403; return e; };
const nf = (m) => { const e = new Error(m); e.status = 404; return e; };
const conflict = (m) => { const e = new Error(m); e.status = 409; return e; };
const clip = (v, n) => String(v == null ? '' : v).trim().slice(0, n || 200);

D.db.exec(`CREATE TABLE IF NOT EXISTS vendor_truck_links (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  truck TEXT NOT NULL,
  supplier TEXT,
  status TEXT NOT NULL DEFAULT '${ACTIVE}',
  from_at TEXT,
  to_at TEXT,
  by_user TEXT,
  reason TEXT,
  created_at TEXT,
  updated_at TEXT
)`);
D.db.exec("CREATE INDEX IF NOT EXISTS vtl_truck ON vendor_truck_links(truck, status)");
D.db.exec("CREATE UNIQUE INDEX IF NOT EXISTS vtl_one_active ON vendor_truck_links(truck) WHERE status='نشط'");

function truckRow(code) { return D.db.prepare('SELECT code,head_plate,supplier FROM trucks WHERE code=?').get(clip(code, 40)) || null; }
function activeOf(truck) { return D.db.prepare("SELECT * FROM vendor_truck_links WHERE truck=? AND status=? ORDER BY id DESC LIMIT 1").get(clip(truck, 40), ACTIVE) || null; }
function historyOf(truck) { return D.db.prepare('SELECT * FROM vendor_truck_links WHERE truck=? ORDER BY id DESC').all(clip(truck, 40)); }

// VENDOR-TRUCK-UNLINK-TRANSFER-API: حارس «العربية مش في خدمة» قبل أي ربط/فك.
// قاعدتان موجودتان بالفعل، بنفس المصدر: حالة العربية من قايمة meta.js:27
// (فيها «في عملية» = في خدمة) والحالات الفعّالة للنقلات من assist.js:17.
const IN_SERVICE_STATUS = ['في عملية'];
function inService(code) {
  const t = D.db.prepare('SELECT code,status FROM trucks WHERE code=?').get(clip(code, 40)) || null;
  if (t && IN_SERVICE_STATUS.includes(String(t.status || ''))) return 'العربية في خدمة (حالة: ' + t.status + ')';
  const ph = ACTIVE_TRIP.map(() => '?').join(',');
  const row = D.db.prepare('SELECT code,status FROM operations WHERE truck=? AND status IN (' + ph + ') LIMIT 1').get(clip(code, 40), ...ACTIVE_TRIP);
  return row ? 'العربية في خدمة (رحلة ' + row.code + ' — ' + row.status + ')' : null;
}

// 318947566 (قرار محمد، ٣١ ديسمبر ٢٠٢٦): «نقل العربية بين مزودين حر — من غير موظف ومن غير موافقة.
// المالك بينقل بنفسه، وإشعار للمزود القديم والجديد.» ⇒ applyTransfer هي المسار الوحيد للنقل،
// وبتتنادى من مسار الموظف ومن مسار المالك في البوابة. مفيش أي خطوة موافقة أو مراجعة في النص.
function applyTransfer(code, body, u) {
  const t = truckRow(code); if (!t) throw nf('عربية غير موجودة: ' + clip(code, 40));
  const busy = inService(t.code); if (busy) throw conflict(busy);
  const supplier = clip(body && body.supplier, 40);
  if (!supplier) throw err('كود المزود مطلوب');
  const sp = D.db.prepare("SELECT code,name FROM parties WHERE code=? AND type=?").get(supplier, 'مورد');
  if (!sp) throw nf('مزود غير موجود: ' + supplier);
  const cur = activeOf(t.code);
  if (cur && cur.supplier === supplier) throw err('العربية مربوطة بالمزود ده بالفعل');
  const now = D.now();
  D.tx(() => {
    if (cur) D.db.prepare('UPDATE vendor_truck_links SET status=?, to_at=?, reason=?, by_user=?, updated_at=? WHERE id=?').run(ENDED, now, clip(body && body.reason, 200) || 'نقل لمزود تاني', u.username || u.name || null, now, cur.id);
    D.db.prepare('INSERT INTO vendor_truck_links(truck,supplier,status,from_at,by_user,reason,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)')
      .run(t.code, supplier, ACTIVE, now, u.username || u.name || null, clip(body && body.reason, 200) || null, now, now);
    D.db.prepare('UPDATE trucks SET supplier=?, updated_at=? WHERE code=?').run(supplier, now, t.code);
  });
  try { D.audit(u.username || 'system', 'truck_vendor_link', 'trucks', t.code, { supplier, from: cur ? cur.supplier : null }); } catch (e) { }
  // 3175 (قرار محمد 2025-12-31): النقل بيحصل على طول — مفيش موافقة من المزود الجديد.
  // اللي بيتطلب: إشعار للطرفين (القديم خرج · الجديد بقى تحت مسؤوليته) + السجل فوق (من/إلى/مين).
  notifyParties(t, cur ? cur.supplier : null, supplier, sp, now);
  return { ok: true, truck: t.code, supplier, previous: cur ? cur.supplier : null, notified: [cur ? cur.supplier : null, supplier].filter(Boolean) };
}

function linkTruck(code, body, u) {
  if (!u || !ADMINS.includes(u.role)) throw forbid('ربط/نقل العربية بين المزودين للتشغيل أو الإدارة');
  return applyTransfer(code, body, u);
}

// إشعار الطرفين — إشعار مش استئذان: مفيش حد بيوافق على النقل، بس مفيش حد بيتفاجئ بيه.
function notifyParties(t, from, to, spNew, now) {
  try {
    const NT = require('./notify');
    const plate = (t && (t.head_plate || t.code)) || '';
    const label = (code) => { try { const r = D.db.prepare('SELECT name FROM parties WHERE code=?').get(code); return (r && r.name) || code; } catch (e) { return code; } };
    if (from) NT.safe(() => NT.notify(NT.party(from), { title: 'العربية خرجت من حسابك', body: 'العربية ' + plate + ' اتنقلت لمزود تاني (' + label(to) + ') بتاريخ ' + now + '.', url: '/supplier/#/trucks', tag: 'vtl-out-' + t.code + '-' + now, type: 'trucks' }));
    NT.safe(() => NT.notify(NT.party(to), { title: 'عربية اتضافت لك', body: 'العربية ' + plate + ' بقت تحت حسابك' + (from ? ' (نقل من ' + label(from) + ')' : '') + ' بتاريخ ' + now + '.', url: '/supplier/#/trucks', tag: 'vtl-in-' + t.code + '-' + now, type: 'trucks' }));
    return true;
  } catch (e) { return false; }
}

function unlinkTruck(code, body, u) {
  if (!u || !ADMINS.includes(u.role)) throw forbid('فك ربط العربية للمزود للتشغيل أو الإدارة');
  const t = truckRow(code); if (!t) throw nf('عربية غير موجودة: ' + clip(code, 40));
  const busy = inService(t.code); if (busy) throw conflict(busy);
  const cur = activeOf(t.code); if (!cur) throw nf('العربية مش مربوطة بمزود');
  const reason = clip(body && body.reason, 200);
  if (reason.length < 3) throw err('سبب فك الربط إلزامي');
  const now = D.now();
  D.tx(() => {
    D.db.prepare('UPDATE vendor_truck_links SET status=?, to_at=?, reason=?, by_user=?, updated_at=? WHERE id=?').run(ENDED, now, reason, u.username || u.name || null, now, cur.id);
    D.db.prepare('UPDATE trucks SET supplier=NULL, updated_at=? WHERE code=?').run(now, t.code);
  });
  try { D.audit(u.username || 'system', 'truck_vendor_unlink', 'trucks', t.code, { supplier: cur.supplier, reason }); } catch (e) { }
  try { const NT = require('./notify'); NT.safe(() => NT.notify(NT.party(cur.supplier), { title: 'العربية اتفصلت من حسابك', body: 'العربية ' + ((t.head_plate || t.code)) + ' اتفصلت من حسابك بتاريخ ' + now + '. السبب: ' + reason, url: '/supplier/#/trucks', tag: 'vtl-unlink-' + t.code + '-' + now, type: 'trucks' })); } catch (e) { }
  return { ok: true, truck: t.code, unlinked: cur.supplier };
}

function report() {
  const trucks = D.db.prepare('SELECT code,head_plate FROM trucks ORDER BY code').all();
  const rows = trucks.map((t) => {
    const h = historyOf(t.code); const act = h.find((x) => x.status === ACTIVE) || null;
    return { truck: t.code, plate: t.head_plate || t.code, supplier: act ? act.supplier : null, since: act ? act.from_at : null, links: h.length, last_change: h.length ? h[0].from_at || h[0].to_at : null };
  }).filter((x) => x.links > 0);
  return { rows, totals: { trucks_with_history: rows.length, active_links: rows.filter((x) => x.supplier).length } };
}

async function route(ctx) {
  const { p, method, u, send, readBody } = ctx;
  if (!p || p[0] !== 'vendor-admin' || p[1] !== 'trucks') return false;
  if (!u) throw forbid('محتاج تسجيل دخول');
  if (!ADMINS.includes(u.role)) throw forbid('تاريخ ربط العربيات بالمزودين للتشغيل والإدارة');
  if (method === 'GET' && p[2] === 'history' && !p[3]) { send(ctx.res, 200, report()); return true; }
  if (method === 'GET' && p[3] === 'history') { const t = truckRow(decodeURIComponent(p[2])); if (!t) throw nf('عربية غير موجودة'); send(ctx.res, 200, { truck: t.code, plate: t.head_plate, rows: historyOf(t.code) }); return true; }
  if (method === 'POST' && p[3] === 'link') { send(ctx.res, 200, linkTruck(decodeURIComponent(p[2]), await readBody(ctx.req), u)); return true; }
  if (method === 'POST' && p[3] === 'unlink') { send(ctx.res, 200, unlinkTruck(decodeURIComponent(p[2]), await readBody(ctx.req), u)); return true; }
  return false;
}

module.exports = { route, linkTruck, applyTransfer, unlinkTruck, historyOf, activeOf, report, inService, ADMINS, ACTIVE, ENDED, ACTIVE_TRIP };
