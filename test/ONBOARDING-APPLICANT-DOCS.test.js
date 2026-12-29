'use strict';
// ٢٩ ديسمبر ٢٠٢٦ — عيب منتج: التسجيل بيطلب مستندات ومفيش شاشة للمتقدم يرفعها.
// الباك إند كان فيه GET /api/signup/onboarding و POST /api/signup/docs/<id>، لكن دور applicant
// كان مسموح له ['password','me','legal','2fa','terms'] بس — يعني 'signup' نفسه ممنوع.
// المطلوب (بحد أدنى): 'signup' تتحاد للدور، وصفحة /onboarding بقايمة المستندات + الرفع + الحالة،
// وكل مستند بيتسجل بمين رفعه وامتى، والمتقدم مايشوفش مستندات حد تاني.
const fs = require('node:fs'), path = require('node:path');
const N = require('./_named')('ONBOARDING-APPLICANT-DOCS');
const ROOT = path.join(__dirname, '..');
const srv = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
const ob = fs.readFileSync(path.join(ROOT, 'onboard.js'), 'utf8');
const page = fs.readFileSync(path.join(ROOT, 'public', 'onboarding.html'), 'utf8');

// ١) الصلاحية: signup بس زيادة
const line = (srv.match(/u\.role === OB\.ROLE && !\[([^\]]*)\]\.includes\(p\[0\]\)/) || [])[1] || '';
N.ok(/'signup'/.test(line), '١) دور المتقدم مسموح له signup', line);
N.ok(/'me'/.test(line) && /'password'/.test(line) && /'terms'/.test(line), '٢) الصلاحيات القديمة لسه موجودة');
['operations', 'users', 'ledger', 'parties', 'trucks', 'invoices'].forEach((k, i) => {
  N.ok(!new RegExp("'" + k + "'").test(line), '٣.' + (i + 1) + ') لسه ممنوع من ' + k);
});

// ٢) الصفحة والراوت
N.ok(/pth === '\/onboarding'/.test(srv), '٤) [بنيوي] راوت /onboarding موجود');
N.ok(/'\/onboarding\.html'/.test(srv), '٥) [بنيوي] onboarding.html في قايمة الصفحات العامة');
N.ok(page.length > 1000, '٦) الصفحة موجودة');
N.ok(/fetch\('\/api\/signup\/onboarding'/.test(page), '٧) الصفحة بتقرا قايمة المستندات من الـAPI');
N.ok(/fetch\('\/api\/signup\/docs\/' \+ encodeURIComponent\(id\)/.test(page), '٨) الصفحة بترفع على مسار المستند');
N.ok(/12 \* 1024 \* 1024/.test(page), '٩) حد الرفع ١٢ ميجا زي الباك إند');
N.ok(/\['pdf', 'jpg', 'jpeg', 'png', 'webp', 'heic'\]/.test(page), '١٠) الأنواع المسموحة معلنة في الصفحة');
N.ok(/data-up=|data-file=/.test(page), '١١) فيه زر رفع لكل مستند');

// ٣) التسجيل بمين رفعه وامتى + الملكية
N.ok(/uploaded_by/.test(ob), '١٢) [بنيوي] الباك إند بيسجل مين رفع المستند');
N.ok(/SET stored=\?, name=\?, mime=\?, size=\?, uploaded_at=\?, uploaded_by=\?/.test(ob), '١٣) [بنيوي] الرفع بيكتب uploaded_at وuploaded_by مع بعض');
N.ok(/const docView = \(d\) => \(\{ uploaded_by: d\.uploaded_by \|\| ''/.test(ob), '١٤) الـAPI بيرجّع مين رفع المستند');
N.ok(/FROM signup_docs WHERE id=\? AND signup_id=\?/.test(ob), '١٥) [بنيوي] كل مستند بيتقرا بشرط صاحبه (signup_id) — مفيش وصول لمستند حد تاني');
N.ok(/uploaded_by \|\| ''/.test(ob) && /uploaded_at/.test(page), '١٦) الصفحة بتعرض وقت الرفع ومن رفعه');
N.done();
