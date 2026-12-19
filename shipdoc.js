'use strict';
// 2026-12-15 (قرار محمد عبر Main): مستندات السواق والعربية للعميل — على نقلته هو بس، وبعد موافقة السواق.
// بند ٢ (قرار محمد): صورة الرقم القومي تُعرض للعميل أيضًا — نفس الحاجز بالضبط: موافقة السائق + نقلته هو + audit على كل عرض.
// شرط النشر: نص driver_consent لازم يسمّي الرقم القومي صريح إنه بيتعرض على العميل.
const D = require('./db'); const K = require('./compute');
const DRV_LICENSE_KINDS = ['رخصة القيادة', 'رخصة قيادة', 'رخصة السواق'];
const DRV_NID_KINDS = ['بطاقة الرقم القومي', 'صورة البطاقة', 'الرقم القومي', 'صورة الرقم القومي'];
const TRK_LICENSE_KINDS = ['رخصة العربية', 'رخصة القيادة للشاحنة', 'رخصة'];
const TRK_INS_KINDS = ['تأمين', 'تأمين الشاحنة', 'وثيقة تأمين'];
const NOTE_PENDING = 'السائق لم يؤكد بعد مشاركة مستنداته';

const DOC_STATE = (exp, alertDays, today) => {
  const d = String(exp || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return 'missing';
  const days = Math.round((Date.parse(d + 'T00:00:00Z') - Date.parse(String(today || '').slice(0, 10) + 'T00:00:00Z')) / 86400000);
  if (!Number.isFinite(days)) return 'missing';
  return days < 0 ? 'expired' : days <= (Number(alertDays) || 30) ? 'expiring_soon' : 'ok';
};
const ROLL = (l) => l.includes('expired') ? 'expired' : l.includes('missing') ? 'missing' : l.includes('expiring_soon') ? 'expiring_soon' : 'ok';

function attOf(entity, code, kinds) {
  if (!code) return null;
  try { return D.db.prepare(`SELECT id,kind,name,mime,size,stored FROM attachments WHERE entity=? AND ref_code=? AND kind IN (${kinds.map(() => '?').join(',')}) ORDER BY id DESC LIMIT 1`).get(String(entity), String(code), ...kinds) || null; } catch (e) { return null; }
}
function consentOf(driverCode) {
  let d = null; try { d = D.db.prepare('SELECT code,user_id FROM drivers WHERE code=?').get(String(driverCode || '')); } catch (e) { d = null; }
  if (!d || !d.user_id) return { accepted: false, reason: 'no_user' };
  let doc = null; try { doc = require('./legal').publishedFor('driver').find(x => x.kind === 'driver_consent') || null; } catch (e) { doc = null; }
  if (!doc) return { accepted: false, reason: 'not_published' };
  const ok = !!D.db.prepare('SELECT 1 FROM legal_accept WHERE user_id=? AND doc_id=?').get(d.user_id, doc.id);
  return { accepted: ok, reason: ok ? 'accepted' : 'not_accepted', version: doc.version, doc_id: doc.id };
}

function forShipment(c, o) {
  const al = Number((c.S || {}).alert_days) || 30, today = c.today;
  const t = (c.maps && c.maps.trk.get(String(o.truck || ''))) || {};
  const d = (c.maps && c.maps.drv.get(String(o.driver || ''))) || {};
  const cs = consentOf(o.driver);
  const base = '/api/portal/shipment/' + encodeURIComponent(String(o.code)) + '/doc/';
  const out = { consent: cs.accepted ? 'accepted' : 'pending', consent_reason: cs.reason, note: cs.accepted ? '' : NOTE_PENDING };
  if (!cs.accepted) {   //   الحالة الطبيعية ليست خطأ: الشحنة عاملة والمستندات غير معروضة
    out.driver = { code: o.driver || '', national_id: null, license: null, docs_status: 'missing' };
    out.truck = { code: o.truck || '', license: null, insurance: null, docs_status: 'missing' };
    return out;
  }
  const drvLic = DOC_STATE(d.license_exp, al, today), trkLic = DOC_STATE(t.head_exp, al, today), trkIns = DOC_STATE(t.insurance_exp, al, today);
  const dLic = attOf('drivers', o.driver, DRV_LICENSE_KINDS), dNid = attOf('drivers', o.driver, DRV_NID_KINDS);
  const tLic = attOf('trucks', o.truck, TRK_LICENSE_KINDS), tIns = attOf('trucks', o.truck, TRK_INS_KINDS);
  out.driver = {
    code: o.driver || '',
    national_id: { has_file: !!dNid, file: null },
    license: { no: d.license_no || null, exp: d.license_exp || null, status: d.license_status || '', state: drvLic, has_file: !!dLic, file: null },
    docs_status: ROLL([drvLic, dNid ? 'ok' : 'missing'])
  };
  out.truck = {
    code: o.truck || '',
    license: { no: null, exp: t.head_exp || null, status: t.license_status || '', state: trkLic, has_file: !!tLic, file: null },
    insurance: { exp: t.insurance_exp || null, state: trkIns, has_file: !!tIns, file: null },
    docs_status: ROLL([trkLic, trkIns])
  };
  return out;
}

function serve({ u, opCode, key, req, res, bad, nf }) {
  //   2026-12-15 (قرار محمد): لا رابط مباشر لأي مستند — كل فتح من المسار المحكوم في docacl.js
  throw Object.assign(new Error('المستندات بتتفتح من مسار محكوم: اطلبها بسبب مكتوب والموافقة عليها.'), { status: 409 });
  const P = require('./portal');
  const view = P.oneShipment(u, String(opCode || '')); if (!view) throw Object.assign(new Error('الرحلة غير موجودة'), { status: 404 });
  const c = K.computeAll(); const o = (c.R.operations || []).find(r => String(r.code) === String(opCode)); if (!o) throw Object.assign(new Error('الرحلة غير موجودة'), { status: 404 });
  const docs = forShipment(c, o);
  if (docs.consent !== 'accepted') throw Object.assign(new Error(NOTE_PENDING), { status: 403, extra: { consent: 'pending' } });
  const map = { driver_national_id: ['drivers', o.driver, DRV_NID_KINDS], driver_license: ['drivers', o.driver, DRV_LICENSE_KINDS], truck_license: ['trucks', o.truck, TRK_LICENSE_KINDS], truck_insurance: ['trucks', o.truck, TRK_INS_KINDS] };
  const m = map[String(key || '')]; if (!m) throw bad('مستند غير معروف');
  const a = attOf(m[0], m[1], m[2]); if (!a || !a.stored) throw nf('المستند غير مرفوع');
  const path = require('path'), fs = require('fs'); const full = path.join(D.DATA_DIR, 'files', a.stored);
  if (!fs.existsSync(full)) throw nf('الملف غير موجود على السيرفر');
  D.audit(u.username, 'shipment_doc_view', 'operations', String(opCode), { doc: String(key), driver: o.driver || null, truck: o.truck || null, attachment: a.id, ip: String((req && req.headers && req.headers['x-forwarded-for']) || '').split(',')[0].trim() || null });
  const ext = path.extname(a.name || '').toLowerCase(); const TYPES = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif', '.pdf': 'application/pdf' };
  res.writeHead(200, { 'Content-Type': TYPES[ext] || 'application/octet-stream', 'Content-Length': fs.statSync(full).size, 'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(a.name || 'doc')}`, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' });
  fs.createReadStream(full).pipe(res); return true;
}

module.exports = { forShipment, serve, consentOf, attOf, DOC_STATE, ROLL, NOTE_PENDING };
