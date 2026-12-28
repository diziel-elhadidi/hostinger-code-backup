'use strict';
// test/g4-UI-302.test.js — UI-302: طول كلمة المرور عند التسجيل لازم يكون نفس الرقم في التطبيق والويب.
//   سياسة محمد (٢٦ ديسمبر): الشريك/العميل ٨ · الستاف ١٦ — من الإعدادات مش من الكود.
const { ROOT, src, ok, done } = require('./_g4');
const path = require('node:path');
const { tempDb } = require('./_g4');
tempDb('ui302');
const PW = require(path.join(ROOT, 'pwpolicy'));
ok(PW.minFor('client') === 8, 'UI-302 · العميل ٨ حروف (نفس اللي التطبيق بيقبله)', PW.minFor('client'));
ok(PW.minFor('admin') === 16, 'UI-302 · الستاف ١٦ حرف');
const OB = src('onboard.js');
ok(/pwpolicy'\)\.assert\(b\.password, kind, bad\)/.test(OB), 'UI-302 · تسجيل الويب بياخد الرقم من السياسة حسب نوع الحساب (مش ١٦ ثابتة)');
const bad = (m) => { const e = new Error(m); e.status = 400; return e; };
let threw = false; try { PW.assert('12345678', 'client', bad); } catch (e) { threw = true; }
ok(threw === false, 'UI-302 · ٨ حروف بتعدي للعميل على الويب');
threw = false; try { PW.assert('1234567', 'client', bad); } catch (e) { threw = true; }
ok(threw === true, 'UI-302 · ٧ حروف مرفوضة للعميل');
threw = false; try { PW.assert('12345678', 'admin', bad); } catch (e) { threw = true; }
ok(threw === true, 'UI-302 · ٨ حروف مرفوضة للستاف (١٦)');
done('UI-302');
