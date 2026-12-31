'use strict';
// test/DRIVER-VERIFY-BEFORE-TRIP.named.test.cjs — تحقق كامل من السواق قبل كل نقلة
//   قرار محمد ١١ ديسمبر: أي عنصر ناقص أو منتهي (وش · رخصة سارية · رقم قومي) يقفل زرار بدء النقلة،
//   والرسالة تقول الناقص إيه بالاسم.
//   drvgate.assert كانت مكتوبة و**صفر نداءات** — البوابة موجودة ومش موصولة.
const H = require('./_evharness').boot('drvverify');
const D = require('../db');
const DG = require('../drvgate');
const fs = require('fs'), path = require('path');

const today = new Date().toISOString().slice(0, 10);
const future = '2027-12-31';
const past = '2025-01-01';

// سواق كامل: رخصة سارية + رقم قومي ١٤ رقم + صورة وش معتمدة + تأمين معتمد
H.ins('parties', { code: 'OW-V', name: 'مالك', type: 'مالك', status: 'نشط', approval: 'معتمد', phone: '01000000201' });
const mkDriver = (code, extra) => H.ins('drivers', Object.assign({ code, name: 'سواق ' + code, phone: '010000002' + String(Math.floor(Math.random() * 89 + 10)), status: 'نشط', approval: 'معتمد', supplier: 'OW-V', license_exp: future, national_id: '29001011234567' }, extra || {}));
const mkDoc = (drv, kind) => D.db.prepare("INSERT INTO attachments(entity,ref_code,kind,name,mime,size,stored,note,created_at,created_by,review) VALUES('drivers',?,?,?,'image/jpeg',10,?,?,?,?,'معتمد')").run(drv, kind, kind + '.jpg', 'x' + Math.random(), 'اختبار', D.now(), 'qa');

mkDriver('DRV-OK'); mkDoc('DRV-OK', 'صورة وجه'); mkDoc('DRV-OK', 'تأمين');
mkDriver('DRV-NOFACE'); mkDoc('DRV-NOFACE', 'تأمين');
mkDriver('DRV-EXPLIC', { license_exp: past }); mkDoc('DRV-EXPLIC', 'صورة وجه'); mkDoc('DRV-EXPLIC', 'تأمين');
mkDriver('DRV-NONID', { national_id: '' }); mkDoc('DRV-NONID', 'صورة وجه'); mkDoc('DRV-NONID', 'تأمين');

const g = (code) => DG.startGate({ driver: code, code: 'OP-' + code });

// ١) سواق كامل ⇒ جاهز
const ok = g('DRV-OK');
H.ok('DRIVER-VERIFY · سواق كامل ⇒ جاهز', ok.ok === true, ok.missing);

// ٢) ناقصه الوش ⇒ **تحذير** افتراضيًا (الزرار شغال بس فيه تنبيه) — قرار من أرقام برود ٣١/١٢
const noFace = g('DRV-NOFACE');
H.ok('DRIVER-VERIFY · ناقصه الوش ⇒ تحذير مش حاجز (افتراضي)', noFace.ok === true && noFace.missing.length === 0 && (noFace.warnings || []).includes('face'), noFace);
H.ok('DRIVER-VERIFY · التحذير بيقول الناقص بالاسم', (noFace.warned || []).some((w) => /وجه/.test(String(w))), noFace.warned);
// وبإعداد «حاجز» بيرجع يقفل
D.setSetting('drvgate_mode_face', 'block');
const faceBlock = g('DRV-NOFACE');
H.ok('DRIVER-VERIFY · لو الوش اتحوّل «حاجز» من الإعدادات ⇒ مقفول', faceBlock.ok === false && faceBlock.missing.includes('face'), faceBlock.missing);
D.setSetting('drvgate_mode_face', 'warn');

// ٣) رخصة منتهية ⇒ مقفول
const exp = g('DRV-EXPLIC');
H.ok('DRIVER-VERIFY · رخصة منتهية ⇒ مقفول', exp.ok === false && exp.missing.includes('license'), exp.missing);

// ٤) رقم قومي مش مسجل ⇒ مقفول
const noNid = g('DRV-NONID');
H.ok('DRIVER-VERIFY · رقم قومي مش مسجل ⇒ مقفول', noNid.ok === false && noNid.missing.some((x) => /nid/.test(String(x))), noNid.missing);

// ٥) assert بيرمي ٤٠٠ على الحاجز (الرخصة) مش على التحذير (الوش)
let threw = null; try { DG.assert({ driver: 'DRV-EXPLIC', code: 'OP-X' }); } catch (e) { threw = e; }
H.ok('DRIVER-VERIFY · assert بيرمي ٤٠٠ على الحاجز', threw && threw.status === 400 && /رخص/.test(threw.message), threw && threw.message.slice(0, 90));
let threwFace = null; try { DG.assert({ driver: 'DRV-NOFACE', code: 'OP-X' }); } catch (e) { threwFace = e; }
H.ok('DRIVER-VERIFY · assert مابيرميش على التحذير', threwFace === null, threwFace && threwFace.message.slice(0, 60));

// ٦) التركيب: مسار المراحل بينادي drvgate.assert
const drv = fs.readFileSync(path.join(__dirname, '..', 'driver.js'), 'utf8');
H.ok('DRIVER-VERIFY · مسار المراحل بينادي drvgate.assert', /require\('\.\/drvgate'\)\.assert\(_raw\)/.test(drv));
// ٧) والزرار بيتقفل بحالته
H.ok('DRIVER-VERIFY · الزرار بيتقفل بحالة السواق', /enabled: !!_dv\.ok &&/.test(drv));
H.ok('DRIVER-VERIFY · الرد فيه سبب القفل بالاسم', /driver_blocked_why: _dvWhy/.test(drv));

// ٨) البوابة على التلاتة بس: سواق ناقصه تأمين **بس** ⇒ بيدخل (التأمين مش من قرار البدء)
mkDriver('DRV-NOINS'); mkDoc('DRV-NOINS', 'صورة وجه');
const noIns = g('DRV-NOINS');
H.ok('DRIVER-VERIFY · التأمين مش من بوابة البدء', noIns.ok === true && !(noIns.missing || []).includes('insurance'), noIns.missing);

// ٩) الحساب الموقوف مش من بوابة البدء كمان
mkDriver('DRV-INACTIVE', { status: 'موقوف' }); mkDoc('DRV-INACTIVE', 'صورة وجه'); mkDoc('DRV-INACTIVE', 'تأمين');
const inact = g('DRV-INACTIVE');
H.ok('DRIVER-VERIFY · الحساب الموقوف مش من بوابة البدء', !(inact.missing || []).includes('account'), inact.missing);

// ١٠) مفتاح التشغيل: افتراضيًا شغال · ويقفل من الإعدادات
H.ok('DRIVER-VERIFY · المفتاح شغال افتراضيًا', DG.startGateOn() === true);
D.setSetting('drvgate_enabled', false);
H.ok('DRIVER-VERIFY · المفتاح بيقفل من الإعدادات', DG.startGateOn() === false);
const off = DG.startGate({ driver: 'DRV-NOFACE', code: 'OP-Y' });
H.ok('DRIVER-VERIFY · لما المفتاح مقفول ⇒ مفيش منع', off.ok === true && off.why === 'OFF', off);
D.setSetting('drvgate_enabled', true);
H.ok('DRIVER-VERIFY · رجع شغال بعد ما اتفتح', DG.startGateOn() === true && DG.startGate({ driver: 'DRV-EXPLIC' }).ok === false && DG.startGate({ driver: 'DRV-NOFACE' }).ok === true);

H.done();
