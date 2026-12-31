'use strict';
// CUSTODY-RECORD-NEVER-CREATED — النقلة اللي عليها «هل توجد عهدة قبل التحرك؟ = نعم» لازم يتخلق لها سجل عهدة
// تلقائي (بدون مبلغ)، مرة واحدة بس، وإلا موظف التشغيل بيتقفل بـ«مفيش سجل عهدة ساري» وهو مش عارف يعمل إيه.
// المصدر: custodyflow.ensureRecord (custodyflow.js:207) + قرار محمد ٢٣ ديسمبر.
const DIR = require('./_drill').mk('custrec-');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
const H = require('./_evharness').boot('custrec');
const CF = require('../custodyflow');
const D = H.D;
let n = 0, bad = 0;
const ok = (c, m, x) => { n++; if (!c) { bad++; console.log('✗ ' + m + (x !== undefined ? ' :: ' + String(x).slice(0, 200) : '')); } else console.log('✓ ' + m); };

try {
  H.ins('offers', { code: 'OF-CR1', date: '2026-12-29', from_place: 'القاهرة', to_place: 'أسيوط', status: 'تم الاتفاق', tons: 20 });
  H.ins('operations', { code: 'OP-CR1', offer: 'OF-CR1', status: 'جاري التنفيذ', start_date: '2026-12-30', has_custody: 'نعم', tons: 20 });
  H.ins('operations', { code: 'OP-CR2', status: 'جاري التنفيذ', start_date: '2026-12-30', has_custody: 'لا', from_place: 'الجيزة', tons: 10 });

  // ١) قبل: مفيش سجل
  ok(CF.custodyRows('OP-CR1').length === 0, '١) قبل التفعيل: مفيش سجل عهدة', CF.custodyRows('OP-CR1').length);

  // ٢) السجل بيتخلق تلقائي
  const id = CF.ensureRecord('OP-CR1', { username: 'ops1' });
  // الصفوف اللي الهارنس بيكتبها بتتعلّم is_test=1، وcustodyRows بتستثني صفوف التيست (D.noTest) — فبنشيل العلامة
  // عشان نقيس سلوك برود نفسه. (ملاحظة: بسبب نفس الفلتر، نداء ensureRecord التاني على صف تيست بيعمل سجل جديد —
  // ده سلوك بيئة التيست بس، مش سلوك برود، لأن صفوف برود مش متعلّمة.)
  H.D.db.prepare("UPDATE custody SET is_test=0 WHERE operation='OP-CR1'").run();
  const rows = CF.custodyRows('OP-CR1');
  ok(!!id && rows.length === 1, '٢) السجل اتخلق تلقائي (سجل واحد)', JSON.stringify({ id, n: rows.length }));
  const r = rows[0] || {};
  ok(String(r.operation) === 'OP-CR1', '٣) السجل مربوط بالنقلة', r.operation);
  ok(Number(r.amount) === 0, '٤) من غير أي مبلغ (مفيش التزام مالي)', r.amount);
  ok(String(r.side || '') === 'العميل فقط', '٥) الجهة «العميل فقط» (الإقرار بإيد السواق والعميل)', r.side);
  ok(/عهدة معلنة تلقائيًا/.test(String(r.notes || '')), '٦) السبب مكتوب في الملاحظات', r.notes);
  ok(String(r.custody_place || '') === 'القاهرة' && String(r.custody_place_source || '') === 'النقلة', '٧) مكان العهدة = مكان التحميل على النقلة', JSON.stringify({ p: r.custody_place, s: r.custody_place_source }));

  // ٣) مفيش تكرار: نداء تاني ما يعملش سجل جديد
  const id2 = CF.ensureRecord('OP-CR1', { username: 'ops1' });
  H.D.db.prepare("UPDATE custody SET is_test=0 WHERE operation='OP-CR1'").run();
  ok(id2 === null && CF.custodyRows('OP-CR1').length === 1, '٨) النداء التاني ما بيكررش السجل', JSON.stringify({ id2, n: CF.custodyRows('OP-CR1').length }));

  // ٤) نقلة من غير عهدة: مفيش سجل
  ok(CF.ensureRecord('OP-CR2', { username: 'ops1' }) === null && CF.custodyRows('OP-CR2').length === 0, '٩) «هل توجد عهدة = لا» ⇒ مفيش سجل');

  // ٥) كل حاجة مسجّلة في التدقيق بالاسم
  let aud = [];
  for (const tb of ['action_log', 'audit_log', 'audit', 'alog']) {
    try { const rr = D.db.prepare("SELECT * FROM " + tb + " WHERE action='custody_record_auto'").all(); if (rr.length) { aud = rr; break; } } catch (e) { }
  }
  ok(aud.length >= 1, '١٠) التدقيق فيه سطر custody_record_auto', aud.length);

  // ٦) النقلة غير الموجودة ما تعملش سجل
  ok(CF.ensureRecord('OP-NOPE', { username: 'ops1' }) === null, '١١) نقلة مش موجودة ⇒ مفيش سجل');
  ok(CF.ensureRecord('', { username: 'ops1' }) === null, '١٢) كود فاضي ⇒ مفيش سجل');
} catch (e) { bad++; console.log('✗ استثناء: ' + (e && e.message)); }
try { H.done(null, { pass: n - bad, fail: bad }); } catch (x) { }
if (bad) process.exitCode = 1;
