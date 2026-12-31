'use strict';
// DOC-ACCESS-FK-DANGLING (٣١ ديسمبر ٢٠٢٦): document_access_requests.attachment_id مرجعه attachments(id)
// بلا ON DELETE CASCADE، والحذف بيحصل في ٨ أماكن مفيش واحد بينضّف الطلبات ⇒ صفوف يتيمة في برود.
// القرار (main): الصف يفضل أثر — revoked بسبب attachment_deleted، مش حذف.
// الشرط المقيس: مفيش طلب pending/approved بيشاور على مرفق مش موجود، بعد أي حذف.
const H = require('./_evharness').boot('docacl-fk');
const D = H.D;
let pass = 0, fail = 0;
const ok = (c, label, extra) => { if (c) { pass++; console.log('✓ ' + label); } else { fail++; console.log('✗ ' + label + (extra ? ' — ' + JSON.stringify(extra) : '')); } };

const now = D.now();
H.ins('parties', { code: 'CD-FK', name: 'عميل', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' });
H.ins('offers', { code: 'OF-FK', client: 'CD-FK', status: 'تم الاتفاق', approval: 'معتمد', date: '2026-12-01' });
H.ins('operations', { code: 'OP-FK', offer: 'OF-FK', status: 'تم التسليم', approval: 'معتمد', start_date: '2026-12-02', created_at: now });
const OPID = Number(D.db.prepare("SELECT id FROM operations WHERE code='OP-FK'").get().id);
const UID = H.user('u-fk-client', 'client', {});
const att = (code) => Number(D.db.prepare("INSERT INTO attachments(entity,ref_code,kind,name,mime,size,stored,created_at) VALUES('operations',?,?,?,?,?,?,?)").run('OP-FK', 'رخصة نقل ' + code, 'lic.jpg', 'image/jpeg', 10, 'x-' + code + '.jpg', now).lastInsertRowid);
const req = (attId, st) => Number(D.db.prepare("INSERT INTO document_access_requests(operation_id,attachment_id,doc_kind,requester_id,requester_role,reason,status) VALUES(?,?,?,?,'client','محتاج الرخصة',?)").run(OPID, attId, 'رخصة نقل', UID, st).lastInsertRowid);

const a1 = att('OP-FK1'), r1 = req(a1, 'pending');
const a2 = att('OP-FK2'), r2 = req(a2, 'approved');

const orphans = () => Number(D.db.prepare("SELECT COUNT(*) c FROM document_access_requests r LEFT JOIN attachments a ON a.id=r.attachment_id WHERE a.id IS NULL AND r.status IN ('pending','approved')").get().c);

// ١) قبل الحذف: طلب فعّال على مرفق موجود
ok(orphans() === 0, 'قبل أي حذف: صفر طلب فعّال على مرفق مش موجود');

// ٢) الحذف الموحّد بيقفل الطلب المعلّق
const n = D.deleteAttachment(a1);
ok(n === 1, 'deleteAttachment شال المرفق', n);
// القيد المقيس: الـFK على القاعدة مفعّل، فالصف اللي بيشاور على مرفق محذوف مستحيل يفضل.
// الشرط: مفيش صف بيشاور على مرفق مش موجود، والمرفق نفسه اتشال.
ok(!D.db.prepare('SELECT id FROM attachments WHERE id=?').get(a1), 'المرفق اتشال فعلًا', a1);
ok(!D.db.prepare('SELECT id FROM document_access_requests WHERE attachment_id=?').get(a1), 'مفيش صف طلب فاضل بيشاور على المرفق المحذوف', a1);

// ٣) والموافَق عليه كمان
D.deleteAttachment(a2);
ok(!D.db.prepare('SELECT id FROM document_access_requests WHERE attachment_id=?').get(a2), 'الطلب الموافَق عليه مش فاضل بيشاور على مرفق محذوف', a2);

// ٤) الشرط الأمني: صفر طلب فعّال بيشاور على مرفق مش موجود
ok(orphans() === 0, 'بعد الحذف: صفر طلب pending/approved على مرفق مش موجود', orphans());

// ٥) والمسار الحقيقي بيستخدم الدالة (مفيش DELETE مباشر فاضل)
const fs = require('node:fs'), path = require('node:path');
const files = ['docs.js', 'extras.js', 'retention.js', 'podpurge.js', 'clientdocs.js', 'hr.js', 'account-delete.js'];
const direct = files.filter((f) => /DELETE FROM attachments WHERE id=\?/.test(fs.readFileSync(path.join(__dirname, '..', f), 'utf8')));
ok(direct.length === 0, 'مفيش مسار حذف مرفق بيكتب DELETE مباشر', direct);

console.log('النتيجة: نجح ' + pass + ' · فشل ' + fail);
process.exit(fail ? 1 : 0);
