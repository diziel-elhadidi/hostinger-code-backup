'use strict';
// DEF-269 / TRIP-CREATE-REQUIRES-OPERATOR
// النقلة ماتتعملش من غير مورد مربوط: من غير مورد مفيش سعر عربية ⇒ مفيش نصيب مالك ومفيش تسعير.
// الحالة الرسمية الوحيدة اللي بتعدي من غير عربية ومورد: «محتاجة عربية» — طابور التشغيل.
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
let ok = 0, bad = 0;
function t(name, cond, extra) { if (cond) { ok++; console.log('✓ ' + name); } else { bad++; console.log('✗ ' + name + (extra ? ' — ' + extra : '')); } }

const tripop = require(path.join(root, 'tripop.js'));
const trucks = [{ code: 'TR-1', supplier: 'مورد النيل' }, { code: 'TR-2', supplier: '' }, { code: 'TR-3' }];
const srv = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
const meta = fs.readFileSync(path.join(root, 'meta.js'), 'utf8');
const i18n = fs.readFileSync(path.join(root, 'i18n/lists-en.js'), 'utf8');

// ---- الفحص نفسه
t('CODE = TRIP-CREATE-REQUIRES-OPERATOR', tripop.CODE === 'TRIP-CREATE-REQUIRES-OPERATOR');
t('عربية بمورد → المورد بيترجع', tripop.operatorOf(trucks, 'TR-1') === 'مورد النيل');
t('عربية بمورد → check ناجح', tripop.check(trucks, 'TR-1').ok === true);
t('عربية من غير مورد → check فاشل', tripop.check(trucks, 'TR-2').ok === false);
t('عربية مش موجودة → check فاشل', tripop.check(trucks, 'TR-9').ok === false);
t('من غير عربية → check فاشل', tripop.check(trucks, '').ok === false);
t('الرسالة فيها كود البند', tripop.MSG.indexOf('TRIP-CREATE-REQUIRES-OPERATOR') === 0);

// ---- الحماية على حفظ النقلة
t('server.js بيرفض النقلة الشغالة من غير عربية', /if \(_st !== 'محتاجة عربية'\)/.test(srv));
t('server.js بيرفض النقلة الشغالة من غير سائق', /السائق مطلوب على النقلة/.test(srv));
t('server.js بيرفض عربية من غير مورد', /_OP\.check\(comp\.R\.trucks, _tr\)/.test(srv));
t('الحماية بتقرا الحالة من الصف المحفوظ لو مش مبعوتة', /existing && existing\.status/.test(srv));

// ---- «محتاجة عربية» حالة رسمية
t('«محتاجة عربية» في op_status', /op_status: \['محتاجة عربية'/.test(meta));
t('«محتاجة عربية» أول قيمة في القايمة', /op_status: \['محتاجة عربية','جاري التنفيذ'/.test(meta));
t('العربية والسائق مش إجباريين بشكل مطلق (reqNew اتشال)', !/F\('truck','الشاحنة','ref',\{ref:'trucks',reqNew:true/.test(meta) && !/F\('driver','السائق','ref',\{ref:'drivers',reqNew:true/.test(meta));
t('ترجمة إنجليزية للحالة', /'محتاجة عربية': \['NEEDS_TRUCK'/.test(i18n));

// ---- الطابور والعدّاد
t('عدّاد needs_truck في pills', /put\('needs_truck'/.test(srv));
t('عدّاد needs_truck بيعدّ الحالة الرسمية', /needs_truck', cnt\('operations', o => String\(o\.status \|\| ''\) === 'محتاجة عربية'\)/.test(srv));
t('طابور /api/needs-truck موجود', /p\[0\] === 'needs-truck'/.test(srv));
t('الطابور بيرجّع نفس الحالة', /status: 'محتاجة عربية', rows: list/.test(srv));
t('الطابور من غير أعمدة فلوس', /SELECT code, offer, from_place, to_place, start_date, tons, status FROM operations WHERE status = \?/.test(srv));
t('الطابور محمي بصلاحية قراءة العمليات', /!\_E\.read\.includes\(u\.role\)/.test(srv));

// ---- «محتاجة عربية» مش شغل فعلي: مفيش إيراد، مش نشطة، مش للعميل
const comp = fs.readFileSync(path.join(root, 'compute.js'), 'utf8');
const croom = fs.readFileSync(path.join(root, 'clientroom.js'), 'utf8');
t('الإيراد على التسليم/المقفلة بس', /const FIN_OP = new Set\(\['تم التسليم', 'مقفلة مالياً'\]\)/.test(comp));
t('«محتاجة عربية» مش في ACTIVE', /const ACTIVE = new Set\(\['جاري التنفيذ', 'تم التحميل', 'في الطريق'\]\)/.test(comp) && /const ACTIVE = \['جاري التنفيذ', 'تم التحميل', 'في الطريق'\]/.test(croom));
t('مش بتظهر في شاشة العميل', /x\.ops\.filter\(\(o\) => String\(o\.status \|\| ''\)\.trim\(\) !== 'محتاجة عربية'\)/.test(croom));
t('ترجمة «قيد التفاوض» موجودة', /'قيد التفاوض': \['UNDER_NEGOTIATION'/.test(i18n));

console.log('النتيجة: ' + ok + ' ✓ / ' + bad + ' ✗');
process.exit(bad ? 1 : 0);
