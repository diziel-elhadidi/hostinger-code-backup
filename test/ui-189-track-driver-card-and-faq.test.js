'use strict';
// UI-189: كارت السائق في التتبع وأسئلة SEO متوافقة مع «تتبع بدون تسجيل دخول».
// ٢٩ ديسمبر ٢٠٢٦ — بند PUBLIC-TRACK-NO-LOCATION ألغى كارت السائق ولوحة العربية من الرد العام:
// «صفحة التتبع العامة بتعرض رقم الشحنة والموقع والحالة بس — ممنوع أي بيانات سواق أو عربية».
// التيست بقى يثبت الإلغاء ده (ومازال بيتحقق من نص الأسئلة).
const fs = require('fs'), path = require('path');
let ok = 0, bad = 0;
const t = (c, l) => { if (c) { ok++; console.log('  ✓ ' + l); } else { bad++; console.log('  ✗ ' + l); } };
const pb = fs.readFileSync(path.join(__dirname, '..', 'pubtrack.js'), 'utf8');
const seo = fs.readFileSync(path.join(__dirname, '..', 'seo.js'), 'utf8');
console.log('UI-189 — كارت السائق (ملغي بقرار PUBLIC-TRACK-NO-LOCATION) ونص الأسئلة');
// ٢٩ ديسمبر (PUBLIC-TRACK-NO-LOCATION): الكارت اتشال — الرد العام مافيهوش سواق ولا عربية
t(!/out\.driver\s*=/.test(pb), 'الرد مابقاش فيه كارت سائق (ملغي بقرار PUBLIC-TRACK-NO-LOCATION)');
t(!/truck_plate/.test(pb), 'لوحة العربية اتشالت من الرد العام');
t(/SETTLED_STATES/.test(pb), 'اللينك بيموت بعد التسوية (قايمة حالات التسوية)');
t(/out\.live/.test(pb) && /out\.path/.test(pb), 'live وpath موجودين (زي UI-187)');
t(!/بعد ما تسجّل دخولك بحسابك/.test(seo), 'نص الأسئلة مابقاش يقول لازم تسجيل دخول للتتبع');
t(/من غير تسجيل دخول/.test(seo), 'النص بيقول التتبع متاح من غير تسجيل دخول');
console.log('\n' + ok + ' ✓ / ' + bad + ' ✗');
process.exit(bad ? 1 : 0);
