'use strict';
// test/uj-track-pub-sharp.test.js — UJ-TRACK-PUB (رقم التتبع العام) · قسم ١ العميل
//   رقم تتبع ثابت ومقروء لكل نقلة، بيتولد مرة واحدة، ومش بيتغير مع كل تحديث.
//   node test/uj-track-pub-sharp.test.js
const fs = require('node:fs'); const path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'pubtrack.js'), 'utf8');
const TRK = fs.readFileSync(path.join(__dirname, '..', 'track.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };
ok(/function ensureTrackNo/.test(SRC), 'UJ-TRACK-PUB: رقم التتبع بيتولد من دالة واحدة (ensureTrackNo)', 'مش موجود');
ok(/INSERT|UPDATE/.test(SRC), 'UJ-TRACK-PUB: الرقم بيتحفظ على النقلة (مش بيتحسب كل مرة)', 'مش موجود');
ok(/track_no/.test(TRK), 'UJ-TRACK-PUB: الصفحة العامة بتقرا رقم التتبع', 'مش موجود');
ok(/publicRoute/.test(TRK), 'UJ-TRACK-PUB: مسار عام للتتبع موجود', 'مش موجود');
const i = TRK.indexOf('async function publicRoute');
const pub = i >= 0 ? TRK.slice(i, i + 4000) : '';
ok(pub.length > 0, 'UJ-TRACK-PUB: دالة الصفحة العامة موجودة', String(pub.length));
const banned = ['client_price', 'supplier_price', 'margin'];
const leaks = banned.filter((k) => new RegExp("\\b" + k + "\\b").test(pub));
ok(leaks.length === 0, 'UJ-TRACK-PUB: الصفحة العامة مفيهاش أسعار', JSON.stringify(leaks));
ok(/driver_phone: ''/.test(pub), 'UJ-TRACK-PUB: مفيش رقم سواق في رد الصفحة العامة (قرار محمد ٧:١٢م)', 'لسه بيتبعت');
ok(!/driver_phone: seePhone/.test(pub), 'UJ-TRACK-PUB: الكود القديم اللي كان بيبعت الرقم اتشال', 'لسه موجود');
console.log('\nuj-track-pub: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
