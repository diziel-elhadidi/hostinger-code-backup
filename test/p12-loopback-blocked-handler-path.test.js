'use strict';
// p12-loopback-blocked-handler-path.test.js — بند الشيت LOOPBACK-BLOCKED (P12)
// البند: البيئة بتمنع 127.0.0.1 فكل تيست شبكة بيطلع SKIP، وSKIP مش دليل.
// الحل اللي أثبت نفسه (وهو اللي بيقيسه التيست ده): تصدير الهاندلر ونداءه بـreq/res مزيّفين —
// يعني نفس المسار الحقيقي بيتقاس من غير أي شبكة. الفحص بيوري إن الاتنين صح: الشبكة مقفولة
// (SKIP حقيقي) وبرضه المسار بيتقاس ويرد ٢٠٠ من غيرها.
const fs = require('node:fs'), path = require('node:path');
const H = require('./_ujops');
const { D } = H.boot('loopbackalt');
const CA = require('../custodyack');
const LB = require('./_loopback');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } };

(async () => {
  // ١) الشبكة على 127.0.0.1 مقفولة هنا (أو مفتوحة — نسجل الحقيقة، مش نفترضها)
  const net = await LB.available();
  console.log('   loopback available = ' + net + (net ? '' : ' — يعني أي تيست شبكة بيطلع SKIP هنا'));

  // ٢) الموديول اللي بيخدم المسار مابيلمس شبكة خالص
  const src = fs.readFileSync(path.join(__dirname, '..', 'custodyack.js'), 'utf8');
  ok(!/require\('node:(net|http|https)'\)|require\("node:(net|http|https)"\)/.test(src), '١) custodyack.js مابيستخدمش net/http — المسار مش محتاج شبكة');

  // ٣) المسار الحقيقي بيرد ٢٠٠ من غير أي شبكة (هاندلر مصدَّر + req/res مزيّفين)
  const s = H.seed(D);
  H.seedCustody(D, s);
  const mk = (st) => (m) => { const e = new Error(m); e.status = st; return e; };
  let out = { status: null, body: null };
  const ctx = {
    req: { socket: { remoteAddress: '127.0.0.1' }, headers: {} }, res: {}, url: '/ops/' + s.op + '/custody',
    p: ['ops', s.op, 'custody'], method: 'GET', u: { username: 'staff1', role: 'operations' },
    send: (res, status, payload) => { out.status = status; out.body = payload; return true; },
    readBody: async () => ({}), bad: mk(400), forbid: mk(403), nf: mk(404),
  };
  try { await CA.route(ctx); } catch (e) { out.status = e.status || 500; out.body = { error: e.message }; }
  ok(out.status === 200, '٢) GET /ops/<op>/custody رجع ٢٠٠ بالهاندلر المصدَّر — من غير أي شبكة', out);
  ok(out.body && out.body.required === true, '٣) الرد فيه الحالة الحقيقية (required=true) — قياس مش تخطّي', out.body && Object.keys(out.body));

  // ٤) SKIP مابيتحسبش دليل: الهيلبر بيرجّع رسالة SKIP صريحة، مش علامة نجاح
  const msg = LB.skipMsg('قسم السيرفر');
  ok(/^SKIP:/.test(msg) && !/✓/.test(msg), '٤) رسالة التخطّي بتبدأ بـSKIP ومالهاش علامة نجاح — مايصحش تتحسب دليل', msg.slice(0, 80));

  console.log('\np12-loopback-blocked-handler-path: ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})();
