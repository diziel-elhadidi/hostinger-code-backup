'use strict';
// ============================================================================
// UI-144-PRCREATE-NULL — إيصال العميل: الصف كان بيتكتب بـis_test=1 في بيئة التيست،
//   وفلتر العلامات بيخفيه، فـcreate() ترجّع null والعميل يشوف «تعذر التسجيل» والمطالبة مسجلة.
//   الإصلاح (٢٨ ديسمبر ٢٠٢٦): الصف يتعلّم تيست بس لما الفلتر شغال فعلًا.
//   الفحص بينشئ إيصال حقيقي ويقيس إنه رجع ومكانه في القايمة.
//   node test/UI-144-PRCREATE-NULL.test.js
// ============================================================================
const H = require('./_evharness').boot('prcreate');
const D = H.D;
const PR = require('../paymentreceipts');
const PASS = []; const FAIL = [];
const ok = (c, l, x) => { if (c) { PASS.push(l); console.log('✓ ' + l + (x ? ' — ' + x : '')); } else { FAIL.push(l); console.log('✗ ' + l + (x ? ' — ' + x : '')); } };

H.ins('parties', { code: 'CL-PR1', name: 'عميل إيصال', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'شركة', phone: '01000000991', created_at: D.now() });
try { D.bump(); } catch (e) {}
const u = D.db.prepare('SELECT * FROM users WHERE id=?').get(H.user('pr_clerk', 'accountant', {}));

let row = null, err = null;
try { row = PR.create({ client: 'CL-PR1', amount: 1500, method: PR.METHODS[0], reference: 'REF-1' }, u); } catch (e) { err = e; }
ok(!err, 'إنشاء الإيصال عدّى', err ? String(err.message) : '');
ok(!!row && typeof row === 'object', 'create() رجّعت صف مش null', JSON.stringify(row).slice(0, 160));

const no = (row && (row.receipt_no || row.no || row.code)) || null;
ok(!!no, 'الإيصال ليه رقم', String(no));
const db = no ? D.db.prepare('SELECT * FROM payment_receipts WHERE receipt_no=?').get(no) : null;
ok(!!db, 'الصف موجود في القاعدة بالرقم اللي رجع', no || '—');

const list = PR.list({}) || [];
const arr = Array.isArray(list) ? list : (list.rows || []);
ok(arr.some((x) => String(x.receipt_no || x.no || x.code) === String(no)), 'الإيصال ظاهر في القايمة اللي الشاشة بتقراها', 'n=' + arr.length);

H.done(null, { pass: PASS.length, fail: FAIL.length });
