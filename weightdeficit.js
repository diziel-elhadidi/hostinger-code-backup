'use strict';
// weightdeficit.js — UJ-LOAD-30: تنبيه عجز الوزن.
// السجل والمطالبة موجودين (شاشة العجز + weighmatch)، والناقص كان **الإشعار** لما الفرق يعدّي السماح
// ومفيش بلاغ عجز مسجل. هنا بس: قرار + إشعار + تسجيل. مفيش أي أثر مالي — البلاغ نفسه بيتعمل من شاشة العجز.
// قاعدة البيانات بتتحمّل كسولًا جوه check() — عشان decide() تتست من غير سيرفر ولا قاعدة.

// قرار نقي — بيتست لوحده: عجز ولا لأ، وسببه
// input: { load, unload, tol, has_shortage, already_alerted }
function decide(input) {
  const i = input || {};
  if (i.tol == null || i.tol === '') return { alert: false, why: 'NO_TOL' };   // مفيش سماحية مسجلة = مفيش حكم، مش سماحية صفر
  const load = Number(i.load), unload = Number(i.unload), tol = Number(i.tol);
  if (!Number.isFinite(load) || !Number.isFinite(unload) || load <= 0) return { alert: false, why: 'NO_WEIGHTS' };
  if (!Number.isFinite(tol) || tol < 0) return { alert: false, why: 'NO_TOL' };
  const diff = Math.round((load - unload + Number.EPSILON) * 100) / 100;
  const allowed = Math.round((load * tol + Number.EPSILON) * 100) / 100;
  if (!(diff > 0)) return { alert: false, why: 'NO_DEFICIT', diff, allowed };
  if (diff <= allowed + 1e-9) return { alert: false, why: 'WITHIN_TOLERANCE', diff, allowed };
  if (i.has_shortage) return { alert: false, why: 'SHORTAGE_LOGGED', diff, allowed };
  if (i.already_alerted) return { alert: false, why: 'ALREADY_ALERTED', diff, allowed };
  return { alert: true, why: 'DEFICIT', diff, allowed, pct: load > 0 ? Math.round((diff / load) * 10000) / 100 : null };
}

// الفحص والإشعار على نقلة — بيتنادى بعد التسليم/الإقفال
function check(opCode, by) {
  const D = require('./db');
  const code = String(opCode || '').trim();
  if (!code) return { ok: false, why: 'NO_CODE' };
  let o = null;
  try { o = D.db.prepare('SELECT code, load_weight, unload_weight, truck, offer FROM operations WHERE code=?' + D.noTest('operations')).get(code); } catch (e) { return { ok: false, why: 'DB', error: e && e.message }; }
  if (!o) return { ok: false, why: 'NO_OP' };
  let tol = 0; try { tol = require('./weighmatch').tolOf(o); } catch (e) { tol = 0; }
  let hasShort = false;
  try { hasShort = !!D.db.prepare("SELECT 1 x FROM shortages WHERE operation=? AND COALESCE(status,'') NOT IN ('ملغي','مرفوض') LIMIT 1").get(code); } catch (e) { hasShort = false; }
  const tag = 'wdef-' + code;
  let already = false;
  try { already = !!D.db.prepare("SELECT 1 x FROM notifications WHERE tag=? LIMIT 1").get(tag); } catch (e) { already = false; }
  const d = decide({ load: o.load_weight, unload: o.unload_weight, tol, has_shortage: hasShort, already_alerted: already });
  if (!d.alert) return Object.assign({ ok: true }, d);
  // WEIGHT-SHORTAGE-MESSAGE-UNIT (١ يناير ٢٠٢٧، تصحيح main بصف مخزّن): operations.load_weight بالكيلو،
  //   مش بالطن. الدليل: OP-2027-002 عنده load_weight=15000 وunload_weight=14980 وtons=14.98، و
  //   portal.js:793 بيسمّي نفس القيمة weight_kg، وweighmatch بيكتبها من صافي تذاكر الميزان بالكيلو.
  //   فالرسالة القديمة كانت بتقول «20 طن» لعجز 20 كجم — غلط ١٠٠٠ مرة.
  const _kg = (n) => (n >= 1000 ? (Math.round(n / 10) / 100) + ' طن' : n + ' كجم');
  const msg = 'النقلة ' + code + ': عجز وزن ' + _kg(d.diff) + ' بين التحميل والتفريغ (المسموح ' + _kg(d.allowed) + (d.pct != null ? ' — ' + d.pct + '%' : '') + ') ومفيش بلاغ عجز مسجل. سجّل البلاغ من شاشة العجز.';
  try {
    const NT = require('./notify');
    NT.safe(() => NT.notify(NT.staffExact(['operations', 'accountant', 'admin']), { title: 'عجز وزن على نقلة', body: msg, url: '/staff/#/shortages', tag , type: 'trip'}));
  } catch (e) { /* الإشعار مايوقفش العملية */ }
  try { D.audit(by || 'النظام', 'weight_deficit_alert', 'operations', code, { diff: d.diff, allowed: d.allowed, pct: d.pct }); } catch (e) {}
  return Object.assign({ ok: true, alerted: true }, d);
}

module.exports = { decide, check };
