'use strict';
// test/uj-dep-28-movegate.test.js — UJ-DEP-28: شاشة «تحرك للتحميل» (المرحلة ٥).
// بيثبت: القفل بأي شرط ناقص · ترتيب الشروط (الديبوزيت أولًا) · سطر المطلوب/المتحصل/الناقص ·
// الاستثناء للمسؤول المالي بس (وإلا مخفي) · سبب ٥ حروف · move_override في جسم الطلب ·
// رسالة MOVE_PAY_GATE زي ما هي · والشاشة موصولة في app.js.
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
const M = require(path.join(ROOT, 'public', 'movegate-ui.js'));
const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const HTML = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } };

const cond = (key, label, isOk, extra) => Object.assign({ key, label, ok: isOk, why: isOk ? null : 'ناقص' }, extra || {});
const mvBlocked = { stage_no: 4, can_move: false, conditions: [cond('assign', 'عربية وسواق مسندين', true), cond('deposit', 'الديبوزيت متحصل', false, { required: 5000, collected: 3500, missing: 1500, cur: 'EGP' })], blockers: [cond('deposit', 'الديبوزيت متحصل', false)] };
const mvReady = { stage_no: 4, can_move: true, conditions: [cond('assign', 'عربية وسواق', true), cond('deposit', 'الديبوزيت متحصل', true)], blockers: [] };

// ١) القفل
ok(M.state(mvBlocked, {}).blocked === true, 'الزر مقفول لو فيه شرط ok=false');
ok(M.state(mvReady, {}).blocked === false, 'الزر مفتوح لو كل الشروط متحققة');
ok(M.state({ stage_no: 5, can_move: false, conditions: [] }, {}).already_moved === true, 'مرحلة ٥ مسجلة = خلاص اتحركت');

// ٢) الترتيب: الديبوزيت أولًا
const ord = M.state(mvBlocked, {}).ordered.map((c) => c.key);
ok(ord[0] === 'deposit', 'شرط الديبوزيت أول القايمة', ord);

// ٣) سطر الأرقام
ok(M.state(mvBlocked, {}).deposit_line === 'المطلوب: 5,000 · المتحصل المعتمد: 3,500 · الناقص: 1,500 EGP', 'سطر المطلوب/المتحصل/الناقص', M.state(mvBlocked, {}).deposit_line);
ok(M.state({ stage_no: 4, conditions: [cond('deposit', 'الديبوزيت', false)] }, {}).deposit_line === null, 'مفيش أرقام = مفيش سطر مزيف');

// ٤) الاستثناء للمسؤول المالي بس
ok(M.state(mvBlocked, { money_boss: true }).show_override === true, 'المسؤول المالي بيشوف «استثناء بسبب»');
ok(M.state(mvBlocked, {}).show_override === false, 'غيره: الزرار مخفي');
ok(M.state(mvBlocked, {}).override_hint === 'الاستثناء من مسؤول مالي', 'سطر «الاستثناء من مسؤول مالي» لغيره');

// ٥) السبب ٥ حروف على الأقل
ok(M.reasonOk('abc') === false, 'سبب ٣ حروف مرفوض');
ok(M.reasonOk('   ') === false, 'سبب فاضي مرفوض');
ok(M.reasonOk('العميل وعد') === true, 'سبب ٥ حروف مقبول');

// ٦) جسم الطلب
const b = M.moveBody('OP-123', { override: 'العميل وعد بكرة' });
ok(b.stage === 5 && b.code === 'OP-123' && b.move_override === 'العميل وعد بكرة', 'الاستثناء بيتبعت move_override مع المرحلة ٥', b);
ok(M.moveBody('OP-1', {}).move_override === undefined, 'بدون استثناء مفيش move_override');

// ٧) رسالة السيرفر زي ما هي
ok(M.errText({ data: { code: 'MOVE_PAY_GATE', error: 'التحرك مقفول: الديبوزيت ناقص' } }) === 'التحرك مقفول: الديبوزيت ناقص', 'MOVE_PAY_GATE بتتعرض زي ما هي');

// ٨) الأوضاع
ok(M.state(Object.assign({}, mvBlocked, { deposit: { mode: 'warn' } }), {}).warn_notice === 'الديبوزيت مش مكتمل — التنفيذ مسموح مع تسجيل', 'وضع warn: تنبيه أصفر');
ok(M.state(Object.assign({}, mvBlocked, { deposit: { mode: 'off' } }), {}).warn_notice === null, 'وضع off: مفيش تنبيه');

// ٩) الشاشة موصولة
ok(/function moveGateBox\(row, mv, reload\)/.test(APP), 'moveGateBox موجودة في app.js');
ok(/disabled: st\.blocked/.test(APP), 'الزر متربط بالقفل');
ok(/window\.dzMoveGate/.test(APP), 'app.js بيستخدم منطق movegate-ui');
ok(HTML.indexOf('/movegate-ui.js') > -1 && HTML.indexOf('/movegate-ui.js') < HTML.indexOf('/app.js'), 'الصفحة بتحمّل movegate-ui قبل app.js');

console.log('\nuj-dep-28: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
