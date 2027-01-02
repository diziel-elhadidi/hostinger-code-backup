'use strict';
// TRANSFERS-SCREEN-ORPHAN — شاشة «تحويلات العملاء» (public/transfers.js) كانت مالهاش راوت ومش محمّلة.
// الإصلاح: تحميل + راوت + بند قايمة. منطق التحويلات نفسه ماتلمسش.
const fs = require('node:fs'); const path = require('node:path');
let PASS = 0; const FAILS = [];
const ok = (c, l, x) => { if (c) { PASS++; console.log('✓ ' + l); } else { FAILS.push(l); console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const R = path.join(__dirname, '..');
const rd = (f) => { try { return fs.readFileSync(path.join(R, f), 'utf8'); } catch (e) { return ''; } };
const idx = rd('public/index.html'), app = rd('public/app.js'), tr = rd('public/transfers.js');

console.log('\n=== ١) السكربت متحمّل');
ok(/<script src="\/transfers\.js\?v=[^"]+"><\/script>/.test(idx), 'index.html بيحمّل /transfers.js');
ok((idx.match(/transfers\.js/g) || []).length === 1, 'محمّل مرة واحدة بس');

console.log('\n=== ٢) الراوت موجود');
ok(/k === 'transfers' && window\.DZ_TRANSFERS/.test(app), "app.js فيه راوت k === 'transfers'");
ok(/window\.DZ_TRANSFERS = async function \(main\)/.test(tr), 'transfers.js بيعرّف window.DZ_TRANSFERS');
ok(/await window\.DZ_TRANSFERS\(main\)/.test(app), 'الراوت بينادي الهوك على نفس الكونتينر');

console.log('\n=== ٣) البند في القايمة');
ok(/NAV\.push\(\['transfers'/.test(tr), 'بند «تحويلات العملاء» بيتضاف للقايمة');
ok(/NAV\.some\(\(x\) => x\[0\] === 'transfers'\)/.test(tr), 'مابيتكررش لو الملف اتحمّل مرتين');

console.log('\n=== ٤) منطق التحويلات ماتلمسش + الـAPI موجود');
ok(/api\('pay\/transfers\?status=/.test(tr), 'الشاشة لسه بتقرا pay/transfers');
ok(/api\('pay\/transfer-accounts'/.test(tr), 'ولسه بتقرا pay/transfer-accounts');
const pt = rd('paytransfer.js');
ok(/'transfer-accounts'/.test(pt) && /'transfer-flag'/.test(pt), 'الراوتات في paytransfer.js موجودة');
ok(/api\('pay\/transfers\//.test(tr), 'مسار القرار (pay/transfers/<id>) زي ما هو');

console.log('\n=== ٥) الضابط السالب: الراوت مابيشتغلش من غير الهوك');
ok(/window\.DZ_TRANSFERS\) \{/.test(app), 'الشرط بيتأكد إن الهوك موجود قبل النداء');

console.log('\n' + (FAILS.length ? '✗ فشل ' + FAILS.length + ' / نجح ' + PASS : '✓ كله نجح — ' + PASS + ' فحص'));
process.exit(FAILS.length ? 1 : 0);
