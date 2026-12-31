'use strict';
// ============================================================================
// fleetcount.js — 3293 TRUCK-COUNT-3-SOURCES: مصدر واحد لعدد عربيات الأسطول.
//
// العيب: نفس السؤال («كام عربية عندنا؟») كان بيتحسب في ٤ أماكن بقواعد مختلفة،
// فالشاشات كانت بتطلع أرقام مختلفة (٦٠ · ٤٧ · ٧ من ٧٧) ومحمد بيشوف رقمين لنفس الحاجة.
//
// القاعدة (من هنا وبس): العدد = صفوف جدول الشاحنات (من غير صفوف التجربة).
//   • unknown_on_trips = أكواد عربيات على نقلات سارية ومش في جدول الشاحنات — دي مش أسطول، دي نقص بيانات.
//   • total = أسطول + unknown_on_trips. أي شاشة بتعرض «من كام» تقرا من هنا.
//
// كل مستهلك بياخد الأرقام من الدالة دي، ومفيش مكان تاني بيعدّ الشاحنات لوحده.
// ============================================================================
const CANCELLED = 'ملغاة';

function counts(db) {
  const D = require('./db');
  const noTest = (t, a) => { try { return D.noTest(t, a); } catch (e) { return ''; } };
  const one = (sql) => { try { return Number(db.prepare(sql).get().n) || 0; } catch (e) { return 0; } };

  const total = one('SELECT count(*) n FROM trucks t WHERE 1=1' + noTest('trucks', 't'));
  const byStatus = {};
  try {
    for (const r of db.prepare('SELECT COALESCE(t.status,\'\') s, count(*) n FROM trucks t WHERE 1=1' + noTest('trucks', 't') + ' GROUP BY 1').all()) byStatus[r.s || 'غير محدد'] = Number(r.n) || 0;
  } catch (e) { }

  // عربيات على نقلات سارية ومش مسجلة في جدول الشاحنات
  let unknown = 0;
  try {
    unknown = Number(db.prepare(
      "SELECT count(DISTINCT o.truck) n FROM operations o WHERE COALESCE(o.truck,'')<>'' AND o.status<>'" + CANCELLED + "'" +
      " AND o.truck NOT IN (SELECT code FROM trucks t WHERE 1=1" + noTest('trucks', 't') + ')' + noTest('operations', 'o')
    ).get().n) || 0;
  } catch (e) { unknown = 0; }

  return { total, by_status: byStatus, unknown_on_trips: unknown, fleet_and_unknown: total + unknown };
}

module.exports = { counts };
