'use strict';
// ============================================================================
// test/retention-audit-legal-not-implemented.test.cjs — RETENTION-AUDIT-LEGAL-NOT-IMPLEMENTED
//   العيب: سياسة الخصوصية بتقول تدقيق ١٢ شهر وإقرارات مستندات ٣٦ شهر، ومفيش تنفيذ ليهم
//   في retention (لا dry/report ولا run) ⇒ البيانات بتفضل أطول من المعلن.
//   الإصلاح: 45f6b8d — auditDue/legalDue + القاعدتين في dry/report/run.
//   الدليل: على bd461d5e بيفشل، على 45f6b8d بيعدي.
// ============================================================================
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } else { pass++; console.log('✓ ' + l); } };
const stmt = { get: () => ({ c: 0, oldest: null }), all: () => [], run: () => ({ changes: 0 }) };
const p = require.resolve('../db');
require.cache[p] = { id: p, filename: p, loaded: true, exports: { db: { prepare: () => stmt, exec: () => {} }, getSettings: () => ({}), setSetting: () => {}, audit: () => {}, noTest: () => '' } };

let R = null, err = null;
try { R = require('../retention'); } catch (e) { err = e; }
ok(!!R, 'RETENTION-AUDIT-LEGAL-NOT-IMPLEMENTED: موديول الاحتفاظ بيتحمّل', err && err.message);
ok(R && typeof R.auditDue === 'function', 'RETENTION-AUDIT-LEGAL-NOT-IMPLEMENTED: قاعدة تدقيق ١٢ شهر موجودة (auditDue)', R && typeof R.auditDue);
ok(R && typeof R.legalDue === 'function', 'RETENTION-AUDIT-LEGAL-NOT-IMPLEMENTED: قاعدة إقرارات ٣٦ شهر موجودة (legalDue)', R && typeof R.legalDue);

let au = null, lg = null, e2 = null;
try { au = R && R.auditDue(); lg = R && R.legalDue(); } catch (e) { e2 = e; }
ok(!e2 && au && au.rule === 'audit_12m', 'RETENTION-AUDIT-LEGAL-NOT-IMPLEMENTED: auditDue بيرجّع القاعدة audit_12m', au && au.rule);
ok(!e2 && lg && lg.rule === 'legal_accept_36m', 'RETENTION-AUDIT-LEGAL-NOT-IMPLEMENTED: legalDue بيرجّع القاعدة legal_accept_36m', lg && lg.rule);
const cut = (d) => Math.round((Date.now() - new Date(d.cutoff).getTime()) / 86400000);
ok(au && Math.abs(cut(au) - 365) <= 2, 'RETENTION-AUDIT-LEGAL-NOT-IMPLEMENTED: حد التدقيق ١٢ شهر (٣٦٥ يوم)', au && au.cutoff);
ok(lg && Math.abs(cut(lg) - 1095) <= 2, 'RETENTION-AUDIT-LEGAL-NOT-IMPLEMENTED: حد الإقرارات ٣٦ شهر (١٠٩٥ يوم)', lg && lg.cutoff);

let d = null, e3 = null;
try { d = R && R.report(); } catch (e) { e3 = e; }
ok(!e3 && d && d.audit_due !== undefined && d.legal_accept_due !== undefined, 'RETENTION-AUDIT-LEGAL-NOT-IMPLEMENTED: تقرير الاحتفاظ بيعرض القاعدتين (audit_due · legal_accept_due)', d && Object.keys(d).slice(0, 10));

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
process.exit(fail ? 1 : 0);
