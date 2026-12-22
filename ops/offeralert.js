'use strict';
// ops/offeralert.js — تنبيه غرفة التحكم على طلب جديد (TG-05).
//
// العيب القديم: طلب جديد كان بيعمل مهمة + إشعار جرس جوه التطبيق بس (db.js:698)،
// ومفيش تنبيه تليجرام — فالطلب ممكن يقعد ساعات من غير ما حد في التشغيل يشوفه.
//
// النصف التاني من البند (عرض مورد جديد) مكانه quotes.js، وهو ملف مش من نطاقي
// (وكيل تاني شغال عليه) — مسجّل في التقرير كمان.
function isTestRow(row) { return !!(row && (row.is_test === 1 || row.is_test === true || row.is_test === '1')); }

function text(row, code) {
  const r = row || {};
  const trip = [r.from_place, r.to_place].filter(Boolean).join(' ← ');
  const L = ['الكود: ' + (code || r.code || '—')];
  if (r.client) L.push('العميل: ' + r.client);
  if (trip) L.push('المسار: ' + trip);
  if (r.cargo) L.push('البضاعة: ' + r.cargo);
  if (r.tons) L.push('الحمولة: ' + r.tons + ' طن');
  if (r.date) L.push('التاريخ: ' + r.date);
  L.push('الرابط: /staff/#/offers/' + encodeURIComponent(code || r.code || ''));
  return { title: 'طلب نقل جديد' + (r.client ? ' — ' + r.client : ''), body: L.join('\n') };
}

// opts: { D, code, row, send }
async function notifyNewOffer(opts) {
  const o = opts || {};
  const code = String(o.code || (o.row && o.row.code) || '');
  if (!code) return { sent: false, reason: 'no_code' };
  if (isTestRow(o.row)) return { sent: false, reason: 'test' };
  const D = o.D || require('../db');
  const t = text(o.row, code);
  const send = o.send || ((x) => require('../monitor/alert').send(x));
  const res = await send({ D, key: 'offer:new:' + code, level: 'info', title: t.title, body: t.body, dedupe_minutes: 0 });
  return { sent: !!(res && res.sent), via: res && res.via, code };
}

module.exports = { notifyNewOffer, text };
