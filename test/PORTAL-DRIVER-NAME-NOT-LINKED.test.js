'use strict';
// ٢٩ ديسمبر ٢٠٢٦ — بند PORTAL-DRIVER-NAME-NOT-LINKED:
// اسم السواق كان مش بيوصل لبوابة العميل حتى لما السواق مسند، لأن شاشة الطلب كانت بتقرا
// عمود operations.driver_name (مش موجود في النقلة) بدل ما تربط بالصف في drivers عن طريق o.driver.
// المطلوب: الاسم يظهر للعميل من صف السواق، والرقم يفضل مخفي.
const fs = require('node:fs'), path = require('node:path');
const N = require('./_named')('PORTAL-DRIVER-NAME-NOT-LINKED');
const src = fs.readFileSync(path.join(__dirname, '..', 'portal.js'), 'utf8');

N.ok(/SELECT name, driver_code, display_handle FROM drivers WHERE code=\?/.test(src), '١) [بنيوي] البوابة بتقرا صف السواق بالكود (drivers WHERE code=o.driver)');
N.ok(/const _drvName = String\(\(_drvRow && _drvRow\.name\) \|\| o\.driver_name \|\| ''\)\.trim\(\)/.test(src), '٢) [بنيوي] الاسم من صف السواق (وبديل من عمود النقلة لو موجود)');
N.ok(/driver_name: _drvName/.test(src), '٣) [بنيوي] شاشة الطلب بتبعت driver_name للسواق المسند');
N.ok(/driver_code: \(_drvRow && \(_drvRow\.driver_code \|\| _drvRow\.display_handle\)\) \|\| o\.driver \|\| ''/.test(src), '٤) [بنيوي] كود السواق بيتبعت مع الاسم');
N.ok(!/driver_name: o\.driver_name \|\| ''/.test(src), '٥) [بنيوي] الشكل القديم (الاسم من عمود النقلة بس) اتشال');
// الرقم يفضل مخفي: مفيش phone في كائن النقلة اللي بيروح للعميل
const blk = (src.match(/const t = \{ code: o\.code[\s\S]{0,400}?\};/) || [''])[0];
N.ok(!/phone/i.test(blk), '٦) مفيش رقم سواق في كائن النقلة اللي بيروح للعميل');
N.ok(/maskName|display_handle/.test(src), '٧) [بنيوي] البوابة عندها تقنيع أسماء جاهز للاستخدام');
N.ok(/c\.maps\.drv\.get\(o\.driver\) \|\| \(\(\) => \{ try \{ return o\.driver \? D\.db\.prepare\('SELECT name, driver_code, display_handle FROM drivers WHERE code=\?'\)/.test(src), '٨) [بنيوي] /api/portal/shipment بيرجع لصف السواق بالكود لو الخريطة مش لاقياه');
N.done();
