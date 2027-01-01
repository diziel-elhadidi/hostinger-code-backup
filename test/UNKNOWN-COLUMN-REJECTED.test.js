'use strict';
// ============================================================================
// UNKNOWN-COLUMN-REJECTED — الكتابة بعمود مش معرّف تترفض بخطأ، مش تتسقط في صمت
// (أمر main ١ يناير ٢٠٢٧ · بند OFFER-PRICE-FIELD-NAME-SILENT)
//   الإدخال كان بيرفض · التعديل كان بيسقط في صمت ⇒ الكتابة بعمود غلط بتضيع من غير أثر.
//   node test/UNKNOWN-COLUMN-REJECTED.test.js
// ============================================================================
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const H = require('./_evharness').boot('unkcol');
const D = H.D;
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x === undefined ? '' : ' — ' + JSON.stringify(x))); } };
const U = H.user('unkadmin', 'admin');

// ١) الإدخال
let e1 = null; try { D.insert('offers', { code: 'OF-UNK1', client: 'X', client_price: 999, date: '2027-01-01' }, U); } catch (e) { e1 = e; }
ok(!!e1 && /UNKNOWN-COLUMN/.test(String(e1.message)), '١) إدخال بعمود مش معرّف (client_price) بيترفض', e1 && e1.message.slice(0, 60));
ok(!!e1 && Array.isArray(e1.columns) && e1.columns.indexOf('client_price') >= 0, '٢) الخطأ بيسمّي العمود', e1 && e1.columns);

// ٢) التعديل
H.ins('offers', { code: 'OF-UNK2', client: 'X', price: 100, date: '2027-01-01' });
let e2 = null; try { D.update('offers', 'OF-UNK2', { client_price: 500 }, U); } catch (e) { e2 = e; }
ok(!!e2 && /UNKNOWN-COLUMN/.test(String(e2.message)), '٣) تعديل بعمود مش معرّف بيترفض (كان بيسقط في صمت)', e2 && e2.message.slice(0, 60));
ok(!!e2 && e2.status === 400, '٤) الخطأ بيرد ٤٠٠', e2 && e2.status);
const row = D.db.prepare('SELECT price FROM offers WHERE code=?').get('OF-UNK2') || {};
ok(row.price === 100, '٥) الصف ماتغيّرش — مفيش كتابة نص-نص', row);

// ٣) العمود الصح بيعدي عادي
let e3 = null; try { D.update('offers', 'OF-UNK2', { price: 101 }, U); } catch (e) { e3 = e; }
ok(!e3, '٦) التعديل بعمود معرّف بيعدي', e3 && e3.message);
const row2 = D.db.prepare('SELECT price FROM offers WHERE code=?').get('OF-UNK2') || {};
ok(row2.price === 101, '٧) والقيمة اتكتبت', row2);

console.log('RESULT UNKNOWN-COLUMN-REJECTED pass=' + pass + ' fail=' + fail);
try { H.done(null, { pass: pass, fail: fail }); } catch (e) { }
process.exit(fail ? 1 : 0);
