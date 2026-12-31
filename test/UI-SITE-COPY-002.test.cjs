// UI-SITE-COPY-002: نص ar/quote مكتوب بلغة مهنية مش «لا طرود ٥ أو ١٠ كيلو»
const fs = require('fs'), path = require('path');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✓ ' + m); } else { fail++; console.log('  ✗ ' + m); } };
const f = path.join(__dirname, '..', 'public', 'ar', 'quote', 'index.html');
const s = fs.readFileSync(f, 'utf8');
ok(!s.includes('لا طرود'), 'الصياغة القديمة «لا طرود ٥ أو ١٠ كيلو» اتشالت');
ok(s.includes('الحد الأدنى للتشغيل'), 'الحد الأدنى للتشغيل مذكور بوضوح');
ok(s.includes('جامبو'), 'اسم الشاحنة (جامبو) لسه مذكور');
ok(s.includes('مخصّصة لشحنات الشاحنات'), 'الجملة مكتوبة بلغة مهنية');
ok(s.includes('لا تشمل الطرود الصغيرة'), 'الاستثناء مذكور بلغة واضحة');
console.log('\nالنتيجة: نجح ' + pass + ' · فشل ' + fail);
process.exit(fail ? 1 : 0);
