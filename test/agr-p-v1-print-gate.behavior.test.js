'use strict';
// ============================================================================
// test/agr-p-v1-print-gate.behavior.test.js — AGR-P-V1-PRINT-GATE
//   AGR-P-v1 (ملحق مسؤولية المزود) كان الوحيد اللي بيتطبع وهو مسودة بنص
//   «وكيل بالعمولة» — الطباعة لازم تكون مقفولة على المسودات (٤٠٣ برسالة واضحة).
//   اللي بيتقاس (قيمة): كود الرد + نص الرسالة.
//   الهارنس: test/_api-fixture.js
//   node test/agr-p-v1-print-gate.behavior.test.js
// ============================================================================
const F = require('./_api-fixture').boot('agrp');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 220) : '')); } else { pass++; console.log('✓ ' + l); } };

(async () => {
  const O = F.owner();
  const paths = ['/api/contract-docs/AGR-P-V1/print', '/api/contractdocs/AGR-P-V1/print'];
  let hit = null;
  for (const p of paths) { const r = await F.call('GET', p, null, O.ck); if (r.status !== 404) { hit = { p, r }; break; } }
  ok(!!hit, 'راوت طباعة المستندات التعاقدية موجود', hit && hit.p);
  if (!hit) { console.log('\nFAILED: 1 فشل · ' + pass + ' نجح'); F.done(); process.exit(1); }
  const r = hit.r, body = String(r.body || '');
  ok(r.status === 403, 'طباعة AGR-P-V1 مقفولة ٤٠٣ (مش ٢٠٠)', { status: r.status, body: body.slice(0, 160) });
  ok(/مسودة|الطباعة مقفولة/.test(body), 'الرسالة بتقول إن المستند مسودة والطباعة مقفولة', body.slice(0, 160));
  // التدقيق بيسجل المحاولة
  const aud = F.all("SELECT action FROM audit WHERE action='contract_print_blocked' LIMIT 3");
  ok(aud.length >= 1, 'المحاولة مسجلة في التدقيق (contract_print_blocked)', aud.length);

  console.log('\n' + (fail ? 'FAILED: ' + fail + ' فشل · ' + pass + ' نجح' : 'PASSED: ' + pass + ' فحص'));
  F.done();
  process.exit(fail ? 1 : 0);
})();
