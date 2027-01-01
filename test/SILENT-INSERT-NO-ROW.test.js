'use strict';
// ============================================================================
// SILENT-INSERT-NO-ROW — مفيش إدراج بيرجّع كود نجاح وصفّه مش موجود.
//   البند: FND-01 — `D.insert` بـ`is_test:1` كان بيرجّع كود والصف ما بيظهرش في أي قراءة عادية.
//   التشخيص (١ يناير ٢٠٢٧): الصف **بيتكتب** فعلاً (changes=1)، والفلتر `is_test=0` اللي بيضيفه
//   `db.prepare` هو اللي بيخفيه — إلا جوه سياق العرض `D.withTest`. فالفحص هنا بيقيس الحقيقتين:
//     (١) الصف موجود على القاعدة (قراءة مباشرة من الملف).
//     (٢) ظاهر جوه سياق العرض، ومخفي بره (ده العزل المقصود، مش عيب).
//     (٣) لو الإدراج اترفض، لازم يرمي — ممنوع كود نجاح من غير صف.
//   node test/SILENT-INSERT-NO-ROW.test.js
// ============================================================================
const path = require('node:path');
const fs = require('node:fs');
const H = require('./_evharness').boot('silentins');
const D = H.D;
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 200) : '')); } else { pass++; console.log('✓ ' + l); } };

// (١) الصف بيتكتب على القاعدة — قراءة مباشرة من الملف، من غير أي فلتر
const code = D.insert('parties', { name: 'طرف موسوم تجريبي', type: 'عميل مباشر', phone: '01000000091', is_test: 1 }, 'admin');
ok(typeof code === 'string' && code.length > 0, 'الإدراج رجّع كود', code);
const { DatabaseSync } = require('node:sqlite');
const dbFile = path.join(process.env.DATA_DIR, 'app.db');
const raw = new DatabaseSync(dbFile, { readOnly: true });
const row = raw.prepare('SELECT code, is_test FROM parties WHERE code=?').get(code);
raw.close();
ok(!!row, 'الصف موجود على القاعدة بعد الإدراج', row);
ok(!!row && Number(row.is_test) === 1, 'الصف متوسم is_test=1 زي ما اتبعت', row && row.is_test);

// (٢) ظاهر جوه سياق العرض، ومخفي في القراءة العادية (العزل مقصود)
const inShow = D.withTest(() => D.db.prepare('SELECT COUNT(*) c FROM parties WHERE code=?').get(code).c);
ok(Number(inShow) === 1, 'ظاهر جوه سياق العرض (withTest)', inShow);
const plain = D.db.prepare('SELECT COUNT(*) c FROM parties WHERE code=?').get(code).c;
ok(Number(plain) === 0, 'مخفي في القراءة العادية — العزل شغال', plain);

// (٣) لو الإدراج اترفض لأي سبب، لازم يرمي مش يرجّع كود
let threw = null;
try { D.insert('parties', { name: 'بدون نوع', phone: '01000000092' }, 'admin'); } catch (e) { threw = e; }
ok(!!threw, 'إدراج مرفوض بيرمي استثناء (مش كود نجاح)', threw && (threw.code || threw.message));

console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
H.done(null, { pass, fail });
