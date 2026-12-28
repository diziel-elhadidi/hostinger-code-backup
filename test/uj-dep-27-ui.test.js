'use strict';
// test/uj-dep-27-ui.test.js — UJ-DEP-27 (الشاشة): بوابة «تحرك للتحميل» بعد ما بقى السيرفر بيفرضها.
// عقد السيرفر (stages.js f68b055): GET move-ready بيرجّع كمان
//   override {at, by, reason, blockers[]} · gate_since
// والـPOST بيقبل move_gate_override (مش move_override) لأدوار accountant/admin/executive بسبب ≥ ٥ حروف.
// المطلوب في الشاشة: شريط الاستثناء بالشروط المتجاوزة · الزرار على can_move + تحذير للنقلة القديمة ·
// مودال استثناء بيعرض الشروط الناقصة قبل التأكيد.
const path = require('node:path'), fs = require('node:fs');
const M = require(path.join(__dirname, '..', 'public', 'movegate-ui.js'));
const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 220) : '')); } };

const CONDS = [
  { key: 'truck', label: 'العربية', ok: false, why: 'مفيش عربية مسندة' },
  { key: 'driver', label: 'السواق', ok: false, why: 'مفيش سواق' },
  { key: 'deposit', label: 'الديبوزيت', ok: true }
];
const BLOCKED = { stage_no: 2, can_move: false, conditions: CONDS, blockers: CONDS.filter((c) => !c.ok), deposit_mode: 'off' };
const READY = { stage_no: 2, can_move: true, conditions: CONDS.map((c) => Object.assign({}, c, { ok: true })), blockers: [], deposit_mode: 'off' };

// ١) شريط الاستثناء: السبب · المسؤول · الوقت + الشروط المتجاوزة
const withOv = Object.assign({}, BLOCKED, { override: { at: '2026-12-20T10:30:00.000Z', by: 'محمد', reason: 'العميل وعد بالتحويل بكرة', blockers: ['truck', 'driver'] } });
const st1 = M.state(withOv, { role: 'operations' });
ok(st1.override_line === 'اتحركت باستثناء — العميل وعد بالتحويل بكرة · محمد · 2026-12-20 10:30', 'سطر الاستثناء فيه السبب والمسؤول والوقت', st1.override_line);
ok(JSON.stringify(st1.override_waived) === JSON.stringify(['العربية', 'السواق']), 'الشروط المتجاوزة بأسمائها من قايمة الشروط', st1.override_waived);
ok(M.state(BLOCKED, {}).override_line === null, 'بدون استثناء: مفيش شريط');
ok(M.state(Object.assign({}, BLOCKED, { override: {} }), {}).override_line === null, 'استثناء فاضي (مفيش سبب ولا مسؤول) مبيتعرضش');

// ٢) النقلة القديمة (warned): الزرار بيرجع بتحذير تدقيق
const warned = Object.assign({}, BLOCKED, { gate_since: '2026-12-21', created: '2026-12-10' });
const stW = M.state(warned, {});
ok(stW.warned === true, 'النقلة الأقدم من gate_since = warned', { since: warned.gate_since, created: warned.created });
ok(stW.warned_note === 'الشروط الناقصة — هتتسجل في التدقيق', 'نص التحذير زي ما اتطلب', stW.warned_note);
ok(stW.can_attempt === true, 'والزرار بيظهر مع التحذير (كان مخفي)', stW.can_attempt);
ok(M.state(Object.assign({}, BLOCKED, { gate_since: '2026-12-21', created: '2026-12-22' }), {}).warned === false, 'النقلة الجديدة بتتقفل عادي');
ok(M.state(Object.assign({}, BLOCKED, { warned: true }), {}).can_attempt === true, 'warned من السيرفر نفسه كمان بيشتغل');
ok(M.state(BLOCKED, {}).can_attempt === false, 'شروط ناقصة ونقلة جديدة: مفيش تحرك');
ok(M.state(READY, {}).can_attempt === true && M.state(READY, {}).warned === false, 'كل الشروط متحققة: تحرك عادي بدون تحذير');
ok(M.state(Object.assign({}, warned, { already_moved: true }), {}).can_attempt === false, 'نقلة اتحركت خلاص: مفيش زرار');

// ٣) الاستثناء للأدوار المالية بس — نفس MOVE_GATE_ROLES في السيرفر
['accountant', 'admin', 'executive'].forEach((r) => ok(M.state(BLOCKED, { role: r }).show_override === true, 'دور ' + r + ' بيشوف «استثناء بسبب»'));
ok(M.state(BLOCKED, { role: 'operations' }).show_override === false, 'دور operations: الزرار مخفي');
ok(M.state(BLOCKED, { role: 'operations', money_boss: true }).show_override === true, 'money_boss بيشوفه');
ok(M.state(READY, { role: 'accountant' }).show_override === false, 'مفيش شروط ناقصة = مفيش استثناء');

// ٤) جسم الطلب: المفتاح اللي السيرفر بيقراه
const b = M.moveBody('OP-9', { override: 'العميل وعد بكرة' });
ok(b.move_gate_override === 'العميل وعد بكرة', 'الاستثناء بيتبعت move_gate_override (عقد f68b055)', b);
ok(b.move_override === undefined, 'مفيش move_override القديم (السيرفر مابيقراهوش)');
ok(b.stage === 5 && b.code === 'OP-9', 'المرحلة ٥ والكود معاهم');

