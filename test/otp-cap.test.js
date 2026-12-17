'use strict';
// قرار٧: ٥ أكواد في الساعة للحساب، والعداد يتصفّر بعد الساعة · ومراجعة: إعادة الإرسال متاحة فورًا بعد انتهاء الكود
require('./_harness').prepare('otpcap');
const D = require('../db'), OTP = require('../otp');
let fails = 0; const ok = (c, m, got) => { console.log((c ? '✓ ' : '✗ ') + m + (c ? '' : ' — ' + JSON.stringify(got))); if (!c) fails++; };
const real = Date.now; let skew = 0; Date.now = () => real() + skew;
const u = { id: 4242, salt: 's' }, other = { id: 4243, salt: 's' };
const codes = [];
for (let i = 0; i < 5; i++) { const r = OTP.issue(u, 'dev'); codes.push(!!(r && r.code)); skew += 31000; }
ok(codes.every(Boolean), 'أول ٥ أكواد بتتبعت', codes);
const sixth = OTP.issue(u, 'dev');
ok(!!sixth && sixth.limited === true && !sixth.code, 'السادس خلال الساعة مرفوض', sixth);
ok(!!(OTP.issue(other, 'dev') || {}).code, 'العداد للحساب مش للكل', null);
skew += 3600000;
ok(!!(OTP.issue(u, 'dev') || {}).code, 'بعد الساعة العداد بيتصفّر', null);
skew += OTP.TTL + 1000;
ok(!!(OTP.issue(u, 'dev') || {}).code, 'كود انتهى: إعادة الإرسال متاحة فورًا (تحت الحد)', null);
console.log(fails ? 'FAILED ' + fails : 'OK'); process.exit(fails ? 1 : 0);
