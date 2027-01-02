'use strict';
// STAGE-3-OFFICE-UNWRITABLE + STAGE-14-NO-WRITER + TRIP-STAGE-LOG-EMPTY (٣٠ ديسمبر ٢٠٢٦)
const H = require('./_evharness').boot('stage-office-3-14-1230');
const S = require('../stages');
const D = H.D;
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('ok ' + l); } };
const opsU = { username: 'ops1', role: 'operations' }, admU = { username: 'adm1', role: 'admin' };
H.ins('operations', { code: 'OP-STG1', status: 'جاري التنفيذ', client_ok: '', is_test: 0 });
const row = () => D.db.prepare('SELECT * FROM operations WHERE code=?').get('OP-STG1');

// ١) المرحلة ٣
ok(!!S.officeStageGate(3, row(), {}, opsU), '٣ مرفوضة من غير موافقة عميل ولا سبب', S.officeStageGate(3, row(), {}, opsU));
ok(S.officeStageGate(3, row(), { reason: 'موافقة هاتفية من العميل' }, opsU) === null, '٣ مسموحة بسبب مكتوب');
D.db.prepare("UPDATE operations SET client_ok='معتمد' WHERE code=?").run('OP-STG1');
ok(S.officeStageGate(3, row(), {}, opsU) === null, '٣ مسموحة بموافقة العميل على العربية', row().client_ok);
D.db.prepare("UPDATE operations SET client_ok='' WHERE code=?").run('OP-STG1');
ok(!!S.officeStageGate(3, row(), { reason: 'قصير' }, opsU), 'سبب أقل من ٥ حروف مرفوض');

// ٢) المرحلة ١٤
ok(!!S.officeStageGate(14, row(), {}, opsU), '١٤ مرفوضة من غير دفعة ولا إعفاء');
ok(!!S.officeStageGate(14, row(), { reason: 'إعفاء لسبب تشغيلي' }, opsU), 'إعفاء من مكتب مش إداري مرفوض');
ok(S.officeStageGate(14, row(), { reason: 'إعفاء لسبب تشغيلي' }, admU) === null, 'إعفاء بسبب من الإدارة مسموح');

// ٣) المراحل في القايمة
const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'stages.js'), 'utf8');
// تحديث (٢ يناير ٢٠٢٧) — مبرر مكتوب: القايمة اتوسّعت بعد قرار «المكتب يسجّل ٨ و١٣ لما السواق يتعطّل»
// (OFFICE-CAN-RECORD-8-13، كوميت 8e59a02b1)، فالتيست كان بيقارن نصّ القايمة القديم ويفضل أحمر على سلوك
// هو الصح. الفحص بقى يتأكد إن ٣ و١٤ موجودين فعلًا في القايمة الحالية (مش نصها التاريخي).
const _os = (src.match(/const OFFICE_STAGES = \[([^\]]*)\]/) || [])[1] || '';
const _osNums = _os.split(',').map((x) => +x.trim()).filter((x) => Number.isFinite(x));
ok(_osNums.includes(3) && _osNums.includes(14), '٣ و١٤ في OFFICE_STAGES', _osNums);
ok(/const PREV = \{ 4: 3,/.test(src), 'بوابة PREV زي ما هي (مفيش تخطي)');

// ٤) syncFromStatus
ok(S.has('OP-STG1', 8) === false, 'قبل: مفيش حدث تحميل');
D.db.prepare("UPDATE operations SET status='تم التحميل' WHERE code=?").run('OP-STG1');
const blocked = S.syncFromStatus('OP-STG1', { user: 'ops1', role: 'operations' });
ok(blocked === 0 && S.has('OP-STG1', 8) === false, 'من غير موافقة العميل: الحدث مرفوض ومفيش كتابة صامتة', blocked);
ok(!!D.db.prepare("SELECT 1 FROM audit WHERE action='stage_event_blocked' AND code='OP-STG1'").get(), 'الرفض مسجّل في التدقيق stage_event_blocked');
// المرحلة ٨ محمية بسلسلة بوابات الإسناد (عميل ← مالك ← تسوية) — بتتغطى في تيست ownerlock.
// هنا بنأكد إن syncFromStatus مابيكتبش صامت ومابيكسرش، وإن الحالة اللي ملهاش بوابة بتتسجل عادي.
ok(S.has('OP-STG1', 8) === false, '٨ لسه مش مكتوبة (بوابة الإسناد مسؤولة عنها، مش تغيير الحالة)');
ok(S.syncFromStatus('OP-STG1', { user: 'ops1', role: 'operations' }) === 0, 'مفيش حدث مكرر');
D.db.prepare("UPDATE operations SET status='في الطريق' WHERE code=?").run('OP-STG1');
ok(S.syncFromStatus('OP-STG1', {}) === 10 && S.has('OP-STG1', 10), 'حالة «في الطريق» كتبت المرحلة ١٠');
console.log(fail ? 'FAILED ' + fail : 'PASS ' + pass);
H.done();
process.exit(fail ? 1 : 0);
