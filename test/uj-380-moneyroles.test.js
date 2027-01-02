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
// ٢٢ ديسمبر ٢٠٢٦: الفحص بقى سلوكي — بنحسب شرط بوابة الكيان نفسه (server.js:4046) بدل ما نطابق نصه.
// مطابقة النص كانت بتفشل أول ما السطر يتحسّن (u.role → RL.gateRole(u) + شرط role_full)، من غير أي عيب في السلوك.
// المرجع: df5c3e76 (H12) — اللي غيّر السطر لـ`RL.gateRole(u)` وزوّد شرط role_full، فبقى النص القديم مش مطابق.
const M = require('../meta'), RL = require('../roles'), P = require('../perms');
const gateForbids = (u, e, method) => {
  const def = M.entities[e]; if (!def) return true;
  const revMoney = u.role === 'reviewer' && MR.blocksReviewer(e);
  return !def.read.includes(RL.gateRole(u)) && !revMoney && !(method === 'GET' && RL.gateOn() && P.can(u, e, 'view'));
};
for (const e of MR.MONEY_ENTITIES) ok(gateForbids(rev, e, 'GET') === false, 'المراجع بيقرأ ' + e + ' من بوابة الكيان نفسها');
for (const r of ['driver', 'sales', 'operations']) ok(gateForbids({ username: r, role: r }, 'ledger', 'GET') === true, r + ' ممنوع من ledger');
ok(MR.MONEY_ENTITIES.every((e) => MR.blocksReviewer(e) === true), 'كل كيان في MONEY_ENTITIES متغطي بـblocksReviewer (الفقدان الصامت)');
// ٢ يناير ٢٠٢٧: الحماية اتنقلت من «قوايم create/update لكل كيان» لباب واحد على كل غير-GET
//   (server.js:2779) — أوسع من الأول، مش أضيق: المراجع ممنوع من أي تعديل مهما كان الكيان.
ok(/if \(method !== 'GET' && p\[0\] !== 'logout' && \(u\.role === 'reviewer' \|\| _playReview\)\)/.test(SRV)
  && /حساب مراجعة للقراءة فقط — ممنوع أي تعديل/.test(SRV), 'المراجع ممنوع من أي تعديل (باب واحد على كل غير-GET، مش قايمة كيانات)');

// --- ٣) الكيانات غير المالية زي ما هي ---
ok(MR.reviewerSee('trucks', rev) === true, 'المراجع بيقرأ الكيانات العادية');
ok(MR.blocksReviewer('ledger') === true && MR.blocksReviewer('trucks') === false, 'blocksReviewer بتفرّق بين المالي والعادي');

console.log(fails ? '\nFAILED uj-380-moneyroles — ' + fails + '/' + checks : '\nOK uj-380-moneyroles — ' + checks + '/' + checks + ' فحص: المراجع يقرأ كل الماليات وممنوع من الكتابة');
process.exit(fails ? 1 : 0);
