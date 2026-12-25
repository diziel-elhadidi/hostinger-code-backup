'use strict';
// RETENTION-AUDIT-LEGAL-NOT-IMPLEMENTED — سياسة الخصوصية بتقول: سجلات التدقيق ١٢ شهر، وإقرارات المستندات
// القانونية ٣٦ شهر. مفيش تنفيذ للقاعدتين في أي مكان (لا dry ولا report ولا run) ⇒ بيانات بتفضل أطول من المعلن.
require('./_harness').prepare('retaudit');
const D = require('../db');
const db = D.db;
// الفيكستشر محتاج جدول legal_accept — البوت بياخد تعريفات الكيانات بس، فبنطبّق المخطط الكامل (IF NOT EXISTS).
require('../schemaboot').applyOn(db);
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('ok ' + l); } };
const iso = (msAgo) => new Date(Date.now() - msAgo).toISOString();
const DAY = 86400000;

// فيكسشر: صف تدقيق قديم (١٣ شهر) وحديث، وإقرار قانوني قديم (٣٧ شهر) وحديث
db.prepare('INSERT INTO audit(at,user,action,entity,code,detail) VALUES(?,?,?,?,?,?)').run(iso(400 * DAY), 'system', 'old_row', 'test', '', '{}');
db.prepare('INSERT INTO audit(at,user,action,entity,code,detail) VALUES(?,?,?,?,?,?)').run(iso(10 * DAY), 'system', 'new_row', 'test', '', '{}');
db.prepare('INSERT INTO legal_accept(user_id,username,doc_id,kind,version,at) VALUES(?,?,?,?,?,?)').run(1, 'u_old', 'd1', 'terms', 'v1', iso(1100 * DAY));
db.prepare('INSERT INTO legal_accept(user_id,username,doc_id,kind,version,at) VALUES(?,?,?,?,?,?)').run(2, 'u_new', 'd1', 'terms', 'v1', iso(30 * DAY));

const R = require('../retention');

// ١) القاعدتين موجودين ومصدّرين
ok(typeof R.auditDue === 'function', 'RETENTION-AUDIT-LEGAL-NOT-IMPLEMENTED: auditDue موجودة ومصدّرة');
ok(typeof R.legalDue === 'function', 'RETENTION-AUDIT-LEGAL-NOT-IMPLEMENTED: legalDue موجودة ومصدّرة');

// ٢) المدد صح: التدقيق ١٢ شهر، الإقرارات ٣٦ شهر
const au = R.auditDue(), lg = R.legalDue();
ok(au.rule === 'audit_12m' && lg.rule === 'legal_accept_36m', 'RETENTION-AUDIT-LEGAL-NOT-IMPLEMENTED: أسماء القواعد مطابقة للسياسة', { au: au.rule, lg: lg.rule });
ok(au.due === 1, 'RETENTION-AUDIT-LEGAL-NOT-IMPLEMENTED: صف تدقيق ١٣ شهر بيتحسب مستحق (واحد بس)', au);
ok(lg.due === 1, 'RETENTION-AUDIT-LEGAL-NOT-IMPLEMENTED: إقرار ٣٧ شهر بيتحسب مستحق (واحد بس)', lg);

// ٣) الحدود مش بتلمس الأحدث: القطع محسوب من المدد المعلنة
const cutoffDays = (c) => Math.round((Date.now() - Date.parse(c)) / DAY);
ok(Math.abs(cutoffDays(au.cutoff) - 365) <= 1, 'RETENTION-AUDIT-LEGAL-NOT-IMPLEMENTED: قطع التدقيق ٣٦٥ يوم', cutoffDays(au.cutoff));
ok(Math.abs(cutoffDays(lg.cutoff) - 1095) <= 1, 'RETENTION-AUDIT-LEGAL-NOT-IMPLEMENTED: قطع الإقرارات ١٠٩٥ يوم', cutoffDays(lg.cutoff));

// ٤) الحذف الفعلي بيحصل في run() بس — وrun مقفولة على المسار اليدوي المعتمد
const src = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'retention.js'), 'utf8');
ok(/DELETE FROM audit WHERE at < \?/.test(src) && /DELETE FROM legal_accept WHERE at < \?/.test(src), 'RETENTION-AUDIT-LEGAL-NOT-IMPLEMENTED: الحذف موجود في run() بالقاعدتين');
ok(/retentiongate/.test(src) && /manualAllowed/.test(src), 'RETENTION-AUDIT-LEGAL-NOT-IMPLEMENTED: run() لسه مقفولة على تصريح يدوي (مفيش حذف تلقائي)');
ok(/retention_audit_purge/.test(src) && /retention_legal_purge/.test(src), 'RETENTION-AUDIT-LEGAL-NOT-IMPLEMENTED: كل حذف بيتسجل في التدقيق باسم قاعدته');

// ٥) تقرير الليل بقى فيه الأرقام (كان ناقصها)
ok(/audit_due/.test(src) && /legal_accept_due/.test(src), 'RETENTION-AUDIT-LEGAL-NOT-IMPLEMENTED: تقرير الليل بيطبع العدّادات');

console.log('\nretention-audit-legal: ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
