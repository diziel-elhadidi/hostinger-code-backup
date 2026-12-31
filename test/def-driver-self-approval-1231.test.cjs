// DRIVER-SELF-APPROVAL-1231 (٣١ ديسمبر ٢٠٢٦): سواق صفّه is_test=1 ومعتمد كان بيتحسب «مستني اعتماد»
// لأن فلتر التيست بيخفي صفه عن استعلام drvapprove.rowOf ⇒ /api/me وكل مسار سواق بيرجّع ٤٠٣.
// القاعدة: القراءة الذاتية (صف المتصل نفسه بالكود أو user_id) بتتخطى الفلتر — القوايم والعدّ لأ.
const H = require('./_evharness').boot('driver-self-approval');
const D = H.D, DA = require('../drvapprove');
const ok = H.ok;
const mkUser = (id, party) => { H.ins('users', { id, username: 'u' + id, name: 'u' + id, role: 'driver', party, active: 1, is_test: 0, created_at: '2026-12-31' }); return D.db.prepare('SELECT id,username,role,party,is_test FROM users WHERE id=?').get(id); };
H.ins('drivers', { code: 'QA-DRV-T1', name: 'تيست معتمد', approval: 'معتمد', status: 'نشط', is_test: 1, user_id: 9001 });
H.ins('drivers', { code: 'QA-DRV-T2', name: 'تيست غير معتمد', approval: 'قيد المراجعة', status: 'نشط', is_test: 1, user_id: 9002 });
H.ins('drivers', { code: 'DR-NORM', name: 'سواق عادي', approval: 'معتمد', status: 'نشط', is_test: 0, user_id: 9003 });
const u1 = mkUser(9001, 'QA-DRV-T1'), u2 = mkUser(9002, 'QA-DRV-T2'), u3 = mkUser(9003, 'DR-NORM');
ok(DA.pending(u1) === false, '١) سواق is_test=1 معتمد ⇒ مش مستني اعتماد', DA.rowOf(u1));
ok(DA.pending(u2) === true, '٢) سواق is_test=1 غير معتمد ⇒ لسه مستني اعتماد', DA.rowOf(u2));
ok(DA.pending(u3) === false, '٣) سواق is_test=0 معتمد ⇒ مش مستني اعتماد (مفيش كسر)', DA.rowOf(u3));
ok(DA.pending(null) === true, '٤) من غير مستخدم ⇒ مستني (زي الأول)');
const rows = D.db.prepare('SELECT code FROM drivers').all().map((r) => r.code);
ok(!rows.includes('QA-DRV-T1') && !rows.includes('QA-DRV-T2'), '٥) الفلتر العام لسه شغال: القوايم مش بترجّع صفوف التيست', rows);
H.done();
