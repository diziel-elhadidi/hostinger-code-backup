'use strict';
// moneyfail.js — فشل قراءة بيانات مالية = توقف بصوت عالي، مش صفر ولا «مفيش بيانات»
// القاعدة (قرار محمد ٢٢ ديسمبر ٢٠٢٦): رقم مالي مبني على قراءة فاشلة = رقم غلط بيتصرف عليه.
// الصفر والـnull مابيبقوش قيمة افتراضية في مسار الفلوس — بيوقفوا الحساب ويقولوا السبب.
function moneyFail(where, err, extra) {
  const msg = 'تعذّر قراءة بيانات مالية (' + where + ') — الحساب اتوقف بدل ما يطلع رقم غلط. ' + String((err && err.message) || err || '');
  const e = new Error(msg);
  e.status = 500; e.code = 'MONEY_DATA_UNAVAILABLE'; e.where = String(where || ''); e.extra = extra || null;
  try { require('./procsafe').note('money_read_failed', err, Object.assign({ where: String(where || '') }, extra || {})); } catch (x) { }
  return e;
}
function throwMoney(where, err, extra) { throw moneyFail(where, err, extra); }
module.exports = { moneyFail, throwMoney };
