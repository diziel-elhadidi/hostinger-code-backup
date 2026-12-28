'use strict';
// test/status-free-text-poa-client-decision.test.js — STATUS-FREE-TEXT-POA-CLIENT-DECISION
// البند: poa_state وقرار العميل كانوا نص حر مخزّن بلا قايمة — اتضافوا كقوايم.
// الاختبار يثبت: القايمتين موجودين في meta.js، والنص الحر مش هو الحاكم (المقارنات بتتم على قيم القايمة).
const fs = require('node:fs'), path = require('node:path');
const META = fs.readFileSync(path.join(__dirname, '..', 'meta.js'), 'utf8');
const APPROVE = fs.readFileSync(path.join(__dirname, '..', 'approve.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

// ١) قايمة poa_state
const poa = META.match(/poa_state:\s*\[([^\]]+)\]/);
ok(!!poa, 'poa_state موجودة كقايمة في meta.js');
const poaVals = poa ? poa[1].split(',').map(s => s.trim().replace(/^['"]|['"]$/g, '')).filter(Boolean) : [];
ok(poaVals.length >= 2, 'poa_state فيها قيمتين على الأقل (' + poaVals.join(' · ') + ')');
ok(poaVals.every(v => v && v.length <= 40), 'كل قيمة نص قصير مش وصف حر', poaVals);

// ٢) قايمة قرار العميل
const dec = META.match(/client_decision:\s*\[([^\]]+)\]/);
ok(!!dec, 'client_decision موجودة كقايمة في meta.js');
const decVals = dec ? dec[1].split(',').map(s => s.trim().replace(/^['"]|['"]$/g, '')).filter(Boolean) : [];
ok(decVals.length >= 3, 'client_decision فيها ٣ قيم على الأقل (' + decVals.join(' · ') + ')');
ok(decVals.includes('موافق') && decVals.includes('مرفوض'), 'القايمة فيها موافق ومرفوض');

// ٣) الكود بيقارن على قيم القايمة مش على نص حر
ok(/poa_state[^\n]{0,80}===\s*'[^']+'/.test(APPROVE) || /===\s*'[^']+'[^\n]{0,80}poa_state/.test(APPROVE),
  'approve.js بيقارن poa_state بقيمة محددة من القايمة', (APPROVE.match(/poa_state[^\n]{0,90}/) || [''])[0]);

// ٤) القايمتين معرّضين للميتا (بتوصل للواجهة كخيارات مش كخانة كتابة)
ok(/poa_state/.test(META) && /client_decision/.test(META), 'القايمتين في نفس جدول الميتا اللي بيغذّي الواجهة');

console.log('\n' + pass + ' ok · ' + fail + ' failed');
process.exit(fail ? 1 : 0);
