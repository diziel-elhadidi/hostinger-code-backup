'use strict';
// ============================================================================
// TEST-CONTEXT-CREATE-INVISIBLE (٢ يناير ٢٠٢٧)
// ----------------------------------------------------------------------------
// الصف اللي بيتوسم is_test=1 في سياق تيست (reqCtx.is_test، وده بيحصل لأي حساب
// عليه is_test=1 — server.js) كان بيختفي **عن اللي عمله** لو قرأ بره نفس السياق:
// D.insert بيرجّع الكود، والصف موجود في القاعدة، وكل قراءة عبر D.db بترجّع صفر —
// من غير أي خطأ. عيلة «الفشل الصامت» اللي ممنوعة في المشروع.
//
// قرار main: العزل يفضل زي ما هو (الصف بيتوسم ١ — قاعدة بيانات محمد)، و:
//  (أ) يتكتب سطر تدقيق صريح: test_context_create.
//  (ب) اللي عمل الصف يشوف صفوفه هو — في القراءة، مش في الكتابة.
//  (ج) باقي المستخدمين لسه مايشوفوهوش، والإنشاء مايترفضش.
//
// التيست بيثبت التلاتة على قاعدة حقيقية ودالة الإدراج/القراءة الحقيقية:
//  ١) الإدراج في سياق تيست ⇒ is_test = 1 (القاعدة ما اتغيّرتش) + بيرجّع كود.
//  ٢) صاحبه بيشوفه من جلسة عادية (reqCtx من غير is_test).
//  ٣) مستخدم تاني مايشوفهوش.
//  ٤) سطر التدقيق test_context_create موجود باسم الصف.
//   node test/TEST-CONTEXT-CREATE-VISIBLE.test.js
// ============================================================================
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-test-tctx-'));
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR;
const D = require('../db');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const inCtx = (ctx, fn) => D.reqCtx.run(ctx, fn);

// ١) الإدراج في سياق تيست
let code = null;
inCtx({ is_test: true, username: 'test_creator' }, () => { code = D.insert('parties', { name: 'طرف سياق تيست', type: 'عميل مباشر', status: 'نشط' }, 'test_creator'); });
ok(!!code, '١) الإدراج رجّع كود صف', code);
const raw = D.withTest(() => D.db.prepare('SELECT is_test FROM parties WHERE code=?').get(code));
ok(raw && Number(raw.is_test) === 1, '١-ب) الصف اتكتب بـis_test = 1 (قاعدة البيانات ما اتغيّرتش)', raw);

// ٢) صاحبه بيشوفه من جلسة عادية
const seenByOwner = inCtx({ username: 'test_creator' }, () => D.db.prepare('SELECT code FROM parties WHERE code=?').get(code));
ok(!!seenByOwner, '٢) صاحب الصف بيشوفه من جلسة عادية (كان بيختفي عنه)', seenByOwner);

// ٣) مستخدم تاني مايشوفهوش
const seenByOther = inCtx({ username: 'other_user' }, () => D.db.prepare('SELECT code FROM parties WHERE code=?').get(code));
ok(!seenByOther, '٣) مستخدم تاني مايشوفهوش — العزل زي ما هو', seenByOther);

// ٣-ب) والقراءة بلا سياق (سكربت/خدمة) ما بتشوفهوش
ok(!D.db.prepare('SELECT code FROM parties WHERE code=?').get(code), '٣-ب) قراءة بلا مستخدم ما بتشوفهوش');

// ٤) سطر التدقيق
const aud = D.withTest(() => D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='test_context_create' AND entity='parties' AND code=?").get(code));
ok(aud && +aud.c >= 1, '٤) سطر تدقيق test_context_create اتكتب باسم الصف', aud && aud.c);

// ٥) صف عادي (بره سياق تيست) ما بيتوسمش وما بيتكتبلوش سطر تيست
let code2 = null;
inCtx({ username: 'real_user' }, () => { code2 = D.insert('parties', { name: 'طرف عادي', type: 'عميل مباشر', status: 'نشط' }, 'real_user'); });
const raw2 = D.db.prepare('SELECT is_test FROM parties WHERE code=?').get(code2);
ok(raw2 && Number(raw2.is_test) === 0, '٥) الصف العادي is_test = 0 زي الأول', raw2);
const aud2 = D.withTest(() => D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='test_context_create' AND code=?").get(code2));
ok(aud2 && +aud2.c === 0, '٥-ب) ومفيش سطر تيست على الصف العادي', aud2 && aud2.c);

console.log('\nالنتيجة: نجح ' + pass + ' · فشل ' + fail);
if (fail) process.exitCode = 1;
