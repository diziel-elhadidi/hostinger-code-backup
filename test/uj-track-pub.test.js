'use strict';
// UJ-TRACK-PUB — رقم التتبع العام ثابت ومقروء، وبيتولد وقت القبول مش وقت أول فتح لينك.
// قرار main ٢٨ ديسمبر: التوليد الكسول مقبول للّينك، بس نقلة مقبولة ما تطبعش مستند ورقم التتبع فاضي.
const fs = require('node:fs'), path = require('node:path');
const { D, ok, done } = require('./_g3bdb');
const PT = require('../pubtrack');
const ROOT = path.join(__dirname, '..');
const cod = (v) => (typeof v === 'string' ? v : (v && v.code));

// ١) التوليد على مسار القبول (بعد ما البوابة تعدي) وفشله مابيوقعش القبول
const ap = fs.readFileSync(path.join(ROOT, 'approve.js'), 'utf8');
ok(/require\('\.\/pubtrack'\)\.ensureTrackNo\(r\.code\)/.test(ap), 'القبول بينادي ensureTrackNo على النقلة', 'approve.js: مفيش نداء');
ok(/catch \(e2\) \{ try \{ require\('\.\/notifyfail'\)\.record\(\{ module: 'approve\.track_no'/.test(ap), 'فشل التوليد بيتسجل ومابيوقعش القبول (try/catch + notifyfail)');

// ٢) الرقم ثابت: لو العرض عليه رقم، كل نداء بيرجّع نفسه
const party = cod(D.insert('parties', { name: 'عميل تتبع ٢', type: 'عميل مباشر', phone: '01000000581', approval: 'معتمد' }, 'test'));
const offer = cod(D.insert('offers', { client: party, status: 'جاري التنفيذ', from_place: 'العاشر', to_place: 'القاهرة', tons: 10, truck_type: 'تريلا' }, 'test'));
const op = cod(D.insert('operations', { offer: offer, client: party, status: 'جاري التنفيذ' }, 'test'));
// الصفوف المتعملة في بيئة التيست بتتعلّم is_test وبتختفي من قارئ marksfilter اللي pubtrack بيقرا بيه.
// بنشيل العلامة عشان القياس يبقى على نفس مسار برود (صف عادي).
try { D.db.prepare('UPDATE operations SET is_test=0 WHERE code=?').run(op); } catch (e) {}
try { D.db.prepare('UPDATE offers SET is_test=0 WHERE code=?').run(offer); } catch (e) {}
// في الهارنس الصف بياخد track_no افتراضي بصيغة داخلية (مش DZ)؛ في برود العمود فاضي (١٢٢ من ١٣١).
// بنصفّره عشان نقيس نفس حالة برود: مفيش رقم → يتولد DZ.
try { D.db.prepare('UPDATE operations SET track_no=NULL WHERE code=?').run(op); } catch (e) {}
// ولاحظ: العرض نفسه بياخد track_no داخلي (مش DZ) وقت الإنشاء في الهارنس — بنصفّره كمان.
try { D.db.prepare('UPDATE offers SET track_no=NULL WHERE code=?').run(offer); } catch (e) {}
const a = PT.ensureTrackNo(op);
ok(/^DZ[A-Z0-9]{10}$/.test(String(a || '')), 'الرقم بصيغته DZ + ١٠ حروف', a);
D.db.prepare('UPDATE offers SET track_no=? WHERE code=?').run('DZSTABLE0001', offer);
const b = PT.ensureTrackNo(op);
const c = PT.ensureTrackNo(op);
ok(b === 'DZSTABLE0001' && c === 'DZSTABLE0001', 'الرقم المتخزن على العرض بيرجع زي ما هو في كل نداء (ثابت)', { b, c });

// ٣) صف قديم فاضي لسه بيتولد عند أول فتح، ومابيتكررش
D.db.prepare('UPDATE offers SET track_no=NULL WHERE code=?').run(offer);
const d1 = PT.ensureTrackNo(op);
ok(/^DZ[A-Z0-9]{10}$/.test(String(d1 || '')), 'صف قديم فاضي بيتولد له رقم عند أول نداء', d1);
const seen = new Set();
for (let i = 0; i < 12; i++) seen.add(PT.newTrackNo());
ok(seen.size === 12, '١٢ رقم متولدين كلهم مختلفين (مفيش تصادم)', seen.size);
done('uj-track-pub');
