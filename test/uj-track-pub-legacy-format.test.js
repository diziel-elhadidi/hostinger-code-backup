'use strict';
// UJ-TRACK-PUB (٢) — byTrackNo يقبل الصيغتين: DZ + ١٠ حروف، والقديمة 2612-####.
// قياس برود ٢٨ ديسمبر: ١٨١ عرض بصيغة 2612-#### · ٩ عمليات DZ · ١٢٢ فاضي.
// القديم يفضل زي ما هو — مفيش تحويل ولا كتابة.
const { D, ok, done } = require('./_g3bdb');
const PT = require('../pubtrack');
const cod = (v) => (typeof v === 'string' ? v : (v && v.code));

const party = cod(D.insert('parties', { name: 'عميل تتبع ٣', type: 'عميل مباشر', phone: '01000000591', approval: 'معتمد' }, 'test'));
const mk = (track) => {
  const off = cod(D.insert('offers', { client: party, status: 'في الطريق', from_place: 'أ', to_place: 'ب', tons: 5, truck_type: 'تريلا' }, 'test'));
  const op = cod(D.insert('operations', { offer: off, client: party, status: 'في الطريق' }, 'test'));
  D.db.prepare('UPDATE operations SET is_test=0, track_no=NULL WHERE code=?').run(op);
  D.db.prepare('UPDATE offers SET is_test=0, track_no=? WHERE code=?').run(track, off);
  return { off, op };
};

// ١) الصيغة الجديدة
const a = mk('DZABCDEFGH23');
const hitDZ = PT.byTrackNo('DZABCDEFGH23');
ok(hitDZ && String(hitDZ.code) === a.op, 'رقم DZ بيلاقي النقلة', hitDZ && hitDZ.code);

// ٢) الصيغة القديمة (١٨١ عرض على برود)
const b = mk('2612-0001');
const hitOld = PT.byTrackNo('2612-0001');
ok(hitOld && String(hitOld.code) === b.op, 'رقم قديم 2612-0001 بيلاقي النقلة (ده العيب)', hitOld && hitOld.code);

// ٣) مش موجود ⇒ null (الراوت بيرد ٤٠٤)
ok(PT.byTrackNo('DZZZZZZZZZ99') === null, 'رقم مش موجود ⇒ مفيش نتيجة (٤٠٤)');

// ٤) صيغة غلط ⇒ null مش استثناء
let threw = false;
let bad = null;
try { bad = PT.byTrackNo('ABC'); } catch (e) { threw = true; }
ok(!threw && bad === null, 'صيغة غلط ⇒ مفيش نتيجة (٤٠٤) مش خطأ ٥٠٠', { threw, bad });
ok(PT.byTrackNo('2612-001') === null, 'صيغة قديمة ناقصة ⇒ مرفوضة');

// ٥) القديم مااتغيّرش في القاعدة
const row = D.db.prepare('SELECT track_no FROM offers WHERE code=?').get(b.off);
ok(row && String(row.track_no) === '2612-0001', 'الرقم القديم فضل زي ما هو (مفيش تحويل)', row);
done('uj-track-pub-2');