// ٥) الشاشة: شريط الاستثناء + تحذير التدقيق + المودال
const box = APP.slice(APP.indexOf('function moveGateBox(row, mv, reload)'), APP.indexOf('function moveGateBox(row, mv, reload)') + 7000);
ok(/st\.override_line \? h\('div'/.test(box), 'الشاشة بترسم شريط الاستثناء', box.slice(0, 80));
ok(/الشروط المتجاوزة: ' \+ st\.override_waived\.join/.test(box), 'وفي الشريط أسماء الشروط المتجاوزة');
ok(/st\.warned_note \? h\('div'/.test(box), 'وفيها سطر تحذير التدقيق');
ok(/const canClick = !!st\.can_attempt;/.test(box), 'الزرار على can_attempt (can_move أو warned)');
ok(/const doOverride = async \(\) => \{[\s\S]{0,900}?await dialog\(/.test(box), 'الاستثناء بقى مودال (dialog) مش prompt');
ok(/missing\.map\(\(c\) => h\('div'[\s\S]{0,200}?'✗ ' \+ \(c\.label \|\| c\.key\)/.test(box), 'المودال بيعرض الشروط الناقصة قبل التأكيد');
ok(/السبب لازم ٥ حروف على الأقل/.test(box), 'سبب أقل من ٥ حروف بيترفض في المودال');
ok(/MG\.reasonOk\(v\)/.test(box), 'التحقق من السبب من نفس دالة الـmodule');
ok(!/askText\(overrideReason/.test(box), 'مفيش مسار الاستثناء القديم بـaskText');

// ٦) رسالة الرفض بتوصل للمستخدم بنص السيرفر بالحرف (مش صياغة واجهة)
const SERVER_TXT = 'مش هتتحرك قبل شروط التحرك: عربية مسندة · سواق مسند — أو اكتب سبب التجاوز (٥ حروف على الأقل) في (move_gate_override).';
const e1 = new Error(SERVER_TXT); e1.data = { error: SERVER_TXT };
ok(M.errText(e1) === SERVER_TXT, 'errText بيرجّع نص السيرفر بالحرف من غير إضافة', M.errText(e1));
const e2 = new Error(SERVER_TXT); e2.data = { code: 'MOVE_PAY_GATE', error: 'التحرك مقفول لحد تحصيل الديبوزيت' };
ok(M.errText(e2) === 'التحرك مقفول لحد تحصيل الديبوزيت', 'MOVE_PAY_GATE كمان بنص السيرفر');
ok(/const e = new Error\(errMsgOf\(j\) \|\|/.test(APP), 'apiRawCore بيبني رسالة الخطأ من j.error بتاع السيرفر');
ok(/const showErr = \(t\) => \{ msg\.textContent = String\(t \|\| ''\); msg\.style\.display = 'block'; \};/.test(box), 'الشاشة بتحط النص زي ما هو في textContent (مفيش لف)');
ok(/showErr\(MG \? MG\.errText\(e\) :/.test(box), 'واللي بيتعرض هو errText مش صياغة محلية');

// ٧) الزرار هو اللي بيظهر — والشروط وراه (طلب محمد: «بند UJ-DEP-27 بيطلب زرار مش كل الشروط»)
ok(/const rowsBox = h\('div', \{ style: '[^']*', hidden: true \}, rows\);/.test(box) && !/const rowsBox = h\('div', \{ style: '[^']*display:grid[^']*', hidden: true/.test(box), 'الشروط جوه حاوية مخفية افتراضيًا (من غير display:grid مع hidden)', (box.match(/const rowsBox[^\n]*/) || [''])[0].slice(0, 120));
ok(/const lblShow = st\.blocked \? \('اعرض الشروط \(/.test(box), 'الزرار بيقول كام شرط ناقص');
ok(/toggle\.textContent = rowsBox\.hidden \? lblShow : 'اخفِ الشروط'/.test(box), 'الزرار بيفتح ويقفل');
ok(/\{ class: 'dz-acts', style: 'margin-top:8px' \}, moveBtn, ovBtn, toggle/.test(box), 'زرار التحرك والاستثناء و«اعرض الشروط» في صف واحد');
ok(box.indexOf('rowsBox,') > box.indexOf("class: 'dz-acts'"), 'الشروط بعد الأزرار مش قبلها');

// ٨) شريط «البوابة متوقفة» (٢٨ ديسمبر — أمر main): المنع التلقائي هو المتوقف، والشرط لسه قايم.
//    النص القديم كان بيقول «مفيش شرط ديبوزيت» وده اللي اتغيّر؛ التيست القديم كان بيثبت النص القديم.
const mgui = fs.readFileSync(path.join(__dirname, '..', 'public', 'movegate-ui.js'), 'utf8');
ok(/بوابة الديبوزيت متوقفة/.test(mgui) && /شرط الديبوزيت على النقلة لسه قايم/.test(mgui) && !/مفيش شرط ديبوزيت/.test(mgui), 'نص البوابة المتوقفة: المنع متوقف والشرط لسه قايم (مش بينفي الشرط)');
const en = fs.readFileSync(path.join(__dirname, '..', 'public', 'i18n-en.js'), 'utf8');
ok(/مفيش شرط ديبوزيت على النقلة دي/.test(en), 'النص الجديد مترجم في i18n-en.js');
ok(!/البوابة سارية من/.test(box) && /عشان كده تنبيه مش منع/.test(box), 'سبب التنبيه مكتوب بجملة مفهومة للموظف (مش «البوابة سارية» الجافة)');

console.log('\nuj-dep-27-ui: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
