'use strict';
// H10 (ثابت، من غير DB): حقل unit بيقبل اتحاد القايمة الثابتة + ui_lists.unit، و«بالوزن (طن)» (طريقة حساب) مش جواه.
const fs = require('fs'), path = require('path'); const fail = [];
const meta = fs.readFileSync(path.join(__dirname, '..', 'meta.js'), 'utf8'), srv = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
const M = require('../meta');
if (!/F\('unit','وحدة الحساب','select',\{[^}]*ui_list:'unit'/.test(meta)) fail.push('حقل unit مالوش ui_list');
if (!/function optsOfValid\(f\)/.test(srv) || !/const o = optsOfValid\(f\);/.test(srv)) fail.push('التحقق مش بيستعمل optsOfValid');
if (/UI_UNITS\s*=\s*\[/.test(srv)) fail.push('قايمة وحدات مثبّتة في server.js');
for (const c of M.CALCS) if (M.DEFAULT_LISTS.price_units.includes(c)) fail.push('طريقة حساب جوه price_units: ' + c);
const u = M.DEFAULT_LISTS.price_units; for (const x of ['طن', 'كيلو', 'متر', 'م3', 'لتر', 'عربية', 'بالتة']) if (!u.includes(x)) fail.push('القيمة القديمة اتشالت: ' + x);
if (fail.length) { console.error('FAIL\n' + fail.join('\n')); process.exit(1); } console.log('OK h10 5 static checks');
