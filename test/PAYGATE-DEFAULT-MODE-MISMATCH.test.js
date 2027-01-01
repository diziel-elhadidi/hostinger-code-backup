'use strict';
// PAYGATE-DEFAULT-MODE-MISMATCH — بند عالي (١ يناير ٢٠٢٧، قرار محمد: block بيفضل)
//   الحالة قبل: نفس الكود شغّال بسلوكين مختلفين على بيئتين — load_pay_gate_mode = block على برود
//   و warn على التيست، وكل حاجة عدّت على التيست ووقفت على برود. السبب: البوابة بترجع لافتراضي
//   الكود لما المفتاح غايب، والتعليق في meta.js كان بيقول العكس (الغياب = warn) فالناس اتلغبطت.
//   الإصلاح: (١) قايمة مفاتيح إلزامية في gatekeys.js + كتابة صريحة في الـseed + رفض القاعدة
//   المسترجعة الناقصة في ops/restore-verify.js · (٢) تصحيح تعليق meta.js · (٣) فحص سموك
//   بيقارن بوابات برود والتيست (~/prod-deploy/gate-settings-check.js).
//   node test/PAYGATE-DEFAULT-MODE-MISMATCH.test.js
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

let fails = 0, skipped = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else console.log('✓ ' + l); };
const skip = (l, why) => { skipped++; console.log('✓ ' + l + ' (اتخطى: ' + why + ')'); };
const same = (g, w, l) => ok(String(g) === String(w), l, `متوقع ${w} · طلع ${g}`);

const ROOT = path.resolve(__dirname, '..');
const GK = require('../gatekeys');

// ---- ١) القايمة الإلزامية ----
ok(Array.isArray(GK.MANDATORY) && GK.MANDATORY.length === 4, 'PAYGATE-DEFAULT-MODE-MISMATCH: أربع بوابات إلزامية', JSON.stringify(GK.MANDATORY));
for (const k of ['load_pay_gate_mode', 'move_pay_gate_mode', 'payplan_gate_mode', 'docs_gate_enforce']) {
  ok(GK.MANDATORY.includes(k), 'PAYGATE-DEFAULT-MODE-MISMATCH: ' + k + ' في القايمة الإلزامية');
}
same(GK.CODE_DEFAULT.load_pay_gate_mode, 'block', 'PAYGATE-DEFAULT-MODE-MISMATCH: افتراضي الكود للتحميل = block (مش warn)');
same(GK.CODE_DEFAULT.move_pay_gate_mode, 'block', 'PAYGATE-DEFAULT-MODE-MISMATCH: افتراضي التحرك = block');
same(GK.CODE_DEFAULT.payplan_gate_mode, 'block', 'PAYGATE-DEFAULT-MODE-MISMATCH: افتراضي العربون = block');

// ---- ٢) check() على قاعدة بديلة (من غير sqlite) ----
const fake = (rows) => ({ prepare: () => ({ all: () => rows }) });
const empty = GK.check(fake([]));
ok(empty.ok === false, 'PAYGATE-DEFAULT-MODE-MISMATCH: قاعدة من غير مفاتيح = مرفوضة');
same(empty.missing.length, 4, 'PAYGATE-DEFAULT-MODE-MISMATCH: الأربعة كلهم ناقصين');
ok(empty.missing.includes('load_pay_gate_mode'), 'PAYGATE-DEFAULT-MODE-MISMATCH: load_pay_gate_mode ناقص');

const full = GK.check(fake([
  { k: 'load_pay_gate_mode', v: '"block"' }, { k: 'move_pay_gate_mode', v: '"block"' },
  { k: 'payplan_gate_mode', v: '"block"' }, { k: 'docs_gate_enforce', v: 'false' },
]));
ok(full.ok === true, 'PAYGATE-DEFAULT-MODE-MISMATCH: الأربعة مكتوبين = مقبولة', JSON.stringify(full.missing));
same(full.values.load_pay_gate_mode, 'block', 'PAYGATE-DEFAULT-MODE-MISMATCH: القيمة المقروءة من JSON صح');

const bad = GK.check(fake([
  { k: 'load_pay_gate_mode', v: '"maybe"' }, { k: 'move_pay_gate_mode', v: '"block"' },
  { k: 'payplan_gate_mode', v: '"block"' }, { k: 'docs_gate_enforce', v: 'false' },
]));
ok(bad.ok === false && bad.invalid.some((x) => x.key === 'load_pay_gate_mode'), 'PAYGATE-DEFAULT-MODE-MISMATCH: قيمة غريبة (maybe) = مرفوضة مش مسكوت عنها');

const eff = GK.effective(fake([{ k: 'load_pay_gate_mode', v: '"warn"' }]));
same(eff.load_pay_gate_mode.source, 'stored', 'PAYGATE-DEFAULT-MODE-MISMATCH: المكتوب بيتقرا كـstored');
same(eff.move_pay_gate_mode.source, 'code-default', 'PAYGATE-DEFAULT-MODE-MISMATCH: الغايب بيتقال عليه افتراضي مش مكتوب');

