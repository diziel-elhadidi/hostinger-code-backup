'use strict';
// test/uj-owner-13-1-truck-photos.test.cjs — بند UJ-OWNER-13-1 «صور العربية».
// المطلوب (رحلة المستخدم): اللوحة + الوش + الضهر + الجنبين = ٥ صور للعربية، كل صورة بنوعها الثابت.
// الشاسيه مش مطلوب (تعديل محمد ١٩ ديسمبر).
const H = require('./_ujops');
const { D } = H.boot('owner131');
const t = H.harness();
const PH = require('../truckphotos');

const bad = (m) => { const e = new Error(m); e.status = 400; return e; };
const nf = (m) => { const e = new Error(m); e.status = 404; return e; };
const truck = D.insert('trucks', { head_plate: 'PH-131', type: 'تريلا', status: 'متاحة' }, 'test');

t.ok(JSON.stringify(PH.REQUIRED.slice().sort()) === JSON.stringify(['front', 'left', 'plate', 'rear', 'right']), 'الصور الإلزامية خمس بالظبط: أمامي · خلفي · يمين · شمال · لوحة', JSON.stringify(PH.REQUIRED));
t.ok(!PH.REQUIRED.includes('chassis') && !PH.ANGLES.some((a) => a.key === 'chassis'), 'الشاسيه مش ضمن المطلوب (قرار محمد ١٩ ديسمبر)');
t.ok(PH.ANGLES.every((a) => a.key && a.ar), 'كل زاوية ليها نوع ثابت واسم عربي', JSON.stringify(PH.ANGLES.map((a) => a.ar)));

let g = PH.gaps(truck);
t.ok(g.complete === false && g.missing.length === 5, 'عربية من غير صور: ناقصة الخمسة', JSON.stringify(g.missing));
t.ok(g.percent === 0, 'النسبة ٠٪ قبل أي صورة', String(g.percent));

const addPhoto = (angle) => {
  const att = D.db.prepare("INSERT INTO attachments(entity,ref_code,kind,name,stored) VALUES('trucks',?,?,'p.jpg','x')").run(truck, angle).lastInsertRowid;
  return PH.add({ truck: truck, angle: angle, attachment_id: att, by: 'owner1', bad: bad, nf: nf });
};
for (const a of PH.REQUIRED) addPhoto(a);
g = PH.gaps(truck);
t.ok(g.complete === true && g.missing.length === 0, 'بعد رفع الخمسة: الصور كاملة', JSON.stringify(g));
t.ok(g.percent === 100, 'النسبة ١٠٠٪ بعد الخمسة', String(g.percent));

addPhoto('front');
const front = PH.list(truck).filter((r) => r.angle === 'front');
t.ok(front.length === 1, 'زاوية واحدة = صورة واحدة (الأحدث بتحل محل القديمة)', 'rows=' + front.length);

let threw = null;
try { PH.add({ truck: truck, angle: 'engine', attachment_id: null, by: 'owner1', bad: bad, nf: nf }); } catch (e) { threw = e; }
t.ok(!!threw, 'زاوية غير معروفة مرفوضة', threw && threw.message);

D.db.prepare("DELETE FROM truck_photos WHERE truck=? AND angle='plate'").run(truck);
g = PH.gaps(truck);
t.ok(g.complete === false && g.missing.length === 1, 'نقص صورة واحدة = ناقص (مش كامل)', JSON.stringify(g.missing));
t.done();
