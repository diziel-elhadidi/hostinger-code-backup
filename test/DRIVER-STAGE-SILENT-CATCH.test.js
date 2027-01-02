'use strict';
// DRIVER-STAGE-EVENTS-SILENT-CATCH — رمية بوابة المرحلة كانت بتتاكل في `{ }` فاضي.
// البوابات بتفضل بترمي؛ اللي بيتغيّر إن الخطأ بيتسمع (audit + procsafe) ويرجع في نتيجة المرحلة.
const fs = require('node:fs'); const path = require('node:path');
let PASS = 0; const FAILS = [];
const ok = (c, l, x) => { if (c) { PASS++; console.log('✓ ' + l); } else { FAILS.push(l); console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const R = path.join(__dirname, '..');
const st = fs.readFileSync(path.join(R, 'stages.js'), 'utf8');

// الدالة المنشورة نفسها — مش نسخة
const a = st.indexOf('function gateErr('); const b = st.indexOf('function rec(op, stage, o) {');
const NAMES = { 2: 'قبول', 13: 'تفريغ' };
let gateErr = () => ({ MISSING: true });
if (a >= 0 && b > a) gateErr = new Function('D', 'NAMES', 'require', st.slice(a, b) + '\nreturn gateErr;')({ audit: () => { throw new Error('no db'); } }, NAMES, () => ({ note: () => {} }));

console.log('\n=== ١) مفيش رمية بتتاكل في فراغ');
ok((st.match(/catch \(e\) \{ \}/g) || []).length === 0 || !/catch \(e\) \{ \} \}\s*\n\s*\/\/ أي مسار بيسجل/.test(st), 'مفيش catch فاضي على بوابات المرحلة');
ok(/catch \(e\) \{ gate_errors\.push\(gateErr\(op, stage, 'ensureAssigned'/.test(st), 'ensureAssigned: الرمية بتتسمع');
ok(/catch \(e\) \{ gate_errors\.push\(gateErr\(op, stage, 'closeIfDelivered'/.test(st), 'closeIfDelivered: الرمية بتتسمع');
ok(/function gateErr\(op, stage, fnName, err, deps\)/.test(st) && (st.match(/function gateErr\(/g) || []).length === 1, 'gateErr معرّفة مرة واحدة');

console.log('\n=== ٢) البوابات زي ما هي — مفيش تخفيف');
ok(/if \(stage === NUM\.ACCEPT\) \{ try \{ ensureAssigned\(op\); \}/.test(st), 'ensureAssigned لسه بيتنادى ويرمي');
ok(/if \(stage === NUM\.UNLOAD\) \{ try \{ closeIfDelivered\(op, \{ username: o\.user \}\); \}/.test(st), 'closeIfDelivered لسه بيتنادى ويرمي');

console.log('\n=== ٣) الخطأ بيتسجل');
let audits = [];
const fake = (opts) => (a < 0 || b <= a) ? (() => ({ fn: null, stage: null, message: null })) : new Function('D', 'NAMES', 'require', st.slice(a, b) + '\nreturn gateErr;')(
  { audit: (...x) => { if (opts && opts.auditThrows) throw new Error('audit down'); audits.push(x); } }, NAMES,
  () => ({ note: (...x) => { if (opts && opts.noteThrows) throw new Error('procsafe down'); (opts && opts.notes || (opts = opts || {}, opts.notes = [])).push(x); } }));
const g = fake({});
const out = g('OP-1', 13, 'closeIfDelivered', new Error('db locked'), { user: 'drv1' });
ok(out.fn === 'closeIfDelivered' && out.stage === 13, 'النتيجة فيها اسم البوابة والمرحلة', out);
ok(out.message === 'db locked', 'رسالة الخطأ محفوظة');
ok(audits.length === 1 && audits[0] && audits[0][1] === 'stage_gate_error' && audits[0][0] === 'drv1', 'صف audit واحد بنوع stage_gate_error', audits[0] && audits[0].slice(0, 2));
ok(!!audits[0] && audits[0][3] === 'OP-1' && audits[0][4] && audits[0][4].fn === 'closeIfDelivered', 'الـaudit على النقلة الصح وباسم البوابة');

console.log('\n=== ٤) فشل التسجيل نفسه مايكسرش المرحلة');
let threw = false;
try { fake({ auditThrows: true })('OP-2', 2, 'ensureAssigned', new Error('x'), {}); } catch (e) { threw = true; }
ok(!threw, 'audit بيرمي ⇒ gateErr مابيرميش');
threw = false;
try { fake({ noteThrows: true })('OP-3', 2, 'ensureAssigned', new Error('x'), {}); } catch (e) { threw = true; }
ok(!threw, 'procsafe بيرمي ⇒ gateErr مابيرميش');
ok(gateErr('OP-4', 2, 'ensureAssigned', null, { audit: () => {}, note: () => {} }).message === '', 'خطأ فاضي ⇒ رسالة فاضية مش انفجار');

console.log('\n=== ٥) الخطأ بيرجع في نتيجة المرحلة');
ok(/return \{ ok: gate_errors\.length === 0, gate_errors: gate_errors \};/.test(st), 'rec بترجّع gate_errors');
ok(/_gateErrs = rec\(o\.code, st,/.test(st), 'الراوت بياخد نتيجة rec');
ok(/gate_errors: \(_gateErrs && _gateErrs\.gate_errors\) \|\| \[\]/.test(st), 'gate_errors في رد المرحلة');

console.log('\n=== ٦) الضابط السالب: مفيش ضجيج في الحالة العادية');
const quiet = fake({});
ok(/ok: gate_errors\.length === 0/.test(st), 'مرحلة سليمة ⇒ gate_errors فاضية (ok:true)');
const before = audits.length; quiet('OP-5', 13, 'closeIfDelivered', new Error('e'), {});
ok(audits.length === before + 1, 'العدّاد بيزيد مرة واحدة لكل رمية', { before, after: audits.length });

console.log('\n' + (FAILS.length ? '✗ فشل ' + FAILS.length + ' / نجح ' + PASS : '✓ كله نجح — ' + PASS + ' فحص'));
process.exit(FAILS.length ? 1 : 0);
