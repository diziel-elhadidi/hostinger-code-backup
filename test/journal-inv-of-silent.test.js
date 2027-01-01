'use strict';
// ── سبب تعديل التيست (M-268 · ١ يناير ٢٠٢٧ · فرع claude/project-thread-lh1o99 · كوميت 7318cc865) ──
//   اتغير إيه: فحص ٢ كان «جدول الفواتير الغايب متسجل في missingLedger» ⇒ بقى «الجدول اتعمل ومفيش ناقص». فحص ٣ بقى يعمل DROP قبل ما يركّب الجدول البايظ.
//   ليه: قرار محمد M-223: مفيش رقم جنبه «ناقص» — الجدول الغايب يتعمل ويتقري، والخطأ الحقيقي يرمي (فحص ٣ ماتغيرش في حكمه).
//   القياس المستقل: journal.js من release 59a6663d3 ⇒ ٤/٢.
// ============================================================================
// test/journal-inv-of-silent.test.js — JOURNAL-INV-OF-SILENT
//   العيب: journal.js كان بيقرا الفواتير الصادرة في `catch (e) {}` فاضي. لو القراءة فشلت، خريطة
//   الفواتير تفضل فاضية فالدفتر يحسب الإجمالي/الضريبة لوحده ⇒ **رقمين لنفس النقلة** (عكس قرار ١٩ ديسمبر
//   إن الفاتورة هي المرجع في الضريبة).
//   الحل: جدول ناقص ⇒ يتسجل في missingLedger · أي خطأ تاني ⇒ يطلع بصوت عالي (fail-closed).
//   node test/journal-inv-of-silent.test.js
// ============================================================================
const D0 = require('./_drill').mk('jrnlinv');
process.env.DATA_DIR = D0;
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (x ? ' :: ' + x : '')); } };

(async () => {
  try {
    const D = require('../db');
    const J = require('../journal');

    // ١) الحالة السليمة: القراءة بتنجح ومفيش جداول ناقصة متسجلة
    let b1 = null, e1 = null;
    try { b1 = J.build(); } catch (e) { e1 = e; }
    ok('١) بناء الدفتر بينجح في الحالة السليمة', !e1, e1 && String(e1.message));
    ok('١) مفيش جداول ناقصة متسجلة', Array.isArray(J.missingLedger()) && J.missingLedger().length === 0, JSON.stringify(J.missingLedger()));

    // ٢) جدول الفواتير مش موجود خالص ⇒ الدفتر مايكسرش، والتخطي **مسجّل** مش صامت
    D.db.prepare('DROP TABLE IF EXISTS invoices').run();
    let b2 = null, e2 = null;
    try { b2 = J.build(); } catch (e) { e2 = e; }
    ok('٢) جدول ناقص مايكسرش الدفتر', !e2, e2 && String(e2.message));
    // ١ يناير ٢٠٢٧ (C-LAZY-TABLES-SILENT-EMPTY): الجدول الغايب بيتعمل من schema.sql والقراية تتعاد،
    // فمفيش تخطي يتسجل — الفاتورة تفضل المرجع (قبل كده: «مسجّل في missingLedger» والقيود ناقصة).
    ok('٢) جدول الفواتير اتعمل تاني بدل التخطي', Number(D.db.prepare("SELECT count(*) c FROM sqlite_master WHERE type='table' AND name='invoices'").get().c) === 1);
    ok('٢) مفيش جدول متسجل ناقص', J.missingLedger().length === 0, JSON.stringify(J.missingLedger()));

    // ٣) خطأ حقيقي (جدول موجود بعمود ناقص) ⇒ يطلع بصوت عالي، مش أرقام غلط في السكوت
    D.db.prepare('DROP TABLE IF EXISTS invoices').run();
    D.db.prepare('CREATE TABLE invoices (code TEXT)').run();
    let e3 = null, b3 = null;
    try { b3 = J.build(); } catch (e) { e3 = e; }
    ok('٣) خطأ حقيقي بيرمي (fail-closed)', !!e3, e3 ? String(e3.message).slice(0, 120) : 'مرجعش خطأ — أرقام غلط في السكوت');

    console.log('journal-inv-of-silent: ' + pass + ' pass, ' + fail + ' fail');
    process.exit(fail ? 1 : 0);
  } catch (e) { console.log('SETUP_FAIL ' + (e && e.stack || e)); process.exit(1); }
})();
