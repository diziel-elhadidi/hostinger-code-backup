'use strict';
// 2026-12-16 (قرار main): المستندات المالية تدخل نظام الصلاحيات — بطريقة آمنة.
//   القاعدة: لو فيه صف cap صريح `screen:<doc>:<action>` لنفس الموضوع (الدور أو المستخدم)، هو المرجع.
//   لو مفيش صف: بنرجع للقايمة المكتوبة في الكود بالحرف — فاللي شغال النهاردة يفضل شغال بنفس القرار.
//   يعني: المفتاح ده مش بيفتح ولا بيقفل صلاحية لوحده؛ بيسلّم القرار للشاشة بس لما حد يسجّل صف صريح.
const R = require('./roles');
const D = require('./db');

const DEFAULT = {
  invoices: {
    view: ['admin', 'executive', 'accountant', 'acc_mgr', 'operations', 'ops_mgr'],
    create: ['admin', 'executive', 'accountant', 'acc_mgr', 'operations', 'ops_mgr'],
    // 2026-12-17 (بند ١ في بوابة النزول): الكتابة على الفلوس ليها capability لوحدها، مش «العرض».
    // التشغيل بيفضل يشوف الفواتير ويصدرها من النقلات، لكن تسجيل دفعة أو تعديل إجمالي فاتورة للمالية بس.
    pay: ['admin', 'executive', 'accountant', 'acc_mgr'],
    adjust: ['admin', 'executive', 'accountant', 'acc_mgr'],
  },
  bol: {
    view: ['admin', 'executive', 'operations', 'ops_mgr'],
    issue: ['admin', 'executive', 'operations', 'ops_mgr'],
    manual: ['admin', 'executive', 'ops_mgr'],
    terms: ['admin', 'executive'],
  },
  settlements: {
    view: ['admin', 'executive', 'accountant', 'acc_mgr', 'fin_mgr'],
    create: ['admin', 'executive', 'accountant', 'acc_mgr', 'fin_mgr'],
  },
};

function capDecision(u, doc, action) {
  try {
    const subj = R.subjectOf(u); if (!subj) return null;
    const who = String((u && u.username) || '').toLowerCase();
    const cap = 'screen:' + doc + ':' + action;
    const rows = D.db.prepare('SELECT subject FROM caps WHERE cap=? AND subject IN (?,?)').all(cap, subj, who);
    return rows.length ? true : null;
  } catch (e) { return null; }
}

function allows(u, doc, action) {
  const def = DEFAULT[doc];
  if (!u || !def || !def[action]) return false;
  if (capDecision(u, doc, action) === true) return true;
  return def[action].includes(String(u.role || ''));
}

module.exports = { allows, capDecision, DEFAULT };