// ---- ٣) قاعدة حقيقية: check بيرفض، ensure بيكتب، check بيقبل ----
let sqlite = null;
try { sqlite = require('node:sqlite'); } catch (e) { sqlite = null; }
if (!sqlite || !sqlite.DatabaseSync) {
  skip('PAYGATE-DEFAULT-MODE-MISMATCH: قاعدة sqlite حقيقية', 'node:sqlite مش متاح');
} else {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gk-'));
  const file = path.join(dir, 'gk.db');
  let db = null;
  try {
    db = new sqlite.DatabaseSync(file);
    db.exec('CREATE TABLE settings (k TEXT PRIMARY KEY, v TEXT)');
    const before = GK.check(db);
    ok(before.ok === false && before.missing.length === 4, 'PAYGATE-DEFAULT-MODE-MISMATCH: قاعدة جديدة ناقصة = مرفوضة');
    const w = GK.ensure(db);
    same(w.written.length, 4, 'PAYGATE-DEFAULT-MODE-MISMATCH: الـseed كتب الأربعة صريح');
    const after = GK.check(db);
    ok(after.ok === true, 'PAYGATE-DEFAULT-MODE-MISMATCH: بعد الكتابة الصريحة = مقبولة', JSON.stringify(after.missing));
    same(after.values.load_pay_gate_mode, 'block', 'PAYGATE-DEFAULT-MODE-MISMATCH: المكتوب في الـseed = block');
    const w2 = GK.ensure(db);
    same(w2.written.length, 0, 'PAYGATE-DEFAULT-MODE-MISMATCH: الـseed مش بيكتب تاني لو موجود');
  } catch (e) {
    fails++; console.log('✗ PAYGATE-DEFAULT-MODE-MISMATCH: قاعدة sqlite حقيقية — ' + ((e && e.message) || e));
  } finally { try { if (db) db.close(); } catch (e) { } try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { } }
}

// ---- ٤) تعليق meta.js مابقاش بيقول «الغياب = warn» ----
const metaSrc = fs.readFileSync(path.join(ROOT, 'meta.js'), 'utf8');
ok(!/الغياب\s*=\s*warn/.test(metaSrc), 'PAYGATE-DEFAULT-MODE-MISMATCH: تعليق meta.js مابقاش يقول «الغياب = warn»');
ok(/LOAD-PAY-GATE-SWITCH/.test(metaSrc), 'PAYGATE-DEFAULT-MODE-MISMATCH: تعليق البوابة لسه موجود (اتصلح مش اتشال)');
ok(/PAYGATE-DEFAULT-MODE-MISMATCH/.test(metaSrc), 'PAYGATE-DEFAULT-MODE-MISMATCH: التعليق بيسمّي البند عشان يفضل مربوط بالقرار');

// ---- ٥) افتراضي الكود في الملفات نفسها ----
for (const f of ['paygate.js', 'payplan.js', 'delivergate.js']) {
  const s = fs.readFileSync(path.join(ROOT, f), 'utf8');
  ok(/const DEF_MODE\s*=\s*'block'/.test(s), 'PAYGATE-DEFAULT-MODE-MISMATCH: ' + f + ' DEF_MODE = block');
}

// ---- ٦) الاسترجاع بيرفض القاعدة الناقصة ----
const rvSrc = fs.readFileSync(path.join(ROOT, 'ops', 'restore-verify.js'), 'utf8');
ok(/require\('\.\.\/gatekeys'\)/.test(rvSrc), 'PAYGATE-DEFAULT-MODE-MISMATCH: restore-verify بيستخدم gatekeys');
ok(/gate_keys_ok/.test(rvSrc) && /&&\s*gate\.ok/.test(rvSrc), 'PAYGATE-DEFAULT-MODE-MISMATCH: حكم الاسترجاع بيعتمد على مفاتيح البوابات');

// ---- ٧) فحص السموك على السيرفر: نفس القايمة (لو الملف موجود) ----
const OPS = process.env.DZ_GATE_SETTINGS_CHECK || path.join(os.homedir(), 'prod-deploy', 'gate-settings-check.js');
if (fs.existsSync(OPS)) {
  const s = fs.readFileSync(OPS, 'utf8');
  for (const k of GK.MANDATORY) {
    ok(s.includes("'" + k + "'"), 'PAYGATE-DEFAULT-MODE-MISMATCH: فحص السموك بيغطي ' + k);
  }
  ok(/GATE_SETTINGS_DIFF/.test(s), 'PAYGATE-DEFAULT-MODE-MISMATCH: فحص السموك بيبلّغ بالفرق (GATE_SETTINGS_DIFF)');
  ok(/GATE_SETTINGS_KNOWN/.test(s), 'PAYGATE-DEFAULT-MODE-MISMATCH: الفرق المعروف بيتعلم (GATE_SETTINGS_KNOWN) مش بيتغطى');
  ok(/KNOWN_DIFFS/.test(s) && /load_pay_gate_mode/.test(s.slice(s.indexOf('KNOWN_DIFFS'), s.indexOf('KNOWN_DIFFS') + 400)), 'PAYGATE-DEFAULT-MODE-MISMATCH: load_pay_gate_mode مسجل فرق معروف ومقصود');
} else {
  skip('PAYGATE-DEFAULT-MODE-MISMATCH: مطابقة فحص السموك', 'الملف مش موجود هنا');
}

console.log((fails ? 'FAIL' : 'OK') + ' PAYGATE-DEFAULT-MODE-MISMATCH fails=' + fails + ' skipped=' + skipped);
process.exit(fails ? 1 : 0);
