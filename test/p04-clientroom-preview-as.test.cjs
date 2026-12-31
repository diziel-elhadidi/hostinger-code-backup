'use strict';
// CLIENTROOM-PREVIEW-AS — معاينة شاشة العميل `?as=CODE` كانت ميتة بصمت.
//   العيب: جوه route(ctx) كان فيه `req` و`url` كأسماء حرة (مش في النطاق ولا في الـdestructuring)
//   ⇒ `ReferenceError` بيتبلع في `catch` ⇒ `asCode` بيفضل فاضي ⇒ المعاينة عمرها ما اشتغلت،
//   ومفيش أي خطأ بيبان (بالظبط نمط عيوب الـ500 اللي بندوّر عليه).
//   الفحص هنا بينادي route() الحقيقي بـctx حقيقي فيه req.url فيه ?as=… ويتأكد إن المسار اشتغل.
const assert = require('assert');
const H = require('./_evharness').boot('clientroom-preview-as');
let pass = 0, fail = 0;
const ok = (n, c, extra) => { if (c) { pass++; console.log('  ok   ' + n + (extra ? '  [' + extra + ']' : '')); } else { fail++; console.log('  FAIL ' + n + (extra ? '  [' + extra + ']' : '')); } };

(async () => {
  const CR = require('../clientroom');
  const mkCtx = (url, u) => ({
    req: { url: url, headers: { host: 'test.diziel.app', cookie: '' } },
    res: { setHeader() { }, end() { } },
    p: ['portal', 'client-room'], method: 'GET',
    u: u, send: (res, code, body) => { return true; },
    forbid: (m) => { const e = new Error(m); e.status = 403; throw e; },
    nf: () => { const e = new Error('nf'); e.status = 404; throw e; }
  });

  // (١) بمعاينة ?as= وحساب مش أدمن: لازم يترفض برسالة «المعاينة للأدمن بس».
  //     قبل الإصلاح: asCode كان بيفضل فاضي ⇒ مفيش رفض ⇒ الصفحة تفتح عادي (عيب صامت).
  let msg = '', threw = false;
  try {
    await CR.route(mkCtx('/portal/client-room?as=AB-123', { id: 5, role: 'sales', username: 'sales1' }));
  } catch (e) { threw = true; msg = String(e && e.message || ''); }
  ok('١) ?as= بقى بيتقرا ⇒ رفض «المعاينة للأدمن»', threw && /المعاينة/.test(msg), msg.slice(0, 60));

  // (٢) من غير ?as=: مفيش رفض معاينة (المسار العادي بيكمل)
  let msg2 = '', threw2 = false;
  try {
    await CR.route(mkCtx('/portal/client-room', { id: 5, role: 'sales', username: 'sales1' }));
  } catch (e) { threw2 = true; msg2 = String(e && e.message || ''); }
  ok('٢) من غير ?as= مفيش رفض معاينة', !threw2 || !/المعاينة/.test(msg2), threw2 ? msg2.slice(0, 60) : 'مفيش رفض');

  // (٣) المصدر: السطر اللي بيقرا الـURL بياخد من ctx.req، ومفيش أسماء حرة في الملف
  const fs = require('node:fs'), path = require('node:path');
  const src = fs.readFileSync(path.join(__dirname, '..', 'clientroom.js'), 'utf8');
  ok('٣) القراءة من ctx.req', /_rq\s*=\s*\(ctx && ctx\.req\)/.test(src), 'ctx.req');
  const A = require('../astscan.js');
  const names = A.freeNames(A.parse(src).ast).map((x) => x.name);
  ok('٤) صفر أسماء حرة في clientroom.js', names.length === 0, names.join(',') || 'نضيف');

  console.log('\nالنتيجة: نجح ' + pass + ' · فشل ' + fail);
  H.done(null, { pass: pass });
})().catch((e) => { console.error('ERR', e && e.message); process.exit(1); });
