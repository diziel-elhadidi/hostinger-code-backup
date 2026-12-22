'use strict';
// gatefail.js — «فشل الاستعلام مش إجابة» (قرار main ٢٢ ديسمبر ٢٠٢٦)
// `[]` مش معناها مفيش مستحقات — معناها مش عارف. و«مش عارف» في بوابة فلوس = مقفول.
// قبل كده: catch → rows = [] → المتحصّل صفر → البوابة تعدي. ده فتح على العميان.
function gateFail(where, err, extra) {
  const msg = 'تعذّر قراءة بيانات بوابة مالية (' + where + ') — البوابة مقفولة لحد ما القراءة ترجع. ' + String((err && err.message) || err || '');
  const e = new Error(msg);
  e.status = 500; e.code = 'GATE_DATA_UNAVAILABLE'; e.where = String(where || ''); e.extra = extra || null;
  try { require('./procsafe').note('gate_query_failed', err, Object.assign({ where: String(where || '') }, extra || {})); } catch (x) { }
  return e;
}
function throwGate(where, err, extra) { throw gateFail(where, err, extra); }
module.exports = { gateFail, throwGate };
