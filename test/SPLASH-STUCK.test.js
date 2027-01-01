'use strict';
// SPLASH-STUCK: السبليش (#splash) لازم تتشال — أو تتحول لخطأ مرئي — مش تفضل شاشة ميتة.
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const t = (n, ok) => { ok ? (pass++, console.log('✓ ' + n)) : (fail++, console.log('✗ ' + n)); };
t('١) فيه hideSplash()', /function hideSplash\(\)/.test(src));
t('٢) mount() بتشيل السبليش', /function mount\(node, top\) \{[^}]*hideSplash\(\)/.test(src));
t('٣) شبكة أمان بتشيلها بعد مهلة لو لسه ظاهرة', /splash still visible after 6s/.test(src));
t('٤) وبتعرض خطأ مرئي لو الشاشة فاضية', /bootFail\(new Error\('الشاشة مافتحتش/.test(src));
t('٥) الشبكة بتتسجل في الكونسول (مش سكوت)', /console\.error\('\[boot\] splash still visible/.test(src));
console.log('\nSPLASH-STUCK: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
