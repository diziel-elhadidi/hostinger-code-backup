'use strict';
// DEF-398 — القيم الاحتياطية لسياسة كلمة السر لازم تفضل قرار محمد: موظف ١٢ · مستخدم عادي ٦.
// العيب: لو pwpolicy رمى، الكود كان بيرجع ٨/١٦ — أضعف من القرار، وده خطر أمني مش شكلي.
const fs = require('node:fs'); const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } else { pass++; console.log('ok ' + l); } };
const R = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const PW = require('../pwpolicy');
const SERVER = R('server.js'); const APP = R('public/app.js');

// ١) المصدر الوحيد: DEFAULTS
ok(PW.DEFAULTS.partner === 6, 'الاحتياطي للمستخدم العادي = ٦', PW.DEFAULTS.partner);
ok(PW.DEFAULTS.staff === 12, 'الاحتياطي للموظف = ١٢', PW.DEFAULTS.staff);

// ٢) السيرفر: مفيش أرقام مكتوبة في مسار الاحتياطي — بيقرا من pwpolicy.DEFAULTS
const iSrv = SERVER.indexOf("password_policy: (() => { try { return require('./pwpolicy').cfg(); }");
ok(iSrv > -1, 'مسار password_policy في /api/meta موجود');
const srvFrag = iSrv > -1 ? SERVER.slice(iSrv, iSrv + 400) : '';
ok(!/partner:\s*8\b/.test(srvFrag) && !/staff:\s*16\b/.test(srvFrag), 'السيرفر مابقاش بيرجع ٨/١٦', srvFrag.slice(0, 160));
ok(/pwpolicy'\)\.DEFAULTS/.test(srvFrag), 'السيرفر بياخد الاحتياطي من pwpolicy.DEFAULTS');

// ٣) الشاشة: الاحتياطي ٦/١٢ مش ٨/١٦
ok(/password_policy \|\| \{\}\)\.partner\) \?\? 6\)/.test(APP), 'الشاشة: احتياطي المستخدم العادي ٦');
ok(/password_policy \|\| \{\}\)\.staff\) \?\? 12\)/.test(APP), 'الشاشة: احتياطي الموظف ١٢');
ok(!/password_policy \|\| \{\}\)\.partner\) \?\? 8\)/.test(APP) && !/password_policy \|\| \{\}\)\.staff\) \?\? 16\)/.test(APP), 'الشاشة مابقاش فيها ٨/١٦');

// ٤) سلوكي: cfg() بيرجع الاحتياطي الصح لو الإعداد غايب أو تالف
const D = require('../db');
try { D.setSetting('password_policy', null); } catch (e) { }
const c0 = PW.cfg();
ok(c0.partner === 6 && c0.staff === 12, 'cfg() من غير إعداد = ٦/١٢', c0);
try { D.setSetting('password_policy', { partner: 'خربان', staff: -5 }); } catch (e) { }
const c1 = PW.cfg();
ok(c1.partner === 6 && c1.staff === 12, 'cfg() بقيم تالفة = ٦/١٢', c1);
ok(PW.minFor('driver') === 6 && PW.minFor('admin') === 12, 'minFor: حساب شريك ٦ وموظف ١٢', { d: PW.minFor('driver'), a: PW.minFor('admin') });

console.log('\n' + pass + ' pass · ' + fail + ' fail');
process.exit(fail ? 1 : 0);
