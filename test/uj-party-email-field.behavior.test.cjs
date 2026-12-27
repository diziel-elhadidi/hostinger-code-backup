'use strict';
// UJ-PARTY-EMAIL — بريد الطرف: لازم يكون حقل في الأطراف (الفورم بيتبني منه) وبيتحفظ فعلًا في القاعدة.
// العيب (قبل afe45cd9): جدول parties مالوش عمود email خالص، والحقل مش في تعريف الأطراف،
// فحساب البوابة كان مستحيل يتبعت ببريد. التيست بيقيس الحقل والقيمة المحفوظة، مش نص الكود.
//   node test/uj-party-email-field.behavior.test.cjs
const H = require('./_ujops');
const { D } = H.boot('partyemail');
const M = require('../meta');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 240) : '')); } else { pass++; console.log('✓ ' + l); } };

// ١) الحقل في تعريف الأطراف (الشاشة بتبني الفورم منه)
const fields = ((M.entities.parties || {}).fields || []).map((f) => f.k);
ok(fields.includes('email'), 'UJ-PARTY-EMAIL: «email» حقل في تعريف الأطراف', fields.filter((k) => /mail/.test(k)));

// ٢) القيمة بتتحفظ فعلًا وبتترجع
let saved = null, err = null;
try {
  D.db.prepare("INSERT INTO parties(code,name,type,email,status) VALUES('PE-1','طرف بريد','عميل','party@example.test','قائم')").run();
  saved = D.db.prepare("SELECT email FROM parties WHERE code='PE-1'").get();
} catch (e) { err = String((e && e.message) || e); }
ok(!!saved && String(saved.email || '') === 'party@example.test', 'UJ-PARTY-EMAIL: بريد الطرف بيتحفظ ويرجع من القاعدة', { saved, err });

// ٣) التعديل كمان بيحفظ البريد (مش الإضافة بس)
let upd = null;
try {
  D.db.prepare("UPDATE parties SET email=? WHERE code='PE-1'").run('new@example.test');
  upd = D.db.prepare("SELECT email FROM parties WHERE code='PE-1'").get();
} catch (e) { upd = null; }
ok(!!upd && String(upd.email || '') === 'new@example.test', 'UJ-PARTY-EMAIL: تعديل البريد بيحل محل القديم', upd);

console.log('\n' + (fail ? '✗' : '✓') + ' UJ-PARTY-EMAIL: ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
