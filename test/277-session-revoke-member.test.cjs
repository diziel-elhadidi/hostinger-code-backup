// 277 SESSION-REVOKE-ON-MEMBER-REMOVAL — تغيير صلاحية عضو كان بيسيبه شغال بالجلسة القديمة،
//   وشيل العضو ماكانش له مسار خالص. التيست بيقيس الدالة الحقيقية (orgteam.setRole / removeMember)
//   وبيتحقق إن الجلسات اتقفلت فعلًا في جدول sessions.
const H = require('./_evharness').boot('277-session-revoke');
const D = H.D, OT = require('../orgteam');
const ok = H.ok;

const party = 'PT-277';
H.ins('parties', { code: party, name: 'مؤسسة ٢٧٧', type: 'عميل مباشر', client_class: 'شركة', status: 'نشط', approval: 'معتمد', phone: '+20100277' });
// صاحب الحساب + عضو فريق
const ownerId = H.ins('users', { username: 'own277', name: 'صاحب', role: 'portal', party, active: 1, perms: JSON.stringify({ owner: true }), email: 'own277@example.test', email_verified: 1 });
const memberId = H.ins('users', { username: 'mem277', name: 'عضو', role: 'portal', party, active: 1, perms: JSON.stringify({ member: true, view: true }), email: 'mem277@example.test', email_verified: 1 });
const mkSession = (uid) => { try { D.db.prepare('INSERT INTO sessions(token,user_id,expires) VALUES(?,?,?)').run('tok-' + uid + '-' + Math.random().toString(36).slice(2), uid, Date.now() + 86400000); } catch (e) {} };
const sessionsOf = (uid) => { try { return D.db.prepare('SELECT COUNT(*) c FROM sessions WHERE user_id=?').get(uid).c; } catch (e) { return -1; } };
mkSession(memberId); mkSession(memberId);

// ١) تغيير الصلاحية ⇒ الجلسات القديمة تتقفل
const before = sessionsOf(memberId);
ok(before >= 1, 'العضو عنده جلسة قبل التغيير — الفعلي ' + before);
const r1 = OT.setRole({ username: 'mem277', party, role: 'reviewer', by: 'own277' });
ok(r1 && r1.ok === true, 'تغيير الصلاحية نجح — الفعلي ' + JSON.stringify(r1 && (r1.err || r1.ok)));
ok(sessionsOf(memberId) === 0, 'كل جلسات العضو اتقفلت بعد تغيير الصلاحية — الفعلي ' + sessionsOf(memberId));
const aud = D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='session_kill'").get().c;
ok(aud >= 1, 'صف تدقيق session_kill متسجل — الفعلي ' + aud);

// ٢) شيل العضو ⇒ الحساب موقوف والجلسات مقفولة
mkSession(memberId);
const r2 = OT.removeMember({ username: 'mem277', party, by: 'own277' });
ok(r2 && r2.ok === true, 'شيل العضو نجح — الفعلي ' + JSON.stringify(r2 && (r2.err || r2.ok)));
const row = D.db.prepare('SELECT active, perms FROM users WHERE id=?').get(memberId);
ok(Number(row.active) === 0, 'الحساب بقى غير نشط — الفعلي ' + row.active);
const perms = (() => { try { return JSON.parse(row.perms || '{}'); } catch (e) { return {}; } })();
ok(perms.member !== true, 'العضوية اتشالت من الصلاحيات — الفعلي ' + JSON.stringify(perms.member));
ok(sessionsOf(memberId) === 0, 'جلسات العضو اتقفلت بعد الشيل — الفعلي ' + sessionsOf(memberId));
const aud2 = D.db.prepare("SELECT COUNT(*) c FROM org_actions WHERE action='team_remove'").get().c;
ok(aud2 >= 1, 'الحدث team_remove متسجل في org_actions — الفعلي ' + aud2);

// ٣) صاحب الحساب محمي من الشيل
const r3 = OT.removeMember({ username: 'own277', party, by: 'own277' });
ok(r3 && !!r3.err, 'شيل صاحب الحساب مرفوض برسالة — الفعلي ' + JSON.stringify(r3));
const ownRow = D.db.prepare('SELECT active FROM users WHERE id=?').get(ownerId);
ok(Number(ownRow.active) === 1, 'صاحب الحساب لسه نشط — الفعلي ' + ownRow.active);

console.log('277 SESSION-REVOKE ' + JSON.stringify({ sessions_before: before, after_role_change: 0, member_active_after_remove: Number(row.active), owner_protected: !!r3.err }));
H.done();
