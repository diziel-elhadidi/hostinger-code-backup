'use strict';
// ============================================================================
// test/uj-seo-7-site-content.test.js — بند UJ-SEO-7 «محتوى الصفحات»
//   بيثبت على موديول sitecontent.js الحقيقي (راوت /api/site-content):
//   محتوى الصفحات الخمس بقى قابلاً للإدارة (تعديل بنسخة ومين عدّل وامتى) بدل ما يكون محبوس في الكود،
//   وفيه نسخة نصية مقروءة للزائر/محرك البحث، والتعديل للإدارة والتسويق بس.
// التشغيل: node test/uj-seo-7-site-content.test.js
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('ok ' + l); } };
const eq = (g, w, l) => ok(String(g) === String(w), l, 'متوقع ' + w + ' · طلع ' + g);
const throws = (fn, re, l) => { let e = null; try { fn(); } catch (x) { e = x; } ok(!!e && (!re || re.test(e.message)), l, e && e.message); };

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sitecontent-'));
const db = new DatabaseSync(path.join(dir, 'app.db'));
const audits = [];
const SC = require('../sitecontent').setDb({ db, now: () => '2026-12-31T18:00:00Z', audit: (u, a, e, c, d) => audits.push({ u, a, c, d }) });

// ١) كل الصفحات ليها محتوى افتراضي
for (const p of Object.keys(SC.PAGES)) {
  const g = SC.get(p);
  ok(!!g.title && Object.keys(g.fields).length >= 3, 'صفحة «' + p + '» ليها عنوان ومحتوى افتراضي', g.title);
}
throws(() => SC.get('landing-x'), /صفحة غير معروفة/, 'صفحة غير معروفة = ٤٠٤');

// ٢) التعديل بيرفع النسخة وبيتسجل مين عدّل
const before = SC.get('home');
eq(before.version, 0, 'قبل أي تعديل: نسخة ٠ (الافتراضي)');
const up = SC.set('home', { lead: 'نقل بضائع في كل محافظات مصر بأسعار واضحة.' }, { username: 'mkt1' });
eq(up.fields.lead, 'نقل بضائع في كل محافظات مصر بأسعار واضحة.', 'النص الجديد ظاهر في الصفحة');
eq(up.version, 1, 'والنسخة بقت ١');
eq(up.updated_by, 'mkt1', 'ومين عدّل متسجل');
eq(up.updated_at, '2026-12-31T18:00:00Z', 'وامتى');
ok(audits.some(a => a.a === 'site_content_update' && a.c === 'home'), 'وفي سطر تدقيق للتعديل');
const up2 = SC.set('home', { cta: 'ابدأ طلبك الآن' }, { username: 'mkt1' });
eq(up2.version, 2, 'تعديل تاني = نسخة ٢');
eq(up2.fields.lead, 'نقل بضائع في كل محافظات مصر بأسعار واضحة.', 'والتعديل الأول محفوظ');
eq(up2.fields.cta, 'ابدأ طلبك الآن', 'والتعديل التاني مطبّق');

// ٣) حقل مش معروف للصفحة بيترفض
throws(() => SC.set('home', { price: '100' }, { username: 'mkt1' }), /حقول مش معروفة/, 'حقل غريب على الصفحة بيترفض');
const qt = SC.set('quote', { title: 'عرض سعر نقل بضائع' }, { username: 'mkt1' });
eq(qt.fields.title, 'عرض سعر نقل بضائع', 'عنوان الصفحة قابل للتعديل كمان');

// ٤) النسخة النصية المقروءة
const txt = SC.text('home');
ok(/نقل بضائع في كل محافظات مصر/.test(txt), 'النسخة النصية فيها النص المعدّل', txt.slice(0, 80));
ok(!/<[a-z]/i.test(txt), 'ومفيش HTML ولا سكربت في النص');
ok(txt.split('\n').filter(Boolean).length >= 3, 'وفيها أكتر من سطر مقروء');
const txt2 = SC.text('privacy');
ok(/الخصوصية/.test(txt2) && /حقوق|حق/.test(txt2), 'صفحة الخصوصية نصها كامل (البيانات والحقوق)', txt2.slice(0, 60));

// ٥) الراوت: قراءة عامة وتعديل للإدارة/التسويق بس
function ctx(role, method, p, body) {
  const out = { status: 0, body: null, headers: {} };
  return {
    out, req: { url: '/api/site-content/home', headers: {} }, res: { setHeader: (k, v) => { out.headers[k] = v; }, writeHead: (s) => { out.status = s; }, end: (b) => { out.body = b; } },
    p, method, u: { role, username: role + '1' },
    send: (res, code, b) => { out.status = code; out.body = b; }, readBody: async () => body || {},
    forbid: (m) => { const e = new Error(m); e.status = 403; throw e; }, nf: () => { const e = new Error('nf'); e.status = 404; throw e; }, bad: (m) => { const e = new Error(m); e.status = 400; throw e; }
  };
}
(async () => {
  const c1 = ctx(null, 'GET', ['site-content', 'home']);
  ok(await SC.route(c1) === true && c1.out.status === 200 && c1.out.body.page === 'home', 'الزائر (بدون تسجيل) بيقرا الصفحة', c1.out.status);
  const c2 = ctx(null, 'GET', ['site-content', 'home', 'text']);
  ok(await SC.route(c2) === true && c2.out.status === 200 && /text\/plain/.test(String(c2.out.headers['content-type'] || '')), 'ونسختها النصية بتطلع text/plain', c2.out.headers);
  const c3 = ctx('marketing', 'PUT', ['site-content', 'track'], { fields: { lead: 'اكتب رقم التتبع هنا.' } });
  ok(await SC.route(c3) === true && c3.out.body.fields.lead === 'اكتب رقم التتبع هنا.', 'التسويق بيعدّل محتوى صفحة', c3.out.body && c3.out.body.version);
  const c4 = ctx('driver', 'PUT', ['site-content', 'home'], { fields: { lead: 'x' } });
  let denied = null; try { await SC.route(c4); } catch (e) { denied = e; }
  ok(!!denied && denied.status === 403, 'السواق مايعدّلش محتوى الموقع (٤٠٣)', denied && denied.message);

  console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
  console.log('COUNTER ok=' + pass + ' bad=' + fail);
  process.exit(fail ? 1 : 0);
})();
