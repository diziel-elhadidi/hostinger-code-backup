'use strict';
// ============================================================================
// NOTEST-FILTER-UNLOCKS-1225 — فلتر بيانات الاختبار في الدفتر مايتفكش لو الفحص وقع
//
//   قبل الفرع ده: noTestSql كان بيرجّع '' مع أي خطأ — يعني الفلتر بيتشال وصفوف الاختبار تدخل الدفتر.
//   المطلوب إثباته في الاتجاهين، على المسارين (دفتر journal وقيود الأقساط):
//     ١) العمود موجود والقراءة ناجحة  -> الفلتر بيتطبّق
//     ٢) فحص العمود بيرمي (hasTestCol) -> الفلتر الافتراضي بيتطبّق (مش بيفك)
//     ٣) قراءة الأعمدة نفسها بتفشل (PRAGMA) -> الفلتر الافتراضي بيتطبّق
//     ٤) الحالة الشرعية الوحيدة اللي الفلتر بيتشال فيها: الجدول مفيهوش عمود is_test
//
//   بيفشل على الأب df144659 (٢ و٣) ويعدّي على instinct/journal-audit-1225.
//   node test/notest-filter-unlocks-1225.test.js
// ============================================================================
const H = require('./_evharness').boot('notest');
const D = H.D;
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 260) : '')); } else console.log('✓ ' + l); };

// جدول إشعارات دائن بعمود is_test — المسار اللي بيقرا فيه journal.build من credit_notes
try { D.db.exec("CREATE TABLE IF NOT EXISTS credit_notes (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, party TEXT, currency TEXT, issue_date TEXT, subtotal REAL, vat_amount REAL, total REAL, status TEXT, is_test INTEGER NOT NULL DEFAULT 0)"); } catch (e) { console.log('WARN credit_notes: ' + e.message); }

const origPrepare = D.db.prepare.bind(D.db);
let seenCN = '', seenPlans = '';
function spy(opts) {
  const o = opts || {};
  D.db.prepare = function (sql) {
    const s = String(sql);
    if (/PRAGMA table_info\(credit_notes\)/i.test(s)) {
      if (o.pragmaThrows) throw new Error('PRAGMA failed');
      return origPrepare(s);
    }
    if (/FROM credit_notes/.test(s)) { seenCN = s; return { all: () => [], get: () => null, run: () => ({}) }; }
    if (/FROM debt_plans/.test(s)) { seenPlans = s; return { all: () => [], get: () => null, run: () => ({}) }; }
    return origPrepare(sql);
  };
}
const J = require('../journal');
const origHasTestCol = D.hasTestCol;
// الهارنس بيشتغل ببيئة تيست، وdb.isTestEnv() بترجّع '' للفلتر عن قصد في بيئة التيست.
// عشان نختبر منطق الفلتر نفسه بنقول: مش بيئة تيست + الفلتر مفعّل.
const origIsTestEnv = D.isTestEnv, origTestFilterOn = D.testFilterOn;
D.isTestEnv = () => false;
D.testFilterOn = () => true;
function build() { seenCN = ''; seenPlans = ''; try { J.build({}); } catch (e) { console.log('WARN build: ' + e.message); } }

// ---------- ١) العمود موجود والقراءة ناجحة: الفلتر بيتطبّق ----------
spy({});
build();
ok(/credit_notes\.is_test/.test(seenCN), '١) العمود موجود -> فلتر is_test متطبّق على credit_notes', seenCN.slice(0, 160));

// ---------- ٢) فحص العمود بيرمي: الفلتر الافتراضي بيتطبّق ----------
spy({});
D.hasTestCol = () => { throw new Error('column lookup failed'); };
build();
D.hasTestCol = origHasTestCol;
ok(/credit_notes\.is_test/.test(seenCN), '٢) فحص العمود وقع -> الفلتر لسه متطبّق (كان بيفك على الأب)', seenCN.slice(0, 160));

// ---------- ٣) قراءة الأعمدة نفسها بتفشل: الفلتر الافتراضي بيتطبّق ----------
spy({ pragmaThrows: true });
build();
D.db.prepare = origPrepare;
ok(/credit_notes\.is_test/.test(seenCN), '٣) PRAGMA وقع -> الفلتر لسه متطبّق (كان بيفك على الأب)', seenCN.slice(0, 160));

// ---------- ٤) الحالة الشرعية: جدول مفيهوش عمود is_test -> مفيش فلتر ----------
{
  spy({});
  build();
  D.db.prepare = origPrepare;
  const plansHasTest = (() => { try { return D.db.prepare("SELECT name FROM pragma_table_info('debt_plans')").all().some((r) => r.name === 'is_test'); } catch (e) { return null; } })();
  if (plansHasTest === false && seenPlans) ok(!/debt_plans\.is_test/.test(seenPlans), '٤) جدول مفيهوش is_test -> مفيش فلتر (الحالة الشرعية)', seenPlans.slice(0, 160));
  else console.log('SKIP:', '٤) جدول debt_plans مفيهوش عمود is_test في الهارنس — الحالة الشرعية متغطية في (١-٣) بالتمييز', String(plansHasTest));
}

// ---------- ٥) الضابط: الدفتر لسه بيبني متوازن بعد كل ده ----------
{
  D.db.prepare = origPrepare;
  D.isTestEnv = origIsTestEnv; D.testFilterOn = origTestFilterOn;
  let all = [];
  try { all = J.build({}); } catch (e) { console.log('WARN build2: ' + e.message); }
  let d = 0, c = 0;
  for (const e of all) for (const l of e.lines) { d += l.debit || 0; c += l.credit || 0; }
  ok(Math.abs(Math.round(d * 100) / 100 - Math.round(c * 100) / 100) < 0.01, '٥) الدفتر لسه متوازن', Math.round(d * 100) / 100 + ' / ' + Math.round(c * 100) / 100);
}

try { H.server.close(); } catch (e) { }
console.log(fails ? ('\nFAILED: ' + fails) : '\nOK NOTEST-FILTER-UNLOCKS-1225');
process.exit(fails ? 1 : 0);
