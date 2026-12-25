'use strict';
// test/gates-bol-insure-deny-1222.test.js — 2026-12-22 (قرار محمد): بوابتين كانت مطفية على برود
// لأن مفتاحها مش موجود في الإعدادات: bol_driver_joint_sig_gate وinsure_policy_gate.
// القاعدة: الغياب = منع، والقيمة بتتقرا boolean مش نص.
// الفحصين بيثبتوا الحالتين: اللي لازم يترفض واللي لازم يعدي، على نفس الكود.
const path = require('node:path'); const fs = require('node:fs');
const DIR = path.join(__dirname, '..', '.testdata-bolinsure1222');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
let egPath = null; try { egPath = require.resolve('../envguard'); } catch (e) { egPath = null; }
if (egPath) require.cache[egPath] = { id: egPath, filename: egPath, loaded: true, exports: {
  ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {},
  drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test',
  envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } };

const D = require('../db');
const BOL = require('../bol');
const INS = require('../insure');

let pass = 0, fail = 0;
const t = (l, f) => { try { f(); console.log('✓ ' + l); pass++; } catch (e) { console.log('✗ ' + l + ' — ' + e.message); fail++; } };
const set = (k, v) => D.setSetting(k, v, 'test');
const clear = (k) => { try { D.db.prepare('DELETE FROM settings WHERE k=?').run(k); } catch (e) {} };

D.db.exec('CREATE TABLE IF NOT EXISTS operations (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, driver TEXT, status TEXT)');
D.db.exec('CREATE TABLE IF NOT EXISTS bols (id INTEGER PRIMARY KEY AUTOINCREMENT, bol_no TEXT UNIQUE NOT NULL, seal_no TEXT UNIQUE NOT NULL, verify_code TEXT UNIQUE NOT NULL, op_code TEXT NOT NULL, wo_code TEXT, version INTEGER NOT NULL DEFAULT 1, status TEXT NOT NULL DEFAULT \'valid\', snapshot TEXT NOT NULL, lawyer_draft INTEGER NOT NULL DEFAULT 1, issued_by TEXT NOT NULL, issued_at TEXT NOT NULL, is_test INTEGER NOT NULL DEFAULT 0)');
D.db.exec('CREATE TABLE IF NOT EXISTS bol_signatures (id INTEGER PRIMARY KEY AUTOINCREMENT, bol_id INTEGER NOT NULL, version INTEGER NOT NULL, role TEXT NOT NULL, signer_name TEXT NOT NULL, method TEXT NOT NULL, signed_at TEXT NOT NULL, UNIQUE(bol_id, version, role))');
const OP = 'OP-JS1';
D.db.prepare('INSERT INTO operations(code,driver,status) VALUES(?,?,?)').run(OP, 'DR-JS1', 'جاري التنفيذ');
const mkBol = (op) => {
  const r = D.db.prepare("INSERT INTO bols(bol_no,seal_no,verify_code,op_code,version,status,snapshot,issued_by,issued_at) VALUES(?,?,?,?,1,'valid','{}','t',?)")
    .run('DZL-2026-' + Math.floor(Math.random() * 900000 + 100000), 'S-' + Math.floor(Math.random() * 900000 + 100000), 'V-' + Math.floor(Math.random() * 900000 + 100000), op, D.now());
  return Number(r.lastInsertRowid);
};

// ===== ١) تحميل من غير بوليصة: المفتاح غايب = منع =====
clear('bol_driver_joint_sig_gate');
t('غياب المفتاح: تحميل من غير بوليصة = مرفوض', () => {
  const r = BOL.jointSigOk(OP);
  if (r.ok !== false) throw new Error('عدّى من غير بوليصة: ' + JSON.stringify(r));
  if (!/بوليصة/.test(String(r.why))) throw new Error('السبب مش واضح: ' + r.why);
});
t('نفس الغياب: لما البوليصة موجودة وتوقيع السواق مسجّل = بيعدي', () => {
  const id = mkBol(OP);
  D.db.prepare("INSERT INTO bol_signatures(bol_id,version,role,signer_name,method,signed_at) VALUES(?,1,'driver','سواق','driver_app',?)").run(id, D.now());
  const r = BOL.jointSigOk(OP);
  if (r.ok !== true) throw new Error('مااتقبلش: ' + JSON.stringify(r));
});
t('مفتاح «off» صريح = البوابة مطفية (سماح)', () => {
  set('bol_driver_joint_sig_gate', 'off');
  const r = BOL.jointSigOk('OP-NO-BOL-AT-ALL');
  if (!(r.ok === true && r.off === true)) throw new Error(JSON.stringify(r));
});
t('false منطقية = مطفية (مش منع ولا تجاهل)', () => {
  set('bol_driver_joint_sig_gate', false);
  const r = BOL.jointSigOk('OP-NO-BOL-AT-ALL');
  if (!(r.ok === true && r.off === true)) throw new Error(JSON.stringify(r));
});
t('نص "true" = شغالة (منع) — النص بيتقرا مش بيتجاهل', () => {
  set('bol_driver_joint_sig_gate', 'true');
  const r = BOL.jointSigOk('OP-NO-BOL-AT-ALL');
  if (r.ok !== false) throw new Error('النص "true" اتحسب مطفّي: ' + JSON.stringify(r));
});

// ===== ٢) البوليصة من غير رقم وثيقة تأمين الناقل =====
clear('insure_policy_gate');
t('غياب المفتاح: بوليصة من غير رقم وثيقة تأمين الناقل = سبب منع', () => {
  if (INS.policyGateOn() !== true) throw new Error('البوابة مطفية مع غياب المفتاح');
  const r = BOL.gateReasons({ truck: {} }, {});
  if (!r.some((x) => /تأمين الناقل/.test(String(x)))) throw new Error('مفيش سبب تأمين: ' + JSON.stringify(r));
});
t('نفس الغياب: رقم الوثيقة مسجّل على العربية = السبب مش موجود', () => {
  const r = BOL.gateReasons({ truck: { ins_policy_no: 'POL-2026-9' } }, {});
  if (r.some((x) => /تأمين الناقل/.test(String(x)))) throw new Error('السبب ظهر والرقم مسجّل');
});
// قرار محمد ٢٥ ديسمبر ٩:٠١ م: مفيش تحميل من غير رقم وثيقة تأمين الناقل — حتى لو insure_policy_gate='off'.
// المفتاح مابقاش بيلغي المنع؛ الاستثناء على النقلة نفسها بس (bol_override + سبب متسجّل + مصرّح له).
t('مفتاح «off» = المنع شغّال زي ما هو (off مابيلغيش البوابة)', () => {
  set('insure_policy_gate', 'off');
  const r = BOL.gateReasons({ truck: {} }, {});
  if (!r.some((x) => /تأمين الناقل/.test(String(x)))) throw new Error('«off» لغى المنع — ممنوع بقرار محمد');
});
t('false منطقية = المنع شغّال زي ما هو', () => {
  set('insure_policy_gate', false);
  const r = BOL.gateReasons({ truck: {} }, {});
  if (!r.some((x) => /تأمين الناقل/.test(String(x)))) throw new Error('false لغى المنع');
});
t('نص "true" = منع', () => {
  set('insure_policy_gate', 'true');
  const r = BOL.gateReasons({ truck: {} }, {});
  if (!r.some((x) => /تأمين الناقل/.test(String(x)))) throw new Error('«true» مامنعش');
});
t('رقم الوثيقة مسجّل = مفيش سبب منع، حتى مع off', () => {
  set('insure_policy_gate', 'off');
  const r = BOL.gateReasons({ truck: { ins_policy_no: 'POL-2026-9' } }, {});
  if (r.some((x) => /تأمين الناقل/.test(String(x)))) throw new Error('السبب ظهر والرقم مسجّل');
});
console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) {}
process.exit(fail ? 1 : 0);
