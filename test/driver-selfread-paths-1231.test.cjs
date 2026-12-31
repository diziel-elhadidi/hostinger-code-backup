// DRIVER-SELFREAD-PATHS-1231 (٣١ ديسمبر ٢٠٢٦): مسارات السواق (النقط · المراحل · التدريب) كانت بتقع
// «السائق المرتبط بالحساب غير موجود» لأن صف السواق is_test=1 وفلتر التيست بيخفيه عن استعلام صف المتصل.
// القاعدة: القراءة الذاتية بس (user_id بتاع المتصل) بتتخطى الفلتر. القوايم والعدّ تفضل مفلترة.
const H = require('./_evharness').boot('driver-selfread');
const D = H.D;
const DRV = require('../driver'), TRN = require('../drvtraining');
const ok = H.ok;
H.ins('drivers', { code: 'QA-SR-1', name: 'سواق تيست', approval: 'معتمد', status: 'نشط', is_test: 1, user_id: 9101 });
H.ins('drivers', { code: 'DR-SR-2', name: 'سواق عادي', approval: 'معتمد', status: 'نشط', is_test: 0, user_id: 9102 });
H.ins('users', { id: 9101, username: 'qa9101', name: 'qa9101', role: 'driver', party: 'QA-SR-1', active: 1, is_test: 0, created_at: '2026-12-31' });
H.ins('users', { id: 9102, username: 'qa9102', name: 'qa9102', role: 'driver', party: 'DR-SR-2', active: 1, is_test: 0, created_at: '2026-12-31' });
const u1 = D.db.prepare('SELECT * FROM users WHERE id=9101').get();
const u2 = D.db.prepare('SELECT * FROM users WHERE id=9102').get();
const md = DRV.myDriver;
ok(!!(md && md(u1) === 'QA-SR-1'), '١) صف سواق is_test=1: myDriver بيرجّع الكود (كان null)', md && md(u1));
ok(!!(md && md(u2) === 'DR-SR-2'), '٢) السواق العادي مش متأثر', md && md(u2));
ok(TRN.driverOf(u1) && TRN.driverOf(u1).code === 'QA-SR-1', '٣) drvtraining.driverOf للسواق is_test=1 بيرجّع الصف', TRN.driverOf(u1));
const list = D.db.prepare('SELECT code FROM drivers').all().map((r) => r.code);
ok(!list.includes('QA-SR-1'), '٤) الفلتر العام شغال: القوايم مش بترجّع صفوف التيست', list);
ok(!!(md && md({ id: 9101, role: 'client' }) === null), '٥) غير السواق مش بياخد صف سواق', null);
H.done();
