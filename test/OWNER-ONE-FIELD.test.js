'use strict';
// ============================================================================
// OWNER-ONE-FIELD — حقل واحد ظاهر اسمه «المالك» (قرار محمد ١ يناير ٢٠٢٧، ٣٢٨٧٢٧٤٣٤ + توضيح ٣٢٨٧٣٥٦٨٤)
//
// القرار: «المورد» و«المالك» واحد ⇒ عمود واحد ظاهر. و`owner1` يتشال من الفورم،
// القيمة تتحفظ في العمود الأساسي، والتاني يتزامن معاه في الكود.
// ⚠ الوكيل دور تاني خالص — ممنوع أي دمج بينه وبين المالك.
//
// الدليل هنا:
//   ١) الفورم: owner1 مش ظاهر (noform) · الحقل الظاهر اسمه «المالك» · مفيش حقل ظاهر اسمه «المورد».
//   ٢) الحفظ: كتابة supplier بتكتب owner1 نفس القيمة، والعكس.
//   ٣) الوكيل مستقل: كتابة agent مابتلمسش supplier/owner1، وكتابة supplier مابتلمسش agent.
//   ٤) المالك التاني (owner2) مستقل — مبيتلمسش.
//
//   node test/OWNER-ONE-FIELD.test.js
// ============================================================================
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const H = require('./_evharness').boot('ownerone');
const D = H.D;

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x === undefined ? '' : ' — ' + JSON.stringify(x))); } };

const M = require(path.join(ROOT, 'meta.js'));

const fields = M.entities.trucks.fields;
const byKey = (k) => fields.find((f) => f.k === k) || null;
const visible = fields.filter((f) => !f.noform && !f.hidden);

// ١) الفورم
const o1 = byKey('owner1');
ok(!!o1 && o1.noform === true, '١أ) owner1 اتشال من الفورم (noform)', o1 && { noform: !!o1.noform });
ok(!visible.some((f) => f.k === 'owner1'), '١ب) مفيش حقل ظاهر اسمه owner1');
const sup = byKey('supplier');
ok(!!sup && sup.l === 'المالك', '١ج) الحقل الظاهر اسمه «المالك»', sup && sup.l);
ok(!visible.some((f) => String(f.l || '').indexOf('المورد') >= 0), '١د) مفيش حقل ظاهر لسه اسمه «المورد»', visible.filter((f) => String(f.l || '').indexOf('المورد') >= 0).map((f) => f.l));
ok(visible.filter((f) => f.k === 'supplier').length === 1, '١هـ) حقل مالك واحد ظاهر بس');

// ٢) الحفظ: الكتابة بتزامن الاتنين
const U = H.user('owadmin', 'admin');
const insTruck = (code, extra) => D.insert('trucks', Object.assign({ code, head_plate: 'ط ل ع 12' + code.slice(-2), status: 'متاحة' }, extra || {}), U);
insTruck('TR-OW1', { supplier: 'P-OW1' });
let t = D.db.prepare('SELECT supplier, owner1, owner2, agent FROM trucks WHERE code=?').get('TR-OW1') || {};
ok(t.supplier === 'P-OW1' && t.owner1 === 'P-OW1', '٢أ) كتابة supplier كتبت owner1 نفس القيمة', t);
D.update('trucks', 'TR-OW1', { supplier: 'P-OW2' }, U);
t = D.db.prepare('SELECT supplier, owner1 FROM trucks WHERE code=?').get('TR-OW1') || {};
ok(t.supplier === 'P-OW2' && t.owner1 === 'P-OW2', '٢ب) تغيير supplier غيّر owner1 معاه', t);
D.update('trucks', 'TR-OW1', { owner1: 'P-OW3' }, U);
t = D.db.prepare('SELECT supplier, owner1 FROM trucks WHERE code=?').get('TR-OW1') || {};
ok(t.supplier === 'P-OW3' && t.owner1 === 'P-OW3', '٢ج) كتابة owner1 من كود قديم بتكتب supplier كمان', t);

// ٣) الوكيل مستقل
D.update('trucks', 'TR-OW1', { agent: 'A-OW1' }, U);
t = D.db.prepare('SELECT supplier, owner1, agent FROM trucks WHERE code=?').get('TR-OW1') || {};
ok(t.agent === 'A-OW1' && t.supplier === 'P-OW3' && t.owner1 === 'P-OW3', '٣أ) كتابة الوكيل مالمستش المالك', t);
D.update('trucks', 'TR-OW1', { supplier: 'P-OW4' }, U);
t = D.db.prepare('SELECT supplier, owner1, agent FROM trucks WHERE code=?').get('TR-OW1') || {};
ok(t.agent === 'A-OW1', '٣ب) تغيير المالك مالمسش الوكيل', t);
ok(byKey('agent') !== byKey('supplier') && byKey('agent').k === 'agent', '٣ج) الوكيل عمود تاني مستقل عن حقل المالك');

// ٤) المالك التاني مستقل
D.update('trucks', 'TR-OW1', { owner2: 'P-OW5' }, U);
t = D.db.prepare('SELECT supplier, owner1, owner2 FROM trucks WHERE code=?').get('TR-OW1') || {};
ok(t.owner2 === 'P-OW5' && t.supplier === 'P-OW4' && t.owner1 === 'P-OW4', '٤) owner2 مستقل — مالوش علاقة بتزامن المالك الأساسي', t);

console.log('RESULT OWNER-ONE-FIELD pass=' + pass + ' fail=' + fail);
try { H.done(null, { pass: pass, fail: fail }); } catch (e) { }
process.exit(fail ? 1 : 0);
