'use strict';
// DEF-269 / TRIP-CREATE-REQUIRES-OPERATOR
// النقلة ماتتعملش من غير مورد مربوط: من غير مورد مفيش سعر عربية ⇒ مفيش نصيب مالك ومفيش تسعير.
// لو المورد لسه مش معروف النقلة تفضل «محتاجة عربية» في الطابور، مش تتسجل بمورد فاضي.
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
let ok = 0, bad = 0;
function t(name, cond, extra) { if (cond) { ok++; console.log('✓ ' + name); } else { bad++; console.log('✗ ' + name + (extra ? ' — ' + extra : '')); } }

const tripop = require(path.join(root, 'tripop.js'));
const trucks = [{ code: 'TR-1', supplier: 'مورد النيل' }, { code: 'TR-2', supplier: '' }, { code: 'TR-3' }];

t('CODE = TRIP-CREATE-REQUIRES-OPERATOR', tripop.CODE === 'TRIP-CREATE-REQUIRES-OPERATOR');
t('عربية بمورد → المورد بيترجع', tripop.operatorOf(trucks, 'TR-1') === 'مورد النيل');
t('عربية بمورد → check ناجح', tripop.check(trucks, 'TR-1').ok === true);
t('عربية من غير مورد → check فاشل', tripop.check(trucks, 'TR-2').ok === false);
t('عربية من غير مورد → supplier فاضي', tripop.check(trucks, 'TR-2').supplier === '');
t('عربية مش موجودة → check فاشل', tripop.check(trucks, 'TR-9').ok === false);
t('من غير عربية → check فاشل', tripop.check(trucks, '').ok === false);
t('سبب الفشل بيسمّي العربية', /TR-2/.test(tripop.check(trucks, 'TR-2').reason));
t('الرسالة فيها كود البند', tripop.MSG.indexOf('TRIP-CREATE-REQUIRES-OPERATOR') === 0);

const src = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
t('server.js بيرفض إنشاء النقلة من غير مورد', /if \(e === 'operations' && !existing\)[\s\S]{0,300}tripop/.test(src));
t('الحماية على الإنشاء بس (existing مفيش)', !/tripop\.check\(comp\.R\.trucks, full\.truck\)[\s\S]{0,80}existing/.test(src.split('TRIP-CREATE-REQUIRES-OPERATOR')[1] || ''));
t('server.js بيستخدم كود البند في الرد', src.indexOf("require('./tripop').MSG") > 0);

console.log('النتيجة: ' + ok + ' ✓ / ' + bad + ' ✗');
process.exit(bad ? 1 : 0);
