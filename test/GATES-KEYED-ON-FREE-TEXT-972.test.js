'use strict';
// GATES-KEYED-ON-FREE-TEXT-972 — البوابات مفتاحها مفتاح حالة موحّد (statuskeys) مش مقارنة نص حر بالحرف.
//   التلات مواضع اللي كانت بتقارن نص: نوع الطرف «فرد» (credit-gate) · اعتماد المستند «معتمد» (licgate) ·
//   كلمة وضع البوابة «منع/إيقاف/تحذير» (warngate). أي حالة غير معروفة = فشل مقفول.
const fs = require('node:fs');
const path = require('node:path');
const DIR = path.join(require('node:os').homedir(), '.dz-test-gates972');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true,
  exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
    testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test',
    check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}
const G = require('../gates');
const SK = require('../statuskeys');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };

// ===== ١) نوع الطرف: «فرد» من دالة واحدة، مش نص حر =====
const ind = (p) => G.isIndividualParty(p);
ok(ind({ type: 'فرد' }) === true, '١) نوع «فرد» = فرد', ind({ type: 'فرد' }));
ok(ind({ type: ' فرد ' }) === true, '٢) « فرد » بمسافات = فرد (تطبيع)', ind({ type: ' فرد ' }));
ok(ind({ type: 'عميل فرد' }) === true, '٣) «عميل فرد» فيه «فرد» = فرد', ind({ type: 'عميل فرد' }));
ok(ind({ tax_class: 'فرد' }) === true, '٤) التصنيف الضريبي «فرد» = فرد', ind({ tax_class: 'فرد' }));
ok(ind({ type: 'شركة', tax_class: 'مسجل' }) === false, '٥) شركة مسجلة ≠ فرد', ind({ type: 'شركة' }));
ok(ind({}) === false && ind(null) === false, '٦) طرف فاضي/معدوم ≠ فرد (مفيش تخمين)', [ind({}), ind(null)]);

// ===== ٢) اعتماد المستند: مفتاح حالة مش نص «معتمد» =====
const doc = (r) => G.isApprovedDoc(r);
ok(doc({ review: 'معتمد' }) === true, '٧) مراجعة «معتمد» = معتمد', doc({ review: 'معتمد' }));
// «معتمدة» (مؤنث) مش في قايمة المفاتيح المعتمدة في statuskeys — البوابة بترفضها (فشل مقفول).
// مسجّل كملاحظة لـmain: لو الشاشة بتكتب «معتمدة» فعلًا، دي محتاجة قرار إضافة مرادف، مش تعديل صامت.
ok(doc({ review: 'معتمدة' }) === false, '٨) «معتمدة» مش مفتاح معتمد ⇒ مرفوض (فشل مقفول، مسجّل كملاحظة)', doc({ review: 'معتمدة' }));
ok(doc({ review: 'تم الاعتماد' }) === true, '٩) «تم الاعتماد» = معتمد', doc({ review: 'تم الاعتماد' }));
ok(doc({ review: 'مرفوض' }) === false, '١٠) «مرفوض» ≠ معتمد', doc({ review: 'مرفوض' }));
ok(doc({ review: 'قيد المراجعة' }) === false, '١١) «قيد المراجعة» ≠ معتمد', doc({ review: 'قيد المراجعة' }));
ok(doc({ status: 'معتمد' }) === true, '١٢) لو مفيش review بيرجع للحالة', doc({ status: 'معتمد' }));

// ===== ٣) كلمات وضع البوابة =====
const mw = (w) => G.modeWord(w);   // modeWord عايشة في gates.js (نفس القاعدة الموحّدة)
ok(mw('منع') === 'block' && mw(' منع ') === 'block', '١٣) «منع» = منع (مع المسافات)', [mw('منع'), mw(' منع ')]);
ok(mw('إيقاف') === 'off' && mw('ايقاف') === 'off', '١٤) «إيقاف» و«ايقاف» (همزة/بدون) = إيقاف', [mw('إيقاف'), mw('ايقاف')]);
ok(mw('تحذير') === 'warn', '١٥) «تحذير» = تحذير', mw('تحذير'));
ok(mw('on') === 'block' && mw('off') === 'off' && mw('warn') === 'warn', '١٦) المكافئ الإنجليزي شغال', [mw('on'), mw('off'), mw('warn')]);
ok(mw('') === '' && mw('كلام فاضي') === '', '١٧) نص مش معروف = فاضي (مفيش تخمين)', [mw(''), mw('كلام فاضي')]);

// ===== ٤) الحالة غير المعروفة = فشل مقفول =====
const ack = (st) => G.canAcknowledgeCustody({ code: 'OP-1', status: st });
ok(ack('تم التسليم').ok === true, '١٨) حالة معروفة ⇒ مسموح', ack('تم التسليم'));
ok(ack('ملغاة').ok === false && ack('ملغاة').code === 'TRIP_CANCELLED', '١٩) ملغاة ⇒ ممنوع بسبب', ack('ملغاة'));
ok(ack('حالة مخترعة').ok === false && ack('حالة مخترعة').code === 'UNKNOWN_STATUS', '٢٠) حالة غير معروفة ⇒ ممنوع (فشل مقفول)', ack('حالة مخترعة'));
ok(!!SK.resolveStatusKey && SK.resolveStatusKey('معتمد').key === 'approved', '٢١) المفتاح الموحّد بيرجّع approved', SK.resolveStatusKey('معتمد'));

console.log('\nGATES-KEYED-ON-FREE-TEXT-972: ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
