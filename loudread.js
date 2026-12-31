'use strict';
// ============================================================================
// loudread.js — القراءة اللي فشلها مايتبلعش
//
// المشكلة (بند ١٩ ديسمبر، لسه مفتوح): `catch (e) { return []; }` بيحوّل فشل استعلام
//   لقايمة فاضية. المستخدم بيشوف شاشة فاضية ويحسب إن مفيش بيانات، ومحدش بيعرف إن
//   حاجة وقعت — نفس نمط الحراس اللي كانوا بيقولوا «سليم» وهم عميان.
//   التيست الموجود `swallow-write` بيغطي الكتابة؛ ده بيغطي **القراءة**.
//
// القاعدة: الفشل بيطلع بصوت عالي مرتين —
//   ١. سطر في `api-errors.log` بـkind = `swallowed_read` + مكان القراءة بالحرف.
//   ٢. عنصر في مصفوفة أخطاء بترجع للشاشة، فالشاشة تقدر تقول «تعذر تحميل كذا» بدل [].
//   والقيمة الاحتياطية بترجع زي الأول، فالسلوك مابيتغيرش لو الشاشة مش بتقرأ الأخطاء بعد.
//
// الاستخدام:
//   const RD = require('./loudread');
//   const _errs = [];
//   const rows = RD.tryRead('appapi.agent.trucks.links', () => D.db.prepare(SQL).all(pc), [], _errs);
//   return send(res, 200, { links: rows, errors: _errs });
// ============================================================================

function _note(where, e) {
  const msg = String((e && e.message) || e);
  try { require('./procsafe').note('swallowed_read', e, { where: String(where || '?') }); }
  catch (e2) { try { console.error('[swallowed_read] ' + where + ': ' + msg); } catch (e3) { } }
  return msg;
}

function _push(errs, where, msg) {
  if (!Array.isArray(errs)) return;
  errs.push({ where: String(where || '?'), message: String(msg).slice(0, 200) });
}

// قراءة متزامنة: بترجع القيمة، ولو وقعت بترجع الاحتياطي + تسجل + تضيف في errs
function tryRead(where, fn, fallback, errs) {
  try { return fn(); }
  catch (e) { _push(errs, where, _note(where, e)); return fallback; }
}

// نفس الحكاية لقراءة async
async function tryReadAsync(where, fn, fallback, errs) {
  try { return await fn(); }
  catch (e) { _push(errs, where, _note(where, e)); return fallback; }
}

// كتابة: الرسالة مختلفة (swallowed_write) عشان اللوج يفرّق بين قراءة ضاعت وكتابة ضاعت
function tryWrite(where, fn, fallback, errs) {
  try { return fn(); }
  catch (e) {
    const msg = String((e && e.message) || e);
    try { require('./procsafe').note('swallowed_write', e, { where: String(where || '?') }); }
    catch (e2) { try { console.error('[swallowed_write] ' + where + ': ' + msg); } catch (e3) { } }
    _push(errs, where, msg);
    return fallback;
  }
}

// قراءة حرجة: فشلها معناه إن الشاشة مالهاش معنى — بترمي 500 مفهوم بدل قايمة فاضية
function mustRead(where, fn) {
  try { return fn(); }
  catch (e) {
    const msg = _note(where, e);
    const err = new Error('تعذر تحميل البيانات (' + where + '): ' + msg);
    err.status = 500; err.code = 'READ_FAILED'; err.where = where;
    throw err;
  }
}

module.exports = { tryRead, tryReadAsync, tryWrite, mustRead };
