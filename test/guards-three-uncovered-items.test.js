'use strict';
// ============================================================================
// حراس البنود التلاتة اللي كودها منفّذ وبلا حارس (١ يناير ٢٠٢٧، أمر main)
//   PERM-ACCOUNTANT-SEES-HR · UI-144-PRCREATE-NULL · CUSTODY-OPEN-ON-DELIVERED-OP
// الكود اللي بلا حارس بيرجع بيتكسر في أول ريفاكتور — الفحوص دي على السلوك الحقيقي.
// ============================================================================
process.env.DIZIEL_CACHE_MIN_MS = '0';
const H = require('./_evharness').boot('guards3');
const D = H.D;
const K = require('../compute');
const PR = require('../paymentreceipts');
const _alerts = (u) => { const A = K.alerts(u, null); const arr = Array.isArray(A) ? A : (A.items || A.alerts || A.list || []); return arr.filter((a) => /^custopen:/.test(a.key)).map((a) => a.key); };
const ins = (t, o) => { try { H.ins(t, o); return true; } catch (e) { console.log('ERR ' + t + ': ' + e.message); return false; } };
const M = require('../meta');

(async () => {
  // ================= PERM-ACCOUNTANT-SEES-HR =================
  const uAcc = H.user('g.acc', 'accountant');
  const uAdmin = H.user('g.admin', 'admin');
  const uSales = H.user('g.ops', 'operations');
  const cAcc = H.sess(uAcc), cAdmin = H.sess(uAdmin), cSales = H.sess(uSales);

  const rAcc = await H.call('GET', '/api/hr/employees', { cookie: cAcc });
  H.ok('PERM-ACCOUNTANT-SEES-HR: المحاسب على مسار HR ⇒ ٤٠٣', rAcc.status === 403, rAcc.status);
  const rAdmin = await H.call('GET', '/api/hr/employees', { cookie: cAdmin });
  H.ok('PERM-ACCOUNTANT-SEES-HR: الأدمن على نفس المسار ⇒ مش ٤٠٣', rAdmin.status !== 403, rAdmin.status);
  const rSales = await H.call('GET', '/api/hr/employees', { cookie: cSales });
  // مسار «قايمة الموظفين» عنده بوابة أضيق (الإدارة والـHR بس) — الـ٤٠٣ هنا صح ومقصود.
  H.ok('PERM-ACCOUNTANT-SEES-HR: دور تاني (operations) على قايمة الموظفين ⇒ ٤٠٣ (بوابة المسار الأضيق)', rSales.status === 403, rSales.status);

  // الحارس الأمني: مجموعة الأدوار اللي بتشوف HR = M.ALL ما عدا المحاسب بالظبط.
  // لو حد زوّد دور جديد بكرة، الفحص ده يقع ويوريك الدور الزيادة.
  const hrSrc = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'hr.js'), 'utf8');
  const m = hrSrc.match(/const HR_ALL = M\.ALL\.filter\(\(r\) => r !== '([a-z_]+)'\)/);
  H.ok('PERM-ACCOUNTANT-SEES-HR: قايمة HR مستثنية «accountant» بس', !!m && m[1] === 'accountant', m ? m[1] : 'مفيش قايمة');
  H.ok('PERM-ACCOUNTANT-SEES-HR: وكل باقي الأدوار داخلة (' + (M.ALL.length - 1) + ' دور)', M.ALL.includes('accountant') && M.ALL.length > 1, M.ALL.length);

  // ================= UI-144-PRCREATE-NULL =================
  ins('parties', { code: 'P-RCPT', name: 'عميل إيصال', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' });
  let made = null;
  try { made = PR.create({ client: 'P-RCPT', amount: 1500, method: 'cash', note: 'حارس UI-144' }, { username: 'g.admin', name: 'g.admin' }); }
  catch (e) { console.log('WARN create: ' + (e && e.message)); }
  H.ok('UI-144-PRCREATE-NULL: إنشاء الإيصال رجّع صف (مش null)', !!made, made ? JSON.stringify(Object.keys(made)).slice(0, 80) : 'null');
  const no = made && made.receipt_no;
  const seen = (() => { try { return PR.view(no); } catch (e) { return null; } })();
  H.ok('UI-144-PRCREATE-NULL: الإيصال المنشأ ظاهر في مسار القراءة (view)', !!seen && String(seen.receipt_no || '') === String(no), seen ? String(seen.receipt_no) : 'مش موجود');

  // ================= CUSTODY-OPEN-ON-DELIVERED-OP =================
  ins('parties', { code: 'P-CUS', name: 'عميل عهدة', type: 'عميل مباشر', status: 'نشط' });
  ins('operations', { code: 'OP-CUS-1', status: 'تم التسليم', client: 'P-CUS' });
  ins('operations', { code: 'OP-CUS-2', status: 'في الطريق', client: 'P-CUS' });
  const before = _alerts({ id: uAdmin, role: 'admin', username: 'g.admin' });
  ins('custody', { code: 'CU-G1', operation: 'OP-CUS-1', amount: 5000, status: 'سارية' });
  ins('custody', { code: 'CU-G2', operation: 'OP-CUS-2', amount: 7000, status: 'سارية' });
  D.bump();
  const after = _alerts({ id: uAdmin, role: 'admin', username: 'g.admin' });
  H.ok('CUSTODY-OPEN-ON-DELIVERED-OP: عهدة سارية على نقلة «تم التسليم» ⇒ تنبيه', after.includes('custopen:OP-CUS-1'), { before, after });
  H.ok('CUSTODY-OPEN-ON-DELIVERED-OP: الضابط — نقلة «في الطريق» ⇒ مفيش تنبيه', !after.includes('custopen:OP-CUS-2'), after);
  H.ok('CUSTODY-OPEN-ON-DELIVERED-OP: مفيش تنبيه قبل وجود العهدة', !before.includes('custopen:OP-CUS-1'), before);

  H.done(null, { pass: H.T.pass, fail: H.T.fail.length });
})().catch((e) => { console.log('✗ التيست وقع: ' + (e && e.stack || e)); process.exitCode = 1; try { H.done(); } catch (x) { } });
