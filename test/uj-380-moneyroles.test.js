'use strict';
// test/uj-380-moneyroles.test.js — بند ٣٨٠: دور «مراجع» — يقرأ كل الماليات، وممنوع من الكتابة.
//   node test/uj-380-moneyroles.test.js
require('./_harness').prepare('moneyroles380');
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
const MR = require('../moneyroles');
let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (c) console.log('✓ ' + l); else { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

const rev = { username: 'rev-test', role: 'reviewer', name: 'مراجع' };

// --- ١) القراءة مسموحة على الستة كيانات مالية ---
for (const e of MR.MONEY_ENTITIES) ok(MR.reviewerSee(e, rev) === true, 'المراجع يقرأ ' + e);
ok(MR.MONEY_ENTITIES.length >= 6, 'الستة كيانات المالية معرّفة', MR.MONEY_ENTITIES);

// --- ٢) الكتابة ممنوعة في السيرفر ---
const SRV = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
ok(/reviewer_money_write_denied/.test(SRV), 'server.js بيسجل ويمنع كتابة المراجع على الماليات');
ok(/if \(_revMoney && method !== 'GET'\)/.test(SRV), 'المنع على غير GET بس (القراءة تعدي)');
ok(/throw forbid\('حساب المراجع المستقل: قراءة الماليات مسموحة، والكتابة ممنوعة'\)/.test(SRV), 'رسالة المنع واضحة');
ok(!/حساب المراجع المستقل ليس لديه وصول إلى الكيانات المالية/.test(SRV), 'منع القراءة القديم اتشال');
// TEST-EDIT-CITES-DECISION: الفحص ده كان بيقيس نص السطر القديم. H12 (65c87cab + df5c3e76)
// غيّر السطر لـRL.gateRole(u) — والسلوك للمراجع زي ما هو. فبنقيس السلوك مش النص.
const RL = require('../roles');
ok(RL.gateRole(rev) === 'reviewer', 'المراجع بيعدي بوابة القراءة بدوره (reviewer) مش بدور محوَّل', RL.gateRole(rev));
const _lead = { username: 'lead-x', role: 'sales', role_full: 'ops_mgr', lead: true, name: 'مدير قسم' };
ok(RL.gateRole(_lead, true) === 'ops_mgr' && RL.gateRole(_lead, false) === 'sales', 'مدير القسم: دوره الكامل لما المفتاح شغال، ودوره التشغيلي لما مقفول', [RL.gateRole(_lead, true), RL.gateRole(_lead, false)]);
ok(/def\.read\.includes\(RL\.gateRole\(u\)\)/.test(SRV), 'server.js بيحكم بالدور من gateRole (مش u.role مباشرة)');
ok(/_revMoney/.test(SRV) && /method !== 'GET'/.test(SRV), 'استثناء المراجع للقراءة لسه موجود في نفس الحارس');
ok(/if \(method !== 'GET' && !\(def\.create \|\| \[\]\)\.includes\(u\.role\)/.test(SRV), 'قوايم create/update لسه هي اللي بتمنع الكتابة (مفيش استثناء للمراجع)');

// --- ٣) الكيانات غير المالية زي ما هي ---
ok(MR.reviewerSee('trucks', rev) === true, 'المراجع بيقرأ الكيانات العادية');
ok(MR.blocksReviewer('ledger') === true && MR.blocksReviewer('trucks') === false, 'blocksReviewer بتفرّق بين المالي والعادي');

console.log(fails ? '\nFAILED uj-380-moneyroles — ' + fails + '/' + checks : '\nOK uj-380-moneyroles — ' + checks + '/' + checks + ' فحص: المراجع يقرأ كل الماليات وممنوع من الكتابة');
process.exit(fails ? 1 : 0);
