'use strict';
// TWOFA-JS-HTCACHE-RULE-DEAD (١ يناير ٢٠٢٧ · فرع instinct/uj-stage1-auth)
// العيب: قاعدة <FilesMatch> لـ twofa.js في .htaccess مش شغالة، و/twofa.js على برود بيرجع
// public, max-age=604800 زي أي ملف ستاتيك. الحل المطبَّق: الملف بره الجذر الاستاتيكي
// (templates/) وبيتخدم من Node بالمسار نفسه بهيدر no-cache — مفيش ملف على الديسك يسبق Node.
// الاختبار بيثبت الحل ده، وبيتحقق إن .htaccess نفسه سليم (مفيش بلوك مكرر ولا هيدر بره FilesMatch).
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (x ? ' :: ' + x : '')); } };

ok('TWOFA · مفيش نسخة من twofa.js تحت public (السيرفر الاستاتيكي مايسبقش Node)', !fs.existsSync(path.join(ROOT, 'public', 'twofa.js')));
ok('TWOFA · الملف موجود في templates/', fs.existsSync(path.join(ROOT, 'templates', 'twofa.js')));

const SRV = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
ok('TWOFA · Node بيخدم /twofa.js من templates', /'\/twofa\.js': 'twofa\.js'/.test(SRV));
ok('TWOFA · /twofa.js بهيدر no-cache', /no-cache, must-revalidate, max-age=0/.test(SRV));
ok('TWOFA · /prayer.js بنفس العلاج', /'\/prayer\.js': 'prayer\.js'/.test(SRV));

const HT = fs.readFileSync(path.join(ROOT, 'public', '.htaccess'), 'utf8');
const lines = HT.split('\n');
const opens = (HT.match(/<IfModule\b/g) || []).length;
const closes = (HT.match(/<\/IfModule>/g) || []).length;
ok('TWOFA · .htaccess متوازن (IfModule مفتوح ومقفول)', opens === closes, opens + ' مفتوح · ' + closes + ' مقفول');
ok('TWOFA · مفيش بلوك app.js مكرر', (HT.match(/APPJS-CACHE-RULE-MISS/g) || []).length <= 1, 'التكرار: ' + (HT.match(/APPJS-CACHE-RULE-MISS/g) || []).length);
ok('TWOFA · مفيش سطر مقطوع بره أي بلوك', !/^env=/m.test(HT));

// كل هيدر لازم يكون جوه FilesMatch (بره، Apache بيلتقط أول مطابقة ويسيب الباقي)
let depthIf = 0, depthFm = 0, stray = 0;
for (const raw of lines) {
  const l = raw.trim();
  if (/^<IfModule\b/.test(l)) depthIf++;
  else if (/^<\/IfModule>/.test(l)) depthIf--;
  else if (/^<FilesMatch\b/.test(l)) depthFm++;
  else if (/^<\/FilesMatch>/.test(l)) depthFm--;
  else if (/^Header\b/.test(l) && depthFm <= 0) stray++;
}
ok('TWOFA · كل Header جوه FilesMatch', stray === 0, 'هيدرات بره البلوك: ' + stray);
ok('TWOFA · البلوكات مقفولة بترتيبها', depthIf === 0 && depthFm === 0, 'depthIf=' + depthIf + ' depthFm=' + depthFm);
ok('TWOFA · حماية ملفات .bak والأرشيف لسه موجودة', /Require all denied/.test(HT) && /bak\|bak-\.\*/.test(HT));
ok('TWOFA · منع مستندات /downloads لسه موجود', /RedirectMatch 403 \^\/downloads\//.test(HT));
ok('TWOFA · X-Frame-Options للصفحات التسعة لسه موجود', /X-Frame-Options "DENY"/.test(HT) && /hq\|staff-reports\|control/.test(HT));

console.log('\nTWOFA-JS-HTCACHE-RULE-DEAD: ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
