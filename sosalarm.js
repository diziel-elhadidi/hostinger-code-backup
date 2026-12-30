'use strict';
// sosalarm.js — استغاثة السواق على غرفة التحكم (TG-04).
//
// العيب القديم: drvsos.js كان بيوزّع الاستغاثة على إشعارات التطبيقات بس (notify.notify)،
// وصفر تليجرام: grep -ci telegram drvsos.js = 0. يعني استغاثة السواق ما كانتش توصل
// لغرفة التحكم لو حد مش فاتح التطبيق.
//
// الموديول ده بيبني نص الرسالة وبيبعت على نفس بوت غرفة التحكم (monitor/alert → monitor/tg).
// صفوف الاختبار (is_test) ما بتبعتش — نفس قاعدة التوزيع في drvsos.
const STAGE_TITLES = {
  open: 'استغاثة سواق',
  stage1: 'استغاثة سواق بلا رد',
  stage2: 'حرجة: استغاثة سواق بلا رد',
  stale: 'موقع استغاثة واقف',
};

const STATUS_AR = { open: 'مفتوح', acked: 'تم الرد عليه', escalated: 'مصعّد', critical: 'حرج', closed: 'مقفول' };

function mapsUrl(r) {
  const lat = r && r.lat, lng = r && r.lng;
  if (lat == null || lng == null || lat === '' || lng === '') return '';
  return 'https://maps.google.com/?q=' + lat + ',' + lng;
}

function text(r, stage, extra) {
  const row = r || {};
  const lines = [
    'السواق: ' + (String(row.driver_name || '').trim() || String(row.driver || '') || 'سواق'),
    'النقلة: ' + (String(row.op || '').trim() || 'بدون نقلة'),
    'كود التنبيه: ' + String(row.code || ''),
    'الحالة: ' + (STATUS_AR[row.status] || row.status || 'مفتوح'),
  ];
  const u = mapsUrl(row);
  lines.push('الموقع: ' + (u || 'ما اتبعتش'));
  if (extra) lines.push(String(extra));
  return { title: STAGE_TITLES[stage] || STAGE_TITLES.open, body: lines.join('\n') };
}

// opts: { alerts, extra, dedupe_minutes }
function send(r, stage, opts) {
  const o = opts || {};
  // IS-TEST-TRUTHINESS: العلامة نص «0.0» و`!!'0.0'` = true ⇒ كان إنذار حقيقي بيتلغي كأنه اختبار
  if (!r || require('./db').isTestVal(r.is_test)) return { sent: false, reason: 'test' };
  const t = text(r, stage, o.extra);
  const alerts = o.alerts || require('./monitor/alert');
  const p = alerts.send({
    key: 'sos:' + String(r.code || '') + ':' + String(stage || 'open'),
    level: 'critical',
    title: t.title,
    body: t.body,
    dedupe_minutes: o.dedupe_minutes == null ? 0 : o.dedupe_minutes,
  });
  // المتصل مش بينتظر الإرسال (مسار الاستغاثة لازم ما يتعلّقش على الشبكة)
  if (p && typeof p.catch === 'function') p.catch(() => {});
  return { sent: true, queued: true, text: t };
}

module.exports = { send, text, mapsUrl, STAGE_TITLES, STATUS_AR };
