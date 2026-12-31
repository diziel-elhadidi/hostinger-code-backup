'use strict';
// moneyfail.js — فشل قراءة بيانات مالية = توقف بصوت عالي، مش صفر ولا «مفيش بيانات»
// القاعدة (قرار محمد ٢٢ ديسمبر ٢٠٢٦): رقم مالي مبني على قراءة فاشلة = رقم غلط بيتصرف عليه.
// الصفر والـnull مابيبقوش قيمة افتراضية في مسار الفلوس — بيوقفوا الحساب ويقولوا السبب.
function moneyFail(where, err, extra) {
  // ٣١ ديسمبر ٢٠٢٦ (fix-vacuous-passes): الرسالة اللي بتوصل للمستخدم متحكم فيها ومفيهاش نص الخطأ الخام
  //   (كانت بتحقن رسالة SQLite زي ما هي). التفصيل الخام بيتسجل في procsafe بالسطر تحته.
  const _raw = String((err && err.message) || err || '').slice(0, 300);
  const msg = 'تعذّر قراءة بيانات مالية (' + where + ') — الحساب اتوقف بدل ما يطلع رقم غلط. راجع سجل الأخطاء بالمعرّف ' + where;
  const e = new Error(msg);
  e.status = 500; e.code = 'MONEY_DATA_UNAVAILABLE'; e.where = String(where || ''); e.extra = extra || null;
  try { require('./procsafe').note('money_read_failed', err, Object.assign({ where: String(where || ''), raw: _raw }, extra || {})); } catch (x) { }
  return e;
}
function throwMoney(where, err, extra) { throw moneyFail(where, err, extra); }
module.exports = { moneyFail, throwMoney };
