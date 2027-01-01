'use strict';
// PARTY-CODE-NAN (٣١ ديسمبر ٢٠٢٦): صف طرف قديم بكود مش على نمط CD-<رقم> كان بيخلي مولّد الأكواد
// يرجّع «CD-NaN». الفحص بيزرع الصف القديم وينشئ طرف جديد من نفس المسار الحقيقي (D.insert) ويقرا الكود.
const N = require('./_named')('PARTY-CODE-NAN');
const H = require('./_ujops');
const { D } = H.boot('partycode');
const mk = () => D.insert('parties', { name: 'طرف كود', type: 'عميل مباشر', status: 'نشط', phone: '0100000050' + Math.floor(Math.random() * 9) }, 'test');
// الحالة اللي بتولّد العيب: الطرف القديم بكود غير رقمي هو الصف الوحيد قبل الإنشاء
D.db.prepare('INSERT INTO parties(code,name,type,status,created_at) VALUES(?,?,?,?,?)').run('CD-LEGACY', 'طرف قديم بكود غير رقمي', 'عميل مباشر', 'نشط', D.now());
const first = mk();
N.ok(/^CD-\d+$/.test(String(first)), 'أول كود بعد الصف القديم رقمي (مش CD-NaN)', first);
const second = mk();
N.ok(/^CD-\d+$/.test(String(second)), 'الكود بعد الصف القديم لسه رقمي (مش CD-NaN)', second);
N.ok(!/NaN/.test(String(second)), 'مفيش NaN في الكود', second);
N.ok(second !== first, 'الكود الجديد مش مكرر', first + ' / ' + second);
N.ok(!!D.db.prepare('SELECT 1 FROM parties WHERE code=?').get(second), 'الطرف الجديد اتحفظ فعلًا بالكود ده', second);
N.done();
