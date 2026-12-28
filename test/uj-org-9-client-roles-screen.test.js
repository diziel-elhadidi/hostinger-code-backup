'use strict';
// UJ-ORG-9 — أدوار العميل: مراجعة وتأكيد على الشاشة (قايمة أدوار · صلاحيات كل دور · تأكيد بيتسجل).
const fs = require('node:fs'), path = require('node:path');
const { D, ok, done } = require('./_g3bdb');
const CO = require('../clientorg');
const ROOT = path.join(__dirname, '..');
CO.ensure();

// ٠) الشاشة والمسار موجودين
const portal = fs.readFileSync(path.join(ROOT, 'portal.js'), 'utf8');
const app = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
ok(/p\[1\] === 'org' && p\[2\] === 'roles'/.test(portal), 'مسار السيرفر /portal/org/roles موجود');
ok(/portal\/org\/roles\/confirm/.test(portal), 'مسار التأكيد POST /portal/org/roles/confirm موجود');
ok(/portal\/org\/roles/.test(app) && /أدوار فريقك/.test(app), 'الشاشة بتعرض قسم «أدوار فريقك» على #/roles', 'app.js: مفيش قسم الأدوار');

// ١) القايمة والصلاحيات
D.db.prepare("INSERT INTO parties(code,name,type,phone,approval,status,created_at) VALUES(?,?,?,?,?,?,?)").run('CD-G3BORG', 'شركة عميل', 'شركة نقل', '01000000571', 'معتمد', 'نشط', D.now());
D.db.prepare("INSERT INTO users(username,name,role,party,active,created_at) VALUES(?,?,?,?,1,?)").run('org-u1', 'منال', 'portal', 'CD-G3BORG', D.now());
D.db.prepare("INSERT INTO users(username,name,role,party,active,created_at) VALUES(?,?,?,?,1,?)").run('org-u2', 'أحمد', 'portal', 'CD-G3BORG', D.now());
D.db.prepare("INSERT INTO project_members(project,username,member_name,role,perms,active,created_at) VALUES(?,?,?,?,?,?,?)").run('PRJ-1', 'org-u1', 'منال', 'manager', 'request,track,approve', 'نعم', D.now());
D.db.prepare("INSERT INTO project_members(project,username,member_name,role,perms,active,created_at) VALUES(?,?,?,?,?,?,?)").run('PRJ-1', 'org-u2', 'أحمد', 'member', 'request,track', 'نعم', D.now());

const v = CO.view('CD-G3BORG');
ok(Array.isArray(v.roles) && v.roles.length >= 2, 'الشاشة بترجع أدوار الفريق', v.roles && v.roles.map((r) => r.role));
const mgr = v.roles.find((r) => r.role === 'manager');
ok(!!mgr && mgr.role_label === 'مدير', 'الدور له اسم مقروء عربي', mgr && mgr.role_label);
ok(mgr && mgr.permissions.some((p) => p.key === 'approve' && p.label === 'الموافقة على الشحنة'), 'صلاحيات الدور معروضة بأسمائها', mgr && mgr.permissions);
ok(mgr && mgr.members.includes('منال'), 'أعضاء الدور معروضين', mgr && mgr.members);
ok(v.ack === null && v.ack_current === false, 'قبل التأكيد: مفيش إقرار على النسخة الحالية', v.ack);

// ٢) التأكيد بيتسجل
const r1 = CO.confirm('CD-G3BORG', { username: 'org-u1' }, v.version);
ok(r1 && r1.ok === true && r1.version === v.version, 'التأكيد اتحفظ بنسخته', r1);
const after = CO.view('CD-G3BORG');
ok(after.ack && after.ack.by_user === 'org-u1' && after.ack_current === true, 'الإقرار ظاهر على الشاشة بعد التأكيد', after.ack);
const aud = D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='client_org_roles_confirm'").get().c;
ok(aud >= 1, 'التأكيد اتسجل في التدقيق', aud);
const r2 = CO.confirm('CD-G3BORG', { username: 'org-u1' }, v.version);
ok(r2.repeat === true, 'إعادة التأكيد على نفس النسخة مش بتعمل صف جديد', r2);
ok(D.db.prepare('SELECT COUNT(*) c FROM client_org_ack WHERE party=?').get('CD-G3BORG').c === 1, 'صف إقرار واحد بس للنسخة');
done('uj-org-9');
