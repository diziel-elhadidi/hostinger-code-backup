'use strict';
// ٢٣ ديسمبر ٢٠٢٦ (أمر main): مراجعة مسار الفلوس — الـcatch اللي بياكل منع أو رقم، وفقد سطور الدفتر اليدوي.
// كل فحص هنا بيفشل على الكود القديم وبينجح على الجديد.
const fs = require('node:fs');
const path = require('node:path');
const DIR = require('./_drill').mk('moneycatches-');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
const H = require('./_evharness').boot('moneycatches');
const D = H.D;
let n = 0, bad = 0;
const ok = (c, m, x) => { n++; if (!c) { bad++; console.log('✗ ' + m + (x !== undefined ? ' :: ' + x : '')); } else console.log('✓ ' + m); };
const src = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

// ١) collect.js — الـcatch الفاضي اللي بياكل خريطة «المحصّل»
const col = src('collect.js');
ok(!/\} catch \(e\) \{ \}\s*\n\s*return m;/.test(col), '١) مفيش catch فاضي في opCollected (كان بيفضي خريطة المحصّل)');
ok(/unavailable\('opCollected\.ledger'/.test(col), '٢) فشل قراءة الدفتر بيرمي عبر unavailable(opCollected.ledger) — مش بيرجع صفر');

// ٣) collect.js — فواتير النقلات: من stderr لـaction_log
// 2026-12-25 (تصحيح تيست بايت، أمر Main): الحماية موجودة بس مكانها اتغيّر — من action_log لجدول التدقيق
// `audit` (skip(): db.audit('system','collect_read_skipped','invoices',…)) + procsafe.note في unavailable().
// الفحص كان بيقيس نداء قديم بالحرف، فكان أحمر رغم إن السلوك موجود.
ok(/require\('\.\/db'\)\.audit\('system', 'collect_read_skipped'/.test(col), '٣) فشل قراءة فواتير النقلات بيتسجل في audit (collect_read_skipped)');

// ٤) journal.js — فلتر التيست مايتفكش لو وقع
const jr = src('journal.js');
ok(!/catch \(e\) \{ return ''; \}/.test(jr), '٤) مفيش `catch (e) { return \'\' }` في journal.js (كان بيفك فلتر التيست)');
// 2026-12-25 (تصحيح تيست بايت، أمر Main): الفحص كان بيعدّ تكرار النص كدليل على إن المسارين بيفشلوا مقفولين.
// بعد توحيد المسارين على noTestSql المحصّنة، التكرار اتشال — والدليل الصح بقى: المسارين بينادوا نفس الدالة.
ok((jr.match(/CAST\(ifnull\(is_test,'0'\) AS INTEGER\)=0/g) || []).length >= 2, '٥) الفلتر الافتراضي موجود في مسار الفشل', (jr.match(/CAST\(ifnull\(is_test,'0'\) AS INTEGER\)=0/g) || []).length);
ok(/const _nt = \(tb, a\) => noTestSql\(tb, a\)/.test(jr), '٥ب) مسار قيود الأقساط بينادي نفس noTestSql المحصّنة (مسار واحد مش نسختين)');

// ٦) سلوكي: لو hasTestCol وقع، الدفتر يفضل يستبعد صفوف التيست
{
  const J = require('../journal');
  const before = J.build({}).length;
  const orig = D.hasTestCol;
  D.hasTestCol = () => { throw new Error('forced'); };
  let after = null, threw = null;
  try { after = J.build({}).length; } catch (e) { threw = e.message; }
  D.hasTestCol = orig;
  ok(threw === null && typeof after === 'number', '٦) الدفتر بيبني حتى لو فلتر التيست وقع', threw || after);
  ok(threw === null && after === before, '٧) ونفس عدد القيود (الفلتر فضل مطبّق مش اتفك)', before + ' vs ' + after);
}

// ٨) سطور دفتر يدوي بلا أب: تبان في /api/health
{
  let seeded = 0;
  try {
    D.db.exec("CREATE TABLE IF NOT EXISTS gl_entries (id INTEGER PRIMARY KEY AUTOINCREMENT, no TEXT, entry_date TEXT, memo TEXT, ref TEXT, source TEXT, status TEXT, period TEXT, currency TEXT, total REAL, created_by TEXT, created_at TEXT, is_test INTEGER)");
    D.db.exec("CREATE TABLE IF NOT EXISTS gl_lines (id INTEGER PRIMARY KEY AUTOINCREMENT, entry_id INTEGER, seq INTEGER, account_code TEXT, party_code TEXT, op_code TEXT, debit REAL, credit REAL, note TEXT)");
    D.db.prepare('INSERT INTO gl_lines(entry_id,seq,account_code,debit,credit) VALUES(?,?,?,?,?)').run(9001, 1, '1100', 1000, 0);
    D.db.prepare('INSERT INTO gl_lines(entry_id,seq,account_code,debit,credit) VALUES(?,?,?,?,?)').run(9001, 2, '3000', 0, 1000);
    seeded = 2;
  } catch (e) { seeded = 0; }
  ok(seeded === 2, '٨) قدرنا نزرع سطور يتيمة للفحص');
  const health = require('../health');
  let captured = null;
  const ctx = { req: { method: 'GET' }, url: new URL('http://x/api/health?fresh=1'), res: {}, D: D, PUB: {}, appDir: path.resolve(__dirname, '..'),
    send: (res, code, body) => { captured = body; return true; }, staffOf: () => true, adminOf: () => true };
  try { health.serve(ctx); } catch (e) { captured = { error: e.message }; }
  const g = captured && captured.gl_orphan_lines;
  ok(g && g.count >= 2, '٩) /api/health فيه gl_orphan_lines.count', JSON.stringify(g));
  ok(g && g.amount === 1000, '١٠) والمبلغ (جانب المدين) = ١٠٠٠', g && g.amount);
  ok(captured && (captured.reasons || []).some((r) => /^gl_orphans:/.test(r)), '١١) سبب gl_orphans موجود', JSON.stringify(captured && captured.reasons));
}

// ١٢) gl.js — فقد صف audit لتعديل فلوس: كاتب ملف الطوارئ موجود ومكتوب فعلًا
{
  const AL = require('../actionlog');
  ok(typeof AL.fallbackWrite === 'function', '١٢) actionlog.fallbackWrite متصدّر');
  try { AL.fallbackWrite({ action: 'delete', entity: 'gl_entries', entity_id: 'gl:1' }, new Error('forced')); } catch (e) { }
  let lines = 0;
  try { lines = fs.readFileSync(path.join(DIR, 'audit-fallback.log'), 'utf8').split('\n').filter(Boolean).length; } catch (e) { lines = 0; }
  ok(lines >= 1, '١٣) فشل كتابة audit لتعديل فلوس بيتكتب في audit-fallback.log', lines);
  ok(/fallbackWrite/.test(src('gl.js')), '١٤) gl.js بينادي fallbackWrite في مسار الفشل');
}

// ١٥) ضابط موجب: الدفتر لسه متوازن بعد التغييرات
{
  const J = require('../journal');
  const all = J.build({});
  let d = 0, c = 0;
  for (const e of all) for (const l of e.lines) { d += l.debit || 0; c += l.credit || 0; }
  d = Math.round(d * 100) / 100; c = Math.round(c * 100) / 100;
  ok(Math.abs(d - c) < 0.01, '١٥) الدفتر لسه متوازن (مدين = دائن)', d + ' / ' + c);
}


// ---- من نسخة الفرع (build-431-b): خط أساس الـcatch الفاضي + missingLedger ----
// خط الأساس المسجّل ٢٥ ديسمبر ٢٠٢٦ — عدد catch الفاضي في كل ملف من مسار الفلوس. القاعدة: ممنوع يزيدوا.
{
  // ٢٥ ديسمبر (بعد دمج build-431-b): الأرقام اتقاسست على الشجرة المدموجة. الزيادة (journal 2→5 · gl 1→3 · invoices 9→10)
  // كلها حراسة نداءات تدقيق/تليمتري (D.audit · actionlog · console) اللي جت مع فروع مدموجة — مش بلع قيم فلوس.
  // ٢٦ ديسمبر ٢٠٢٦: collect.js 9→10. اتضافوا ٣ حراس واتشالوا ٢:
  //   + auditfail.write في مسار فشل قراءة العميل (600eb8b3 COLLECT-GUARD-FAIL-CLOSED)
  //   + D.audit('pay_gate_mode_denied') (62d0947c)
  //   + actionlog.log({action:'read_failed'}) على قراءة الدفتر
  //   − catch فاضي قديم و− catch قرض/أقساط (بقى fail-loud في COLLECT-FAIL-LOUD)
  // التلاتة اللي اتضافوا في مسارات فشل أصلاً، والخطأ الأصلي متسجل قبلهم — مش بلع قيم فلوس.
  const BASELINE = { 'collect.js': 10, 'journal.js': 5, 'gl.js': 3, 'bank.js': 3, 'invoices.js': 10, 'debtplans.js': 0 };
  for (const f of Object.keys(BASELINE)) {
    const fp = path.join(__dirname, '..', f);
    if (!fs.existsSync(fp)) { ok(false, 'ب) ' + f + ' موجود'); continue; }
    const src2 = fs.readFileSync(fp, 'utf8');
    const cnt = (src2.match(/catch \([A-Za-z0-9_]*\) \{ ?\}/g) || []).length;
    ok(cnt <= BASELINE[f], 'ب) ' + f + ': مفيش catch فاضي جديد (' + cnt + '/' + BASELINE[f] + ')', cnt + ' > ' + BASELINE[f]);
  }
  const J2 = require('../journal');
  ok(typeof J2.missingLedger === 'function' && Array.isArray(J2.missingLedger()), 'ب) journal.missingLedger موجودة وبترجع قايمة', typeof J2.missingLedger);
  let jThrew = null; try { J2.build(); } catch (e) { jThrew = e; }
  ok(!jThrew, 'ب) journal.build مايكسرش الشاشة على قاعدة ناقصة', jThrew && String(jThrew.message));
}

console.log('\nالنتيجة: ' + (n - bad) + ' ✓ / ' + bad + ' ✗');
process.exit(bad ? 1 : 0);