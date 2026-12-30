'use strict';
// test/ui-261.test.js — بند UI-261: فشل bol/list ما يعدّيش في صمت.
//
// العيب القديم: waybillDoc كانت بتعمل `catch (e) { rows = []; }` — لو طلب البوالص فشل، الصفحة
// بتتعامل كأن مفيش بوالص خالص، فالأدمن بيفتكر كل الرحلات من غير بوليصة وهو مش عارف إن النداء فشل.
// الإصلاح: الفشل الحقيقي بيظهر كرسالة (وبيسكت على إلغاء المستخدم dzSilent).
const fs = require('node:fs');
const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };

const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

// ١) الـcatch الصامت اتشال
ok(!/catch \(e\) \{ rows = \[\]; \}/.test(APP), 'UI-261: مفيش catch صامت بيرجّع [] على bol/list');

// ٢) نفس النداء بقى بيبلّغ
const call = /try \{ rows = await api\('bol\/list'\); \} catch \(e\) \{([^}]*)\}/.exec(APP);
ok(!!call, 'UI-261: نداء bol/list في waybillDoc موجود');
const body = call ? call[1] : '';
ok(/toast\(/.test(body), 'UI-261: الفشل بيظهر للمستخدم', body.slice(0, 80));
ok(/dzSilent\(e\)/.test(body), 'UI-261: إلغاء المستخدم بيسكت (مش خطأ)');

// ٣) الرسالة بتقول إننا مش عارفين حالة البوليصة (مش «مفيش بوالص»)
ok(/مش هنعرف لو النقلة ليها بوليصة/.test(body), 'UI-261: الرسالة بتفرّق بين «فشل النداء» و«مفيش بوليصة»');

// ٤) المسار لسه بيرجع [] للتعامل الآمن بعد الإبلاغ
ok(/rows = \[\]/.test(body), 'UI-261: القايمة لسه بتترجع فاضية بعد الإبلاغ (مفيش كراش)');

console.log((fail ? 'FAIL' : 'OK') + ' ui-261 — ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
