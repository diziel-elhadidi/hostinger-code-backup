'use strict';
// test_GATES_BOL_CARRIER_DOC_OPTIONAL — بوابة «رقم وثيقة تأمين الناقل» على البوليصة.
// البند في الشيت بيقول إنها «اختيارية». الواقع: قرار محمد ٢٢/١٢ إن **الغياب = البوابة شغالة (منع)**،
// والمفتاح insure_policy_gate لازم يتطفي صراحةً. التيست ده بيثبت الافتراضي وبيمنع رجوعه.
const path = require('node:path'); const fs = require('node:fs');
const DIR = require('./_drill').mk('insgate-');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } else { pass++; console.log('ok ' + l); } };
const D = require('../db'); const INS = require('../insure'); const BOL = require('../bol');

// ١) الغياب = شغالة (منع) — قرار محمد ٢٢/١٢
try { D.db.prepare("DELETE FROM settings WHERE k='insure_policy_gate'").run(); } catch (e) { }
ok(INS.policyGateOn() === true, 'من غير إعداد ⇒ البوابة شغالة (منع)', INS.policyGateOn());

// ٢) الإطفاء لازم يكون صريح
for (const v of ['false', 'off', false]) {
  try { D.db.prepare("INSERT INTO settings(k,v) VALUES('insure_policy_gate',?) ON CONFLICT(k) DO UPDATE SET v=excluded.v").run(JSON.stringify(v)); } catch (e) { }
  ok(INS.policyGateOn() === false, 'إطفاء صريح (' + JSON.stringify(v) + ') ⇒ مطفية', INS.policyGateOn());
}
for (const v of ['true', 'on', true]) {
  try { D.db.prepare("INSERT INTO settings(k,v) VALUES('insure_policy_gate',?) ON CONFLICT(k) DO UPDATE SET v=excluded.v").run(JSON.stringify(v)); } catch (e) { }
  ok(INS.policyGateOn() === true, 'تشغيل (' + JSON.stringify(v) + ') ⇒ شغالة', INS.policyGateOn());
}

// ٣) البوليصة بتشوف البوابة: لما شغالة، الشرط بيظهر في قايمة الشروط
try { D.db.prepare("DELETE FROM settings WHERE k='insure_policy_gate'").run(); } catch (e) { }
let conds = [];
try { conds = BOL.gateConditions({ conditions: [] }, {}); } catch (e) { conds = []; }
ok(Array.isArray(conds) && conds.some((c) => c.key === 'insure_policy'), 'شرط وثيقة التأمين ظاهر في شروط البوليصة', (conds || []).map((c) => c.key));

console.log('\n' + pass + ' pass · ' + fail + ' fail');
fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
