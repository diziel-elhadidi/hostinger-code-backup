'use strict';
// creditdefault.js (2026-12-10) — قرار محمد عبر Main: الحد الافتراضي لأي عميل جديد = ٢٠٠٬٠٠٠ ج.م.
//
// القاعدة:
//   • بيتطبق وقت **إنشاء** طرف جديد نوعه «عميل…» (عميل مباشر / عميل باطن).
//   • لو `credit_limit` فاضي أو صفر وقت الإنشاء، بيتحط ٢٠٠٬٠٠٠.
//   • حد مكتوب بإيد (أي رقم موجب) بيتحترم زي ما هو، ومش بيتعدّل.
//   • **حدود العملاء الموجودين مش بتتلمس** — مفيش أي UPDATE على صفوف قديمة.
//
// ليه trigger مش سطر في كود الإنشاء: العملاء بيتعملوا من أكتر من مسار
// (تحويل عميل محتمل في server.js، تفعيل تسجيل في onboard.js، وأي مسار جديد بعد كده).
// الـtrigger بيغطي كل المسارات ومنساش واحد منها.
//
// ملاحظة معنى قديم مهم: `credit_limit = 0` في الداتا القديمة معناها «بلا حد» (مش صفر)،
// والكود بيحسب التجاوز بـ `lim > 0 && total > lim`. عشان كده الافتراضي بيتحط للجديد بس،
// والقديم بيفضل بمعناه.
const DEFAULT_CLIENT_CREDIT = 200000;

function ensure(dbLike) {
  let D = dbLike;
  if (!D) D = require('./db');
  try {
    D.db.prepare(
      "CREATE TRIGGER IF NOT EXISTS parties_credit_default AFTER INSERT ON parties " +
      "WHEN NEW.type LIKE 'عميل%' AND (NEW.credit_limit IS NULL OR NEW.credit_limit = 0) " +
      'BEGIN UPDATE parties SET credit_limit = ' + DEFAULT_CLIENT_CREDIT + ' WHERE code = NEW.code; END'
    ).run();
    return true;
  } catch (e) {
    console.error('creditdefault: ensure failed —', e.message);
    return false;
  }
}

module.exports = { DEFAULT_CLIENT_CREDIT, ensure };
