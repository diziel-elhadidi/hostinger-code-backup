'use strict';
// RETENTION-AUDIT-LEGAL-NOT-IMPLEMENTED: تقرير الاحتفاظ الليلي لازم يعدّ سجل التدقيق (١٢ شهر) والإقرارات (٣٦ شهر)
const N = require('./_named')('RETENTION-AUDIT-LEGAL-NOT-IMPLEMENTED');
const D = N.boot();
const iso = (days) => new Date(Date.now() - days * 86400000).toISOString();
D.db.prepare('INSERT INTO audit(at,user,action,entity,code,detail) VALUES(?,?,?,?,?,?)').run(iso(400), 'system', 'old_row', 'test', '', '{}');
D.db.prepare('INSERT INTO legal_accept(user_id,username,doc_id,kind,version,at) VALUES(?,?,?,?,?,?)').run(1, 'u_old', 'd1', 'terms', 'v1', iso(1100));
const r = N.req('retention').report();
N.ok(r && r.audit_due === 1, 'صف تدقيق عمره ١٣ شهر محسوب مستحق', 'audit_due=' + (r && r.audit_due));
N.ok(r && r.legal_accept_due === 1, 'إقرار عمره ٣٦+ شهر محسوب مستحق', 'legal_accept_due=' + (r && r.legal_accept_due));
N.done();
