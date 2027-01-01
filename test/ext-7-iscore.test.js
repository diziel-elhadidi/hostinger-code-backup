'use strict';
// test/ext-7-iscore.test.js — البند الخارجي ٧: استعلام I-Score (أمر main، ٢١ ديسمبر ٢٠٢٦)
//   node test/ext-7-iscore.test.js
// // المطلوب: استعلام I-Score في creditscore.js ورا مفتاح iscore_enabled مقفول افتراضيًا.
// مقفول = تسجيل إجابة I-Score بيرد 409 بالرسالة الواضحة بالعربي والإنجليزي، والتقييم بيكمل من غيرها.
const { boot, common } = require('./_extgates-boot');
const fs = require('node:fs'), path = require('node:path');
let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (c) console.log('✓ ' + l); else { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } };
const { db, EXT, ROOT, DIR } = boot('ext7iscore');
(async () => {
  await common(ok, EXT, ROOT, 'ISCORE');
  const CS = require('../creditscore');
  const call = async (answers) => { let out = null; try {
    await CS.route({ req: {}, res: {}, url: new URL('http://x/api/credit-score'), p: ['credit-score'], method: 'POST', u: { role: 'admin', username: 'boss' }, send: (r, s, b) => { out = { s, b }; return true; }, readBody: async () => ({ client: 'C-NOPE', answers }), bad: (m) => { throw new Error(m); }, forbid: (m) => { throw new Error(m); } });
  } catch (e) { out = { thrown: e.message }; } return out; };
  let out = await call({ iscore: 'good' });
  ok(!!out && out.s === 409 && out.b.code === 'FEATURE_NOT_AVAILABLE', 'تسجيل إجابة I-Score وهو مقفول بيرد 409', JSON.stringify(out));
  ok(/مش متاحة/.test(out.b.error) && /not available yet/i.test(out.b.error_en), 'رسالة القفل عربي + إنجليزي');
  out = await call({});
  ok(!!out && out.thrown === 'العميل غير موجود', 'من غير إجابة I-Score الطلب بيكمل لفحص العميل (مفيش قفل على التقييم نفسه)', JSON.stringify(out));
  EXT.set('ISCORE', true, 'boss');
  out = await call({ iscore: 'good' });
  ok(!!out && out.thrown === 'العميل غير موجود', 'المفتاح مفتوح → إجابة I-Score بتعدي لفحص العميل');
  EXT.set('ISCORE', false, 'boss');
  ok(/iscore_gate/.test(fs.readFileSync(path.join(ROOT, 'creditscore.js'), 'utf8')), 'شاشة التقييم بتعرض حالة مفتاح I-Score');
  fs.rmSync(DIR, { recursive: true, force: true });
  console.log(fails ? '\nFAILED ext-7 — ' + fails + '/' + checks : '\nOK ext-7 — ' + checks + '/' + checks + ' فحص: استعلام I-Score مقفول برسالة 409 واضحة باللغتين، والتقييم بيكمل من غير الاستعلام');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('✗ استثناء — ' + e.stack); process.exit(1); });
