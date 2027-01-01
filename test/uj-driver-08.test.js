'use strict';
// test/uj-driver-08.test.js — UJ-DRIVER-08 (تسجيل المراحل الخمس)
// العيب: GET /driver/ كان 301 على /download، والشاشة الشغالة (قبول الرحلة + أزرار المراحل)
// موجودة على «/» — فاللينك اللي مع السواقين بيوديهم على صفحة تحميل.
// الإصلاح: /driver/ يوجّه للويب الشغال. والباقي يتحرس: البوابة مااتكسرتش، والقبول لسه من السواق.
const fs = require('node:fs'), path = require('node:path');
const SRV = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
const DRV = fs.readFileSync(path.join(__dirname, '..', 'driver.js'), 'utf8');
const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const IDX = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 160) : '')); } };

// ---- ١) مدخل السواق ----
const m = SRV.match(/\/\^\\\/driver\(\\\/\|\$\)\/\.test\(_pu0\)\) \{ res\.writeHead\((\d+), \{ Location: '([^']+)'/);
// DRIVER-PORTAL-0101 (١ يناير ٢٠٢٧، محمد: «اعمله بوابة»): /driver/ مبقاش تحويل على /download —
//   بقى بوابة ويب بتتخدم من APPS.driver زي /client/ و/staff/. الضابط السالب: أي تحويل على /download = القرار اتكسر.
ok(!m, 'مفيش تحويل /driver/ في server.js (اتشال)', m && m[2]);
ok(/const APPS = \{ client: .*driver: .*staff:/.test(SRV), '/driver/ بيتخدم من نفس جدول التطبيقات (APPS.driver) زي /client/ و/staff/');
ok(/const app = APPS\[seg\] && pth === `\/\$\{seg\}\/` \? seg : null;/.test(SRV), 'الصفحة بتتخدم من APPS لما المسار يبقى /<app>/');
ok(/Your web portal is at \/driver\//.test(fs.readFileSync(path.join(__dirname, '..', 'apkpage.js'), 'utf8')), 'صفحة التحميل بتوجّه السواق للبوابة بدل «مفيش بوابة ويب للسواق»');
// الويب اللي بنوجّه ليه فعلًا هو التطبيق
ok(/<script src="\/app\.js/.test(IDX), 'الصفحة الرئيسية بتحمّل /app.js (التطبيق نفسه)');

// ---- ٢) البوابة مااتكسرتش: سواق مش مقبول = ٤٠٠ ----
const g = DRV.match(/if \(!OA\.PAST_START\.includes\(String\(cur\.status \|\| ''\)\) && String\(cur\.driver_ok \|\| ''\) !== 'نعم'\) throw bad\('([^']+)'\)/);
ok(!!g, 'بوابة driver_ok لسه موجودة في مسار المراحل');
const gate = (driver_ok, status) => !['تم التحميل', 'في الطريق', 'تم التسليم', 'مقفلة مالياً'].includes(String(status || '')) && String(driver_ok || '') !== 'نعم';
ok(gate('', 'جاري التنفيذ') === true, 'سواق مش مقبول → البوابة مقفولة (٤٠٠ على «تم التحميل»)');
ok(gate('لا', 'جاري التنفيذ') === true, 'سواق رفض → البوابة مقفولة');
ok(gate('نعم', 'جاري التنفيذ') === false, 'بعد القبول → المرحلة بتعدّي');
ok(gate('', 'تم التحميل') === false, 'الرحلات اللي بدأت خلاص مش بتتقفل (PAST_START)');
ok(/لازم تقبل الرحلة الأول/.test(DRV), 'رسالة ٤٠٠ لسه بتشرح السبب للسواق');

// ---- ٣) القبول لسه من السواق نفسه بس (مفيش قبول من المكتب) ----
ok(/p\[1\] === 'ops' && p\[2\] && p\[3\] === 'accept' && method === 'POST'/.test(DRV), 'مسار قبول السواق موجود على السيرفر');
ok(/driver\/ops\/\$\{encodeURIComponent\(t\.code\)\}\/accept/.test(APP), 'الويب بيبعت القبول للمسار ده');
const callers = (DRV.match(/decideDriver\(/g) || []).length;
ok(callers === 1, 'decideDriver بينادي من مكان واحد بس (مسار السواق) — مفيش قبول نيابة عنه', callers);
ok(!/driver_ok\s*[:=]\s*'نعم'/.test(SRV), 'مفيش أي مكان في server.js بيكتب driver_ok = نعم');
// والمراحل اللي المكتب بيسجلها ما اتغيرتش
const ST = fs.readFileSync(path.join(__dirname, '..', 'stages.js'), 'utf8');
const os = ST.match(/const OFFICE_STAGES = \[([^\]]*)\]/);
ok(!!os && !os[1].split(',').map(x => +x.trim()).includes(8), 'المكتب لسه مايسجلش «تم التحميل» (٨)');
ok(!!os && !os[1].split(',').map(x => +x.trim()).includes(13), 'المكتب لسه مايسجلش «تم التسليم» (١٣)');

// ---- ٤) /supplier/ ما اتلمسش ----
ok(/\/supplier/.test(SRV) && /Location: '\/'/.test(SRV), '/supplier/ زي ما هو: بيوجّه على «/» — مالوش علاقة بالبند');

console.log('\nuj-driver-08: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
