'use strict';
// invoicesplit.js — MONEY-CATCH-1222 / invoices.js:470
// العيب: `const _rv = (() => { try { return require('./tripsplit').resolve(opCode); } catch (e) { return null; } })();`
//   فشل قراءة نسب التوزيع كان بيتحوّل لـ null بصمت، فالتوزيع بيتحسب بنسب الإعدادات بدل نسب النقلة الخاصة (op_split)،
//   والتدقيق بيسجّل «الفحص نجح» بنسب غلط. مفيش أي أثر للفشل.
// الإصلاح (قاعدة محمد: الحاجة اللي مش معروفة تفشل مقفولة): الفشل يوقف الحساب برسالة واضحة بدل ما يعدّي بصمت.
// ملاحظة: `_split` النهاردة للتدقيق بس (الفاتورة لسه بتستخدم subtotal — invoices.js:454)، فالفرق الحالي في سجل التدقيق،
// ومش في مبلغ الفاتورة. اللي بيتغيّر بالخطأ: سجل يقول «التوزيع صح» وهو غلط، والمرحلة ٢ هتستخدم الرقم ده.

function overrideOf(resolved) {
  if (!resolved || resolved.source !== 'trip') return null;
  const p = resolved.pct || {};
  return { admin_pct: p.admin_fee_pct, comm_pct: p.diesel_margin_pct, agent_pct: p.agent_commission_pct };
}

// بيرجّع الـoverride أو null — وبيرمي لو resolve نفسه فشل
function resolveOrThrow(opCode, deps) {
  const TS = (deps && deps.tripsplit) || require('./tripsplit');
  let rv;
  try { rv = TS.resolve(opCode); }
  catch (e) {
    const err = new Error('مش قادر أحدد نسب توزيع النقلة ' + (opCode || '') + ' — مش هنستخدم نسب الإعدادات بدل نسبها. السبب: ' + String((e && e.message) || e).slice(0, 120));
    err.status = 400; err.code = 'SPLIT_UNRESOLVED';
    throw err;
  }
  if (!rv) {
    const err = new Error('نسب توزيع النقلة ' + (opCode || '') + ' رجعت فاضية — مش هنستخدم نسب الإعدادات بدلها.');
    err.status = 400; err.code = 'SPLIT_EMPTY';
    throw err;
  }
  return overrideOf(rv);
}

module.exports = { resolveOrThrow, overrideOf };
