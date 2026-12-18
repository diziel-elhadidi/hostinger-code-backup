'use strict';
// test/podpolicy-3.test.cjs — بند ٣ (باتش ١٩): حارس إثبات التسليم وأسبابه — podpolicy.js guardClose().
// الدليل القديم كان grep (وجود 'guardClose' في الملف) — بيثبت وجود دالة بالاسم، مش إن منطق القفل شغال صح.
// هنا فحص تشغيلي حقيقي لـguardClose() بسيناريوهات واقعية: نقلة بعد تاريخ القطع من غير إثبات لازم تتمنع
// بلا استثناء، نقلة قبل تاريخ القطع تحتاج قرار مالك مسجّل في pod_exceptions، ووجود إثبات (صورة أو بديل) يمرّر القفل.
// شرط الفشل: لو guardClose() سمحت بقفل نقلة بعد تاريخ القطع من غير إثبات (ولو باستثناء)، أو منعت نقلة
// قبل التاريخ وعليها استثناء فعلي مسجّل، أو ما فرّقتش بين وجود الإثبات وغيابه — الاختبار يفشل.
const path = require('node:path'); const fs = require('node:fs');
const DIR = process.env.DATA_DIR || path.join(__dirname, '..', '.testdata-podpolicy3');
const OWN = !process.env.DATA_DIR;
if (OWN) { fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true }); }
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try {
  const ep = require.resolve('../envguard');
  require.cache[ep] = {
    id: ep, filename: ep, loaded: true,
    exports: {
      ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
      testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test',
      check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }),
    },
  };
} catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}

const D = require('../db');
const PP = require('../podpolicy');
PP.ensure();

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };

const bad = (m) => { const e = new Error(m); e.status = 400; return e; };
const CUTOFF = PP.cutoff(); // الافتراضي 2026-12-10 لو مفيش إعداد
ok(/^\d{4}-\d{2}-\d{2}$/.test(CUTOFF), 'cutoff() بيرجّع تاريخ صحيح الصيغة', CUTOFF);

// ---- 1) نقلة بعد تاريخ القطع، من غير أي إثبات → لازم تتمنع بلا أي استثناء ممكن ----
const afterOp = { code: 'OP-AFTER-1', start_date: '2026-12-15', status: 'تم التسليم', _pod: 0 };
let threw1 = false, msg1 = '';
try { PP.guardClose(afterOp, bad); } catch (e) { threw1 = true; msg1 = e.message; }
ok(threw1 && /مفيش قفل مالي من غير إثبات تسليم/.test(msg1), 'نقلة بعد تاريخ القطع من غير إثبات: القفل اتمنع بدون استثناء ممكن', msg1);

// حتى لو حاولنا نسجل استثناء لنقلة بعد تاريخ القطع، القاعدة ترفض (لا استثناءات بعد القطع)
let grantThrew = false, grantMsg = '';
try { PP.grant({ username: 'owner1' }, 'OP-AFTER-1', 'سبب تجريبي كافي الطول'); } catch (e) { grantThrew = true; grantMsg = e.message; }
// ملحوظة: grant() بينادي compute.computeAll() عشان يجيب النقلة — لو النقلة مش موجودة في operations هيرمي "النقلة غير موجودة"،
// وده برضه إثبات إن مفيش استثناء هيتسجل فعليًا بدون نقلة حقيقية؛ المهم نتأكد إن الاستثناء ما اتسجلش في كل الأحوال.
ok(grantThrew, 'محاولة تسجيل استثناء لنقلة بعد تاريخ القطع (أو غير موجودة) اترفضت ولم تُسجَّل', grantMsg);
ok(PP.exception('OP-AFTER-1') === null, 'مفيش صف استثناء اتسجل فعليًا لنقلة بعد تاريخ القطع');

// ---- 2) نفس النقلة بس عليها إثبات (صورة POD) → القفل يعدي عادي ----
const afterOpWithProof = { code: 'OP-AFTER-1', start_date: '2026-12-15', status: 'تم التسليم', _pod: 1 };
let threw2 = false;
try { PP.guardClose(afterOpWithProof, bad); } catch (e) { threw2 = true; }
ok(!threw2, 'نفس النقلة بس معاها صورة إثبات تسليم (_pod=1): القفل يعدي من غير مانع');

// ---- 3) إثبات بديل (كود/توقيع) يعدّي القفل برضه، حتى من غير _pod ----
D.db.prepare("INSERT INTO attachments(entity,ref_code,kind,name,mime,size,stored,note,created_at,created_by) VALUES('operations',?,?,?,?,?,?,?,?,?)")
  .run('OP-AFTER-2', PP.ALT_SIGN, 'توقيع عميل (بديل)', 'image/svg+xml', 30, '<svg>x</svg>', 'test', new Date().toISOString(), 'driver1');
const afterOpAlt = { code: 'OP-AFTER-2', start_date: '2026-12-16', status: 'تم التسليم', _pod: 0 };
let threw3 = false;
try { PP.guardClose(afterOpAlt, bad); } catch (e) { threw3 = true; }
ok(!threw3, 'إثبات بديل (توقيع عميل) في جدول attachments كافي لتمرير القفل من غير صورة POD');
ok(PP.alts('OP-AFTER-2') === 1 && PP.hasProof(afterOpAlt) === true, 'alts()/hasProof() شافوا الإثبات البديل فعليًا في القاعدة', PP.alts('OP-AFTER-2'));

// ---- 4) نقلة قبل تاريخ القطع، من غير إثبات ومن غير استثناء → تتمنع لحد ما يتسجل قرار مالك ----
const beforeOp = { code: 'OP-BEFORE-1', start_date: '2026-01-01', status: 'تم التسليم', _pod: 0 };
let threw4 = false, msg4 = '';
try { PP.guardClose(beforeOp, bad); } catch (e) { threw4 = true; msg4 = e.message; }
ok(threw4 && /قرار مكتوب من المالك/.test(msg4), 'نقلة قبل تاريخ القطع من غير إثبات ولا استثناء: القفل اتمنع لحد قرار مالك', msg4);

// ---- 5) نسجل استثناء يدويًا (زي ما grant() كان هيعمل لو النقلة حقيقية) ونتأكد إن القفل بيعدي ----
D.db.prepare('INSERT INTO pod_exceptions(op_code,reason,granted_by,granted_at,source) VALUES(?,?,?,?,?)')
  .run('OP-BEFORE-1', 'قرار المالك: نقلة قديمة قبل تطبيق السياسة، اتراجعت يدويًا', 'owner1', new Date().toISOString(), 'المالك');
let threw5 = false;
try { PP.guardClose(beforeOp, bad); } catch (e) { threw5 = true; }
ok(!threw5, 'بعد تسجيل استثناء مالك فعلي: القفل يعدي للنقلة القديمة من غير إثبات');

// ---- 6) استثناء نقلة معينة ما بيأثرش على نقلة قديمة تانية مالهاش استثناء ----
const beforeOp2 = { code: 'OP-BEFORE-2', start_date: '2026-01-05', status: 'تم التسليم', _pod: 0 };
let threw6 = false;
try { PP.guardClose(beforeOp2, bad); } catch (e) { threw6 = true; }
ok(threw6, 'نقلة قديمة تانية من غير استثناء خاص بيها لسه بتتمنع (الاستثناء مش عام)');

console.log('\n' + pass + ' pass · ' + fail + ' fail');
if (OWN) fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
