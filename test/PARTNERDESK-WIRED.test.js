'use strict';
// ============================================================================
// PARTNERDESK-WIRED.test.js — مساحة إدارة المالك والوكيل: متوصّلة ولا لأ؟
//   الشك في الجرد: partnerdesk.js «شاشة تفاوض عمولة كاملة مش متاحة».
//   الموديول مبني ومختبر (test/partnerdesk.test.js بيقيس العزل نفسه)، والناقص كان سطر التوصيل.
//   الفحص ده: (١) السطر موجود في server.js وقبل بوابة البوابة وقبل وكيل ديزل،
//             (٢) الراوت بيمسك المسارين بتوعه ومش بيسرق مسار تاني.
//   التشغيل: node test/PARTNERDESK-WIRED.test.js
// ============================================================================
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const t = (n, ok, x) => { ok ? (pass++, console.log('✓ ' + n)) : (fail++, console.log('✗ ' + n + (x !== undefined ? ' — ' + String(x).slice(0, 200) : ''))); };

const srv = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
const iPD = srv.indexOf("require('./partnerdesk').route(ctx)");
const iPT = srv.indexOf('if (await PT.route(ctx)) return;');
const iAG = srv.indexOf('if (await AG.route(ctx)) return;');
t('١) server.js بينادي partnerdesk.route', iPD > -1);
t('٢) قبل بوابة البوابة (portal/manage ميتسرقش)', iPD > -1 && iPT > -1 && iPD < iPT, { pd: iPD, pt: iPT });
t('٣) قبل وكيل ديزل (agent/manage ميتسرقش)', iPD > -1 && iAG > -1 && iPD < iAG, { pd: iPD, ag: iAG });

const PD = require(path.join(ROOT, 'partnerdesk'));
const mkCtx = (p, method, u) => ({ p, method, u, send: () => {}, forbid: (m) => { const e = new Error(m || 'forbidden'); e.status = 403; throw e; } });
const took = async (p, method, u) => { try { return await PD.route(mkCtx(p, method, u)); } catch (e) { return e && e.status === 403 ? 'forbid' : 'throw:' + e.message; } };

(async () => {
  t('٤) مسار تاني بيعدّي (مش بيسرق الراوت)', (await took(['offers', 'x'], 'GET', { role: 'admin' })) === false);
  t('٥) من غير مستخدم مابيمسكش حاجة', (await took(['portal', 'manage'], 'GET', null)) === false);
  t('٦) /api/portal/manage متمسوك (وبيرفض غير حساب البوابة)', (await took(['portal', 'manage'], 'GET', { role: 'admin', username: 'x' })) === 'forbid');
  t('٧) /api/agent/manage متمسوك (وبيرفض غير الوكيل)', (await took(['agent', 'manage'], 'GET', { role: 'operations', username: 'x' })) === 'forbid');
  t('٨) الشاشتين موجودتين في الموديول', typeof PD.ownerDesk === 'function' && typeof PD.agentDesk === 'function');
  console.log('\nPARTNERDESK-WIRED: ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})();
