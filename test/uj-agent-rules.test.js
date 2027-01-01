'use strict';
// ============================================================================
// UJ-AQA-7 · 7.1 · 7.2 · 7.3 — رولز الاستقطاب على محرك candrules
//   node test/uj-agent-rules.test.js
// ============================================================================
const path = require('node:path');
const fs = require('node:fs');

const DIR = path.join(__dirname, '..', '.testdata-ujrules');
fs.rmSync(DIR, { recursive: true, force: true });
fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR;
process.env.NODE_ENV = 'test';

try {
  const ep = require.resolve('../envguard');
  require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: {
    ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {},
    drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test',
    envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }),
  } };
} catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}

const D = require('../db');
const CR = require('../candrules');
const AR = require('../agentrules');

let pass = 0, fail = 0;
const t = async (label, fn) => { try { await fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };

// --- وكيل مستنداته كاملة + شروط تفضيلية محققة
const AG_OK = 'AG-R1';
D.db.prepare("INSERT INTO agents(code,name,phone,status,track,join_date,trip_pct,notes) VALUES(?,?,?,?,?,?,?,?)")
  .run(AG_OK, 'وكيل مكتمل', '01000000301', 'نشط', 'عام', '2026-11-01', 3, 'ملاحظات');
const mkSignup = (name, phone, note) => Number(D.db.prepare("INSERT INTO signups(user_id,kind,name,phone,note,status,created_at) VALUES(0,'agent',?,?,?,'جديد',?)").run(name, phone, note || null, D.now()).lastInsertRowid);
const S1 = mkSignup('وكيل مكتمل', '01000000301', 'من إحالة');
const doc = (sid, title, status) => Number(D.db.prepare("INSERT INTO signup_docs(signup_id,title,status,stored) VALUES(?,?,?,'f.pdf')").run(sid, title, status).lastInsertRowid);
doc(S1, 'السجل التجاري', 'معتمد');
doc(S1, 'البطاقة الضريبية', 'معتمد');

// --- وكيل ناقص مستند إجباري (مفيش بطاقة ضريبية)
const AG_MISS = 'AG-R2';
D.db.prepare("INSERT INTO agents(code,name,phone,status,track,join_date,trip_pct) VALUES(?,?,?,?,?,?,?)")
  .run(AG_MISS, 'وكيل ناقص', '01000000302', 'نشط', 'عام', '2026-11-01', 3);
const S2 = mkSignup('وكيل ناقص', '01000000302');
doc(S2, 'السجل التجاري', 'معتمد');

// --- وكيل بموبايل مكرر (مانع): بيكرر موبايل وكيل تاني مسجّل قبله
const AG_OLD = 'AG-R0';
D.db.prepare("INSERT INTO agents(code,name,phone,status,track,join_date,trip_pct) VALUES(?,?,?,?,?,?,?)")
  .run(AG_OLD, 'وكيل قديم', '01000000399', 'نشط', 'عام', '2026-10-01', 3);
const AG_DUP = 'AG-R3';
D.db.prepare("INSERT INTO agents(code,name,phone,status,track,join_date,trip_pct) VALUES(?,?,?,?,?,?,?)")
  .run(AG_DUP, 'وكيل مكرر', '01000000399', 'نشط', 'عام', '2026-11-05', 3); // نفس موبايل AG_OLD

(async () => {
  await t('UJ-AQA-7 الافتراضي فيه شروط إجبارية للوكيل (السجل التجاري + البطاقة الضريبية + موبايل)', () => {
    const rows = CR.list().rules.filter((r) => r.kind === 'agent');
    const mand = rows.filter((r) => r.level === 'mandatory').map((r) => r.field + ':' + (r.value || ''));
    ok(mand.some((m) => m === 'doc_ok:السجل التجاري'), 'السجل التجاري مش إجباري');
    ok(mand.some((m) => m === 'doc_ok:البطاقة الضريبية'), 'البطاقة الضريبية مش إجبارية');
    ok(mand.some((m) => m === 'phone:'), 'الموبايل مش إجباري');
  });

  await t('UJ-AQA-7 وكيل مستنداته كاملة: مفيش إجباري ناقص → قبول', () => {
    const d = AR.decide(AG_OK);
    ok(d.ok, 'الوكيل مش موجود');
    ok(d.mandatory_missing.length === 0, 'إجباري ناقص: ' + JSON.stringify(d.mandatory_missing));
    ok(d.decision === 'accept' && d.can_accept === true, 'القرار: ' + d.decision);
    ok(d.decision_label === 'مقبول', 'التسمية: ' + d.decision_label);
  });

  await t('UJ-AQA-7.3 وكيل ناقص البطاقة الضريبية: مفيش قبول (hold) والسبب مذكور', () => {
    const d = AR.decide(AG_MISS);
    ok(d.decision === 'hold', 'القرار: ' + d.decision);
    ok(d.can_accept === false, 'اتقبل رغم الإجباري الناقص');
    ok(d.reasons.some((r) => r.includes('البطاقة الضريبية')), 'السبب مش مذكور: ' + JSON.stringify(d.reasons));
  });

  await t('UJ-AQA-7.2 موبايل مستخدم في حساب تاني: مانع → رفض فوري', () => {
    const d = AR.decide(AG_DUP);
    ok(d.blocking_hits.length >= 1, 'المانع مش اشتغل');
    ok(d.decision === 'reject' && d.can_accept === false, 'القرار: ' + d.decision);
    ok(d.reasons.some((r) => r.includes('مانع')), 'السبب مش مذكور: ' + JSON.stringify(d.reasons));
  });

  await t('UJ-AQA-7.2 شرط مانع بيقفل حتى لو الإجباري كامل', () => {
    // نضيف مانع يدوي (ملاحظات فاضية) ونشوفه بيغلب القبول
    const id = CR.add({ kind: 'agent', level: 'blocking', field: 'note_filled', op: 'exists', note: 'لازم ملاحظات المتقدم', by: 'qa' }).id;
    const a = AR.decide(AG_OK);
    ok(a.decision === 'reject', 'المانع اليدوي مش اشتغل: ' + a.decision);
    CR.toggle({ id, active: false, by: 'qa' });
    ok(AR.decide(AG_OK).decision === 'accept', 'إلغاء المانع مش رجّع القبول');
  });

  await t('UJ-AQA-7.1 التفضيلي بيزوّد النسبة (base 3 → أعلى) والسقف محترم', () => {
    const p = AR.pctOf(AG_OK);
    ok(p.base === 3, 'النسبة الأساسية: ' + p.base);
    ok(p.bonus > 0, 'مفيش زيادة رغم إن التفضيلي محقق');
    ok(p.effective > p.base, 'النسبة الفعلية مش زادت');
    ok(p.bonus <= AR.MAX_BONUS, 'الزيادة تعدّت السقف: ' + p.bonus);
  });

  await t('UJ-AQA-7.1 وكيل من غير تفضيلي: زيادة صفر مش رقم مخترع', () => {
    const p = AR.pctOf(AG_MISS);
    ok(p.bonus === 0, 'زيادة من غير شروط: ' + p.bonus);
    ok(p.effective === p.base, 'النسبة اتغيرت من غير سبب');
  });

  await t('UJ-AQA-7.1/7.2 التقييم بيفرّق بين وكيل ووكيل تاني (مفيش نتيجة مشتركة)', () => {
    const a = AR.decide(AG_OK), b = AR.decide(AG_MISS), c = AR.decide(AG_DUP);
    ok(a.decision === 'accept' && b.decision === 'hold' && c.decision === 'reject', [a.decision, b.decision, c.decision].join('/'));
  });

  await t('UJ-AQA-7/7.1/7.2 اللوحة بترجع القرار والنسبة لكل وكيل', () => {
    const AQA = require('../agentacq');
    const row = AQA.board(50).find((x) => x.agent === AG_OK);
    ok(row, 'الوكيل مش في اللوحة');
    ok(row.decision === 'accept', 'القرار في اللوحة: ' + row.decision);
    ok(row.pct_effective >= row.pct_base && row.pct_base === 3, 'النسبة في اللوحة: ' + JSON.stringify({ b: row.pct_base, e: row.pct_effective }));
  });

  console.log(fail ? `\n${fail} فشل · ${pass} نجح` : `\n${pass} نجح · 0 فشل`);
  process.exit(fail ? 1 : 0);
})();
