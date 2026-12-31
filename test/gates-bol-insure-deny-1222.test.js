'use strict';
// test/gates-bol-insure-deny-1222.test.js — ٢٦ ديسمبر ٢٠٢٦ (قرار محمد ٢:١٩ص، بند INS-POLICY-OPTIONAL):
// القاعدة الحالية: **رقم وثيقة تأمين الناقل اختياري** — لو موجود بيتكتب في البوليصة، ولو مش موجود التحميل بيمشي.
// البوابة القديمة اللي كانت بتمنع التحميل بسببه اتشالت (commit 4757f932) والقرار اللي كانت منسوبة له مش موجود.
// بوابة إخطار شركة التأمين **مش في النشرة دي** — بند منع إطلاق منفصل اسمه INSURER-NOTICE-GATE (قبل أول عميل حقيقي).
// الملف ده بيثبت: (أ) بوابة التوقيع المشترك لسه شغالة بقواعدها، (ب) رقم وثيقة الناقل مابيمنعش تحميل بأي قيمة للمفتاح.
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

// ===== ١) بوابة التوقيع المشترك للسواق (زي ما هي — قاعدة ٢٢ ديسمبر) =====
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

// ===== ٢) رقم وثيقة تأمين الناقل اختياري (INS-POLICY-OPTIONAL — ٢٦ ديسمبر ٢٠٢٦) =====
const OPEN_OPTS = () => ({ lawyer_draft: false, broker_reg_ready: true, vat_base: { ok: true } });
// DEF-044 (٣١ ديسمبر ٢٠٢٦): الفيكستشر ده أقدم من قفل «القيمة المعلنة» (bol.js:declaredValueGateOn) اللي اتفعّل بعد كده،
//   فكان بيرجّع سبب تالت («البوليصة محتاجة القيمة المعلنة للبضاعة») والفحص يفشل على حاجة مالهاش علاقة برقم وثيقة الناقل.
//   البند اللي بنفحصه هنا هو رقم وثيقة تأمين الناقل — فبنكمّل باقي شروط البوابة عشان الفحص يعزل السؤال الصح.
const OPEN_SNAP = (extra) => Object.assign({ truck: {}, cargo: { declared_value: 100000 } }, extra || {});
const INS_REASON = (r) => r.some((x) => /تأمين الناقل/.test(String(x)));
clear('insure_policy_gate');
t('من غير رقم وثيقة الناقل = مفيش منع (الرقم اختياري)', () => {
  const r = BOL.gateReasons(OPEN_SNAP(), OPEN_OPTS());
  if (INS_REASON(r)) throw new Error('لسه بيمنع بسبب الرقم: ' + JSON.stringify(r));
  if (r.length !== 0) throw new Error('أسباب تانية ظهرت والشروط كلها مقفولة: ' + JSON.stringify(r));
});
t('برقم وثيقة مسجّل = برضه مفيش منع (الرقم بيتكتب لو موجود)', () => {
  const r = BOL.gateReasons(OPEN_SNAP({ truck: { ins_policy_no: 'POL-2026-9' } }), OPEN_OPTS());
  if (INS_REASON(r)) throw new Error('السبب ظهر والرقم مسجّل');
  if (r.length !== 0) throw new Error('أسباب تانية ظهرت: ' + JSON.stringify(r));
});
t('قيمة المفتاح مالهاش أي تأثير: غياب / off / false / "true" = مفيش منع في الحالات كلها', () => {
  const seen = [];
  for (const v of ['__absent__', 'off', false, 'true', true]) {
    if (v === '__absent__') clear('insure_policy_gate'); else set('insure_policy_gate', v);
    const no = BOL.gateReasons(OPEN_SNAP(), OPEN_OPTS());
    const yes = BOL.gateReasons(OPEN_SNAP({ truck: { ins_policy_no: 'POL-2026-9' } }), OPEN_OPTS());
    if (INS_REASON(no) || INS_REASON(yes)) seen.push(String(v));
  }
  if (seen.length) throw new Error('المفتاح لسه بيمنع عند: ' + JSON.stringify(seen));
});
t('المفتاح شغّال: بند «رقم الوثيقة» بيظهر في قايمة العرض بس، ومش سطر منع في gateReasons', () => {
  set('insure_policy_gate', 'true');
  const conds = BOL.gateConditions(OPEN_SNAP(), OPEN_OPTS());
  const has = conds.some((c) => c.key === 'insure_policy' && c.ok === false);
  if (!has) throw new Error('بند insure_policy مش ظاهر في قايمة العرض مع المفتاح شغّال: ' + JSON.stringify(conds.map((c) => c.key)));
  const reasons = BOL.gateReasons(OPEN_SNAP(), OPEN_OPTS());
  if (INS_REASON(reasons)) throw new Error('المفتاح شغّال ورجّع سطر منع للتحميل — المفروض عرض بس: ' + JSON.stringify(reasons));
  clear('insure_policy_gate');
});
t('بوابة إخطار شركة التأمين مش في الكود (بند INSURER-NOTICE-GATE منفصل)', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'bol.js'), 'utf8');
  if (/require\(['"]\.\/insnotice['"]\)|ins_notice_at\s*=/.test(src)) throw new Error('لقيت كود بوابة إخطار في bol.js — المفروض صفر كود في النشرة دي');
});
console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) {}
process.exit(fail ? 1 : 0);
