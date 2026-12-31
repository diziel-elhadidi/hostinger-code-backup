'use strict';
// UJ-PAY-01-3 — 2026-12-22 · عميل متأخر ما يفتحش طلب من بوابته
// الحارس في collect.js متنادي في server.js عند فتح عملية، والناقص كان مسار طلب العميل.
// التيست بيقرا المصدر نفسه: بيفشل على الكود القديم وبينجح على الجديد.
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
let fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };

const portal = read('portal.js'), collect = read('collect.js'), srv = read('server.js');

// ١) الحارس نفسه: افتراضي warn، و block بيرمي 400
// ٢٦ ديسمبر ٢٠٢٦ (قرار محمد ٢:٠٨ص): الافتراضي بقى منع (block) مش تحذير — التغيير ده قرار بمصدر
// مكتوب في collect.js:26، مش تيست اتظبط عشان يعدّي.
ok(/service_stop_mode: 'block'/.test(collect), 'collect: الافتراضي block (قرار محمد ٢:٠٨ص — كان warn)');
ok(/e.status = 400; e.code = 'SERVICE_STOP'/.test(collect), 'collect: block = 400 بكود SERVICE_STOP');
ok(collect.indexOf("audit(who, 'service_stop_warn'") > 0, 'collect: warn بيكتب صف تدقيق');

// ٢) متنادي في بوابة العميل قبل إنشاء الطلب
const post = (() => { const i = portal.indexOf("if (p[1] === 'requests' && !p[2] && REQ_ACCT(x))"); return i < 0 ? '' : portal.slice(i, i + 30000); })();
ok(post.length > 500, 'portal: مسار POST /api/portal/requests موجود');
// ٢٥ ديسمبر: المسار بينادي الغلاف guardOrThrow — نقبل الاتنين
ok(/require\('\.\/collect'\)\.(guard|guardOrThrow)\(party\.code, u, b \|\| \{\}\)/.test(post), 'portal: الحارس متنادي في مسار طلب العميل');
const gi = post.search(/require\('\.\/collect'\)\.(guard|guardOrThrow)\(/), ci = post.indexOf("ctx.prepare('offers'");
ok(gi > 0 && ci > 0 && gi < ci, 'portal: الحارس قبل إنشاء الطلب', 'guard=' + gi + ' create=' + ci);
ok(/if \(e && e.status === 400\) throw bad\(e.message\)/.test(post), 'portal: block بيطلع 400 برسالة مفهومة');

// ٣) نفس الحارس اللي في السيرفر (مش نسخة تانية)
ok(srv.indexOf('EXT_COLLECT') > 0, 'server: بيستخدم نفس الموديول collect.js');

console.log(fail ? ('FAILED ' + fail) : 'PASS');
process.exit(fail ? 1 : 0);
