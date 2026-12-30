'use strict';
// test/health-alerts-banner.test.js — MONITOR-TG-TOKEN-MISSING (قرار محمد ٢٣ ديسمبر ٢٠٢٦)
//
// العيب الحقيقي: التنبيهات ميتة ومحدش عارف. `monitor/tg.js` بيرجع noenv لما التوكن ناقص،
// بس مفيش حاجة ظاهرة في /api/health بتقول إن التنبيهات مش مضبوطة — فاللي يفتح لوحة المراقبة
// يشوف «المراقبة شغالة» وهي عمياء.
//
// الإصلاح: بند `alerts` في فحص الصحة، status = warn لما البوت مش مضبوط، والحالة الكلية
// تبقى degraded وسببها ظاهر في reasons. الإعداد في env (مش في جدول settings — التوكن في
// القاعدة بيتسرّب في أي نسخة احتياطية).
const H = require('../health');

let ok = 0, bad = 0;
const t = (cond, label, extra) => { if (cond) { ok++; console.log('✓ ' + label); } else { bad++; console.log('✗ ' + label + (extra ? ' :: ' + extra : '')); } };

// ١) البند موجود ومتصدّر — ده اللي بيفشل على الكود القديم (alertsCheck مش موجود)
t(H._checks && typeof H._checks.alertsCheck === 'function', 'بند التنبيهات متصدّر من health (_checks.alertsCheck)',
  H._checks ? Object.keys(H._checks).join(',') : 'مفيش _checks');
if (!(H._checks && typeof H._checks.alertsCheck === 'function')) {
  console.log('FAILED — ' + ok + ' ناجح · ' + bad + ' فاشل');
  process.exit(1);
}

// ٢) من غير إعداد: warn + أسماء المتغيرين الناقصين
const miss = H._checks.alertsCheck({});
t(miss.status === 'warn', 'من غير إعداد → الحالة warn', JSON.stringify(miss));
t(Array.isArray(miss.missing) && miss.missing.indexOf('MONITOR_TELEGRAM_TOKEN') >= 0, 'بيقول اسم التوكن الناقص', JSON.stringify(miss.missing));
t(Array.isArray(miss.missing) && miss.missing.indexOf('MONITOR_CHAT_ID') >= 0, 'بيقول اسم الشات الناقص', JSON.stringify(miss.missing));
t(/مش مضبوطة/.test(String(miss.note || '')), 'الرسالة بتقول «مش مضبوطة» بلغة مفهومة', String(miss.note));

// ٣) توكن من بوت الموردين لوحده مش كفاية (مافيش رجوع للبوت القديم)
const supplierOnly = H._checks.alertsCheck({ TELEGRAM_BOT_TOKEN: 'SUPPLIER', ADMIN_CHAT_ID: 'X' });
t(supplierOnly.status === 'warn', 'توكن بوت الموردين لوحده مايعدّيش — البوت مستقل', JSON.stringify(supplierOnly));

// ٤) بالإعداد الكامل: ok
const good = H._checks.alertsCheck({ MONITOR_TELEGRAM_TOKEN: 'T', MONITOR_CHAT_ID: 'C' });
t(good.status === 'ok', 'بالتوكن والشات → الحالة ok', JSON.stringify(good));

// ٥) الفحص الكلي بيرجّع البند فعلًا — مش دالة معزولة
const ctx = { D: { db: { prepare() { throw new Error('قاعدة وهمية') } }, DATA_DIR: '/tmp' }, PUB: '/tmp', appDir: '/tmp' };
const all = H.collect(ctx);
t(all && all.checks && all.checks.alerts && typeof all.checks.alerts.status === 'string', 'الفحص الكلي فيه بند alerts', all && all.checks ? Object.keys(all.checks).join(',') : 'مفيش');

console.log((bad ? 'FAILED' : 'OK') + ' — ' + ok + ' ناجح · ' + bad + ' فاشل');
process.exit(bad ? 1 : 0);
