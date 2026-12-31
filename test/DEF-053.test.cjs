'use strict';
// DEF-053 (UI-264): رسائل الخطأ في الواجهة محمية — مفيش «undefined» على الشاشة
// لما الاستثناء يبقى نص أو null أو رفض شبكة من غير message.
const fs = require('fs'), path = require('path');
let n = 0, bad = 0;
const ok = (c, m, x) => { n++; if (!c) { bad++; console.log('✗ ' + m + (x !== undefined ? ' :: ' + String(x).slice(0, 200) : '')); } else console.log('✓ ' + m); };
const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

ok(/function emsg\(e\)/.test(src), '١) دالة emsg موجودة');
const bare = (src.match(/tr\(e\.message\)/g) || []).length;
ok(bare === 0, '٢) مفيش أي tr(e.message) غير محمي', bare);
const guarded = (src.match(/tr\(emsg\(e\)\)/g) || []).length;
ok(guarded > 50, '٣) مسارات الخطأ كلها بقت على emsg', guarded);
// أي إسناد لرسالة استثناء (.message) في الواجهة لازم يعدّي على emsg
// غير المحمي = tr(<متغير>.message) من غير emsg ومن غير بديل مكتوب (||)
const unsafe = (src.match(/tr\((?!emsg)\w+\.message\)/g) || []).length;
ok(unsafe === 0, '٤) مفيش tr(<x>.message) من غير حماية ولا بديل', unsafe);
const withFallback = (src.match(/tr\([^)]*\.message \|\|/g) || []).length;
ok(withFallback > 0, '٤ب) المسارات اللي فيها بديل مكتوب لسه موجودة (ما اتلغتش)', withFallback);

// ٥) سلوك الدالة نفسها على الحالات اللي كانت بتكتب «undefined»
const fn = src.match(/function emsg\(e\) \{[\s\S]*?\n\}/)[0];
const emsg = new Function(fn + '; return emsg;')();
ok(emsg({ message: 'رسالة' }) === 'رسالة', '٥) كائن فيه message بيرجّع الرسالة', emsg({ message: 'رسالة' }));
ok(emsg('نص مباشر') === 'نص مباشر', '٦) استثناء نص بيرجّع النص', emsg('نص مباشر'));
ok(/حدث خطأ/.test(emsg(undefined)), '٧) undefined ⇒ رسالة عامة مش «undefined»', emsg(undefined));
ok(/حدث خطأ/.test(emsg(null)), '٨) null ⇒ رسالة عامة', emsg(null));
ok(/حدث خطأ/.test(emsg({})), '٩) كائن فاضي ⇒ رسالة عامة', emsg({}));
ok(emsg({ error: 'خطأ من السيرفر' }) === 'خطأ من السيرفر', '١٠) error بدل message كمان مقبول', emsg({ error: 'خطأ من السيرفر' }));
console.log('\nالنتيجة: نجح ' + n + ' · فشل ' + bad);
process.exit(bad ? 1 : 0);
