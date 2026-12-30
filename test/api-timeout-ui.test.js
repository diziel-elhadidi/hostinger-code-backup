'use strict';
// test/api-timeout-ui.test.js — API-NO-TIMEOUT
//
// العيب: `api()` في public/app.js كان بينده fetch بـ`signal: o.signal` من غير أي قيمة افتراضية،
// ومفيش AbortController على مسار الـAPI. يعني أي طلب السيرفر ما يردّش عليه ⇒ الشاشة تستنى
// للأبد بلا رسالة وبلا إلغاء — «مفيش رسالة» مش «رسالة غلط».
//
// الإصلاح: مهلة افتراضية ١٥ ثانية · مسارات طويلة معروفة بالاسم ٦٠ ثانية · o.timeout بيعدّي
// أي سقف · الـGET بيتكرر مرة واحدة لوحده عند المهلة (القراءة آمنة) · الكتابة مابتتكررش أبدًا ·
// إلغاء المستخدم (o.signal) لسه شغال زي ما هو.
const fs = require('node:fs');
const path = require('node:path');

let ok = 0, bad = 0;
const t = (cond, label, extra) => { if (cond) { ok++; console.log('✓ ' + label); } else { bad++; console.log('✗ ' + label + (extra ? ' :: ' + extra : '')); } };

const APP = path.join(__dirname, '..', 'public', 'app.js');
const src = fs.readFileSync(APP, 'utf8');

// ١) الثوابت
t(/const API_TIMEOUT_MS = 15000;/.test(src), 'مهلة افتراضية ١٥ ثانية');
t(/const API_LONG_TIMEOUT_MS = 60000;/.test(src), 'سقف ٦٠ ثانية للنداءات الطويلة');

// ٢) قاعدة المسارات الطويلة — بتتقيّم هنا فعلًا مش بنصّها
const m = src.match(/const API_LONG_PATH = (\/.*\/i);/);
t(!!m, 'قاعدة المسارات الطويلة موجودة');
if (m) {
  const re = eval(m[1]);   // نفس الريجيكس الحرفي من الملف
  const long = ['reports/monthly', 'export/csv', 'print/bol', 'quote/pdf', 'bulk/import', 'billing/statement', 'sheet/sync'];
  const short = ['meta', 'operations', 'users', 'notifications', 'me'];
  t(long.every((p) => re.test(p)), 'التقارير/التصدير/الطباعة/PDF/الجملة بتاخد السقف الطويل', long.filter((p) => !re.test(p)).join(','));
  t(short.every((p) => !re.test(p)), 'النداءات العادية مابتاخدش السقف الطويل', short.filter((p) => re.test(p)).join(','));
}

// ٣) الدالة وربطها
t(/function apiTimeoutFor\(path, o\)/.test(src), 'دالة apiTimeoutFor موجودة');
t(/Number\(o && o\.timeout\)/.test(src), 'o.timeout بيعدّي أي سقف صريحًا');
t(/const _to = apiTimeoutFor\(path, o\); const _ac = new AbortController\(\);/.test(src), 'apiRawCore بيعمل AbortController بالمهلة');
t(/signal: o\.signal \|\| _ac\.signal/.test(src), 'الإشارة بتروح للـfetch — وإلغاء المستخدم (o.signal) لسه بياخد الأولوية');

// ٤) إعادة المحاولة: GET بس
t(/AbortError' && !_isWrite\)/.test(src), 'إعادة المحاولة للـGET بس — مش للكتابة');
t(/السيرفر بطيء — جرّب تاني\./.test(src), 'رسالة مفهومة بدل الصمت');
t(/تم إلغاء الرفع\./.test(src), 'إلغاء المستخدم لسه رسالته مختلفة (مش «السيرفر بطيء»)');

// ٥) مسار الرفع ما اتلغاش
t(/const ac = new AbortController\(\); cancel\.hidden = false;/.test(src), 'زر إلغاء الرفع (app.js:7127) لسه زي ما هو');

console.log((bad ? 'FAILED' : 'OK') + ' — ' + ok + ' ناجح · ' + bad + ' فاشل');
process.exit(bad ? 1 : 0);
