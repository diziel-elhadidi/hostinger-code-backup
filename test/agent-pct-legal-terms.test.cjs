// AGENT-PCT-LEGAL-TERMS — صفحة الشروط /terms/ لازم تعرض **نسبة عمولة الوكيل الحالية** من الإعدادات،
// مش رقم مكتوب في نسخة مبنية. السبب الجذري اللي اتصلح: public/terms/index.html (نسخة مبنية) كان
// جواها «٢٪» نص، وكانت بتتقدّم على القالب المفلّى ⇒ نص قانوني منشور بيقول نسبة غير اللي بتتحسب.
const H = require('./_evharness').boot('agent-pct-legal');
const fs = require('node:fs');
const path = require('node:path');
const D = H.D;

(async () => {
  let pass = 0, fail = 0;
  const ok = (n, c, x) => { if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x === undefined ? '' : ' — ' + JSON.stringify(x))); } };
  const get = async () => { const r = await H.call('GET', '/terms/'); return String(r.body || ''); };
  const pctOf = (b) => { const m = b.match(/نسبتها الحالية\s*([^<]{1,20}?)\s*من قيمة النقلة/); return m ? m[1] : null; };

  // ٠) النسخة المبنية المشكوك فيها مش موجودة (المصدر الوحيد = القالب المفلّى)
  ok('مفيش نسخة مبنية public/terms/index.html بتتقدّم على القالب', !fs.existsSync(path.join(__dirname, '..', 'public', 'terms', 'index.html')));

  // ١) القالب فيه العلامة مش رقم مكتوب
  const tpl = fs.readFileSync(path.join(__dirname, '..', 'templates', 'legal', 'terms.html'), 'utf8');
  ok('القالب بياخد النسبة من علامة (مش رقم مكتوب)', /__AGENT_COMM_PCT__/.test(tpl) && !/نسبتها الحالية\s*[٠-٩\d]+\s*٪/.test(tpl));

  // ٢) الصفحة الحية بتعرض النسبة الافتراضية
  const b0 = await get();
  ok('الصفحة بتعرض نسبة (مفيش علامة خام)', !/__AGENT_COMM_PCT__/.test(b0) && !!pctOf(b0), pctOf(b0));

  // ٣) بتتحرك مع الإعداد: ٤٪
  const TS = require('../tripsplit');
  TS.saveCfg({ admin_fee_pct: 0.03, diesel_margin_pct: 0.07, agent_commission_pct: 0.04 });
  D.bump();
  const b1 = await get();
  ok('الإعداد ٤٪ ⇒ الصفحة ٤٪', pctOf(b1) === '٤٪', { pct: pctOf(b1) });

  // ٤) وترجع تاني مع الإعداد: ٢٪
  TS.saveCfg({ admin_fee_pct: 0.03, diesel_margin_pct: 0.07, agent_commission_pct: 0.02 });
  D.bump();
  const b2 = await get();
  ok('الإعداد ٢٪ ⇒ الصفحة ٢٪', pctOf(b2) === '٢٪', { pct: pctOf(b2) });

  console.log('\nالنتيجة: نجح ' + pass + ' · فشل ' + fail);
  H.done(null, { pass, fail });
})().catch((e) => { console.log('✗ الفحص وقع — ' + String((e && e.stack) || e)); H.done(null, { pass: 0, fail: 1 }); });
