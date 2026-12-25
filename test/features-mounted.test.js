'use strict';
// FEATURES-NOT-MOUNTED-ON-PROD — «مركز العملات والإشعارات الدائنة: ٤ مسارات ٤٠٤ على برود».
// القياس على برود بـ٤٠١ مش بيثبت حاجة (حاجز الدخول قبل الموزّع)، فالتأكيد هنا على مستوى الراوتر:
// كل مسار مركّب لازم يرجّع حاجة غير «المسار غير موجود»، ومسار وهمي في نفس العائلة لازم يرجّع false (⇒ ٤٠٤ من الموزّع).
// التيست بيفشل لو راوت اتشال من الملف: النداء بيرجع false أو بيرمي «المسار غير موجود».
require('./_harness').prepare('features-mounted');
const path = require('node:path'), fs = require('node:fs');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('ok ' + l); } };

const CN = require('../creditnotes');
const FX = require('../fxcenter');
const NOT_ROUTE = 'المسار غير موجود';

function ctx(p, method, role) {
  const out = { sent: null };
  return {
    out,
    ctx: {
      req: { headers: {} }, res: {}, url: new URL('http://x/api/' + p.join('/')), p, method,
      u: { id: 1, username: 'tester', role: role || 'accountant' },
      send: (res, status, body) => { out.sent = { status, body }; return true; },
      readBody: async () => ({}),
      forbid: (m) => { const e = new Error(m || 'forbidden'); e.status = 403; return e; },
      bad: (m) => { const e = new Error(m || 'bad'); e.status = 400; return e; },
      nf: (m) => { const e = new Error(m || 'not found'); e.status = 404; return e; },
    },
  };
}

// نتيجة النداء: {handled:bool} أو {err:'status/message'}
async function call(fn, p, method, role) {
  const { ctx: c, out } = ctx(p, method, role);
  try { const r = await fn(c); return { handled: r === true, sent: out.sent }; }
  catch (e) { return { handled: false, err: (e && e.status ? e.status + '/' : '') + ((e && e.message) || e) }; }
}

(async () => {
  // ١) الأربعة بتوع الإشعارات الدائنة: مش «المسار غير موجود»
  const FOUR = [
    [['credit-notes'], 'GET', 'قايمة الإشعارات'],
    [['credit-notes', 'CN-NOPE'], 'GET', 'إشعار واحد'],
    [['credit-notes'], 'POST', 'إنشاء إشعار'],
    [['credit-notes', 'CN-NOPE', 'void'], 'POST', 'إلغاء إشعار'],
  ];
  for (const [p, m, label] of FOUR) {
    const r = await call(CN.route, p, m);
    const notRoute = !r.handled && String(r.err || '').includes(NOT_ROUTE);
    ok(!notRoute, 'FEATURES-NOT-MOUNTED-ON-PROD: ' + m + ' /api/' + p.join('/') + ' (' + label + ') مركّب — مش «المسار غير موجود»', r);
  }

  // ٢) الفحص السلبي: مسار وهمي في نفس العائلة لازم مايتعاملش معاه الموديول (⇒ ٤٠٤ من الموزّع)
  {
    const r = await call(CN.route, ['credit-notes-nope'], 'GET');
    ok(r.handled === false, 'FEATURES-NOT-MOUNTED-ON-PROD: /api/credit-notes-nope مش بيتعامل معاه (٤٠٤ من الموزّع) — التيست بيفرّق', r);
  }

  // ٣) مركز العملات: POST /api/fin/currency/rate مركّب، والوهمي لأ
  {
    const r = await call(FX.route, ['fin', 'currency', 'rate'], 'POST', 'admin');
    const notRoute = !r.handled && String(r.err || '').includes(NOT_ROUTE);
    ok(!notRoute, 'FEATURES-NOT-MOUNTED-ON-PROD: POST /api/fin/currency/rate مركّب — مش «المسار غير موجود»', r);
    const w = await call(FX.route, ['fin', 'currency-nope'], 'GET', 'admin');
    ok(w.handled === false, 'FEATURES-NOT-MOUNTED-ON-PROD: /api/fin/currency-nope مش بيتعامل معاه', w);
  }

  // ٤) الموزّع في server.js بيربط العائلتين فعلًا
  {
    const srv = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
    ok(/p\[0\] === 'credit-notes' \? EXT_CN/.test(srv), 'FEATURES-NOT-MOUNTED-ON-PROD: الموزّع بيربط credit-notes بـcreditnotes.js');
    ok(/require\('\.\/fxcenter'\)\.route\(/.test(srv), 'FEATURES-NOT-MOUNTED-ON-PROD: مركز العملات مركّب في server.js');
    ok(/optReq\('\.\/creditnotes\.js'\)/.test(srv), 'FEATURES-NOT-MOUNTED-ON-PROD: creditnotes بيتحمّل (optReq) — لو الملف مش موجود بيرجع null بصمت');
  }

  console.log('\nfeatures-mounted: ' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : 0);
})();
