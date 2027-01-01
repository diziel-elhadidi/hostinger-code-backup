'use strict';
// test/uj-38-i18n4-names.test.js — بند ٣٨ (UJ-I18N-4): أسماء الأطراف عربي وإنجليزي.
//   القاعدة (قرار محمد ١٥ ديسمبر + قرار المستخدم ١٩ ديسمبر): الاسمين بيتحفظوا من أول لحظة،
//   الاسم الأصلي ما بيتغيّرش، ومفيش إنجليزي مُختلَق آليًا (بطّلنا التوليد عشان «Batats»).
//   node test/uj-38-i18n4-names.test.js
const S = require('./_ujseed');
const { D } = S('uj38');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 300) : '')); } else { pass++; console.log('✓ ' + l); } };

const NM = require('../names');

// ===== ١) الاسم العربي وحده: بيتحفظ عربي، والإنجليزي بيفضل فاضي (مفيش نطق مكسّر) =====
const p1 = D.insert('parties', { name: 'شركة النور للنقل', type: 'عميل مباشر', phone: '01000000031' }, 'qa-38');
const code1 = typeof p1 === 'string' ? p1 : p1.code;
const r1 = D.getRow('parties', code1);
ok(r1.name_ar === 'شركة النور للنقل', 'الاسم العربي اتحفظ زي ما هو', r1.name_ar);
ok(!r1.name_en, 'الإنجليزي ما اتولّدش آليًا (فاضي بدل نطق مكسّر)', r1.name_en);
ok(r1.name === 'شركة النور للنقل', 'الاسم الأصلي ما اتغيّرش', r1.name);

// ===== ٢) الاسمين مع بعض: بيتحفظوا زي ما اتكتبوا =====
const p2 = D.insert('parties', { name: 'Al Nour Transport', name_ar: 'شركة النور للنقل', name_en: 'Al Nour Transport', type: 'عميل مباشر', phone: '01000000032' }, 'qa-38');
const code2 = typeof p2 === 'string' ? p2 : p2.code;
const r2 = D.getRow('parties', code2);
ok(r2.name_ar === 'شركة النور للنقل' && r2.name_en === 'Al Nour Transport', 'النسختين اتحفظوا مع بعض', { ar: r2.name_ar, en: r2.name_en });

// ===== ٣) تعديل العربي ما بيمسحش الإنجليزي المكتوب بيد =====
D.update('parties', code2, { name_ar: 'شركة النور للنقل الثقيل' }, 'qa-38');
const r3 = D.getRow('parties', code2);
ok(r3.name_ar === 'شركة النور للنقل الثقيل', 'تعديل الاسم العربي اتحفظ');
ok(r3.name_en === 'Al Nour Transport', 'الإنجليزي المكتوب بيد ما اتغيّرش مع تعديل العربي', r3.name_en);

// ===== ٤) العرض بلغة المستخدم، والأصل محفوظ =====
ok(NM.disp(r2, 'en') === 'Al Nour Transport', 'العرض بالإنجليزي بياخد النسخة الإنجليزية');
ok(NM.disp(r2, 'ar') === 'شركة النور للنقل', 'العرض بالعربي بياخد النسخة العربية');
ok(NM.disp(r1, 'en') === 'شركة النور للنقل', 'لو الإنجليزي فاضي، بيعرض العربي بدل ما يعرض فاضي');
ok(typeof NM.translit === 'function' && NM.translit('محمد') === 'Mohamed', 'أداة التحويل الصوتي موجودة للاستخدام اليدوي', NM.translit && NM.translit('محمد'));

// ===== ٥) كل جدول فيه name_ar فيه name_en =====
const tables = D.db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((r) => r.name);
const missing = [];
for (const t of tables) {
  let cols = []; try { cols = D.db.prepare('PRAGMA table_info("' + t + '")').all().map((c) => c.name); } catch (e) { continue; }
  if (cols.includes('name_ar') && !cols.includes('name_en')) missing.push(t);
}
ok(missing.length === 0, 'كل جدول فيه name_ar عنده name_en كمان', missing);

console.log('\n' + (fail ? '✗' : '✓') + ' 38 (UJ-I18N-4): ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
