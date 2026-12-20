'use strict';
// test/modules-contract.test.js — حارس عقد التصدير + أسماء الكيانات
//   node test/modules-contract.test.js            (فحص)
//   node test/modules-contract.test.js --write    (تحديث العقد بعد تغيير مقصود)
//
// ليه: 2026-12-20 — فرع wp-13 حط تعليق في نص سطر استيراد، فبلع ٥ استيرادات (K/EX/TR/OB/AP)
// والنتيجة ReferenceError → 500 على كل مسار السواق. و node --check عدّاها لأن الملف صحيح نحويًا.
// الفحص ده بيمسك النوع ده قبل المستخدم.
const path = require('node:path'); const fs = require('node:fs');
const ROOT = path.join(__dirname, '..');
const DIR = process.env.MC_DIR || path.join(ROOT, '.mcdata');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true,
  exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => ({ ok: true }), assertNotProdWrite: () => true, drillActive: () => true,
    testAllowOn: () => true, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test',
    check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}

const BASE = path.join(__dirname, 'modules-contract.json');
const WRITE = process.argv.includes('--write');
// ملاحظة (GOVERNANCE §١٧): مفيش 'server' هنا — require للتطبيق جوه تيست = قلع السيرفر كامل
// جوه عملية التيست وبيعلّق الـCI. العقد على الموديولات، والاستيرادات المدفونة بتتفحص في كل الملفات.
const MODULES = ['db', 'meta', 'stages', 'compute', 'portal', 'driver', 'appapi', 'custodyflow', 'tripdiversion',
  'agentcomm', 'otp', 'totp', 'bol', 'payproof', 'weigh', 'notify', 'guards', 'loginlock', 'moneyreview', 'links', 'extras', 'ownerlock', 'commissionhold', 'spendgate', 'moneyaudit'];
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; } else { fail++; console.log('✗ ' + l + (x ? ' :: ' + x : '')); } };

// ===== ٠) دورة require: الموديولات اللي db بينادي ensure بتاعها لازم تتحمل الأول من غير دورة =====
// 2026-12-20: db.js بينادي ownerlock.ensure() وقت تحميله — لو ownerlock عمل require مباشر لـdb تبقى دورة وتصدير فاضي.
for (const n of ['ownerlock', 'commissionhold']) { try { const m = require('../' + n); ok(typeof m.ensure === 'function', 'دورة require: ' + n + '.ensure متاح لو اتحمّل الأول', 'ensure مش دالة'); } catch (e) { ok(false, 'دورة require: ' + n, e.message); } }

// ===== ١) عقد التصدير =====
const snap = { note: 'عقد التصدير — كل اسم هنا لازم يفضل موجود بنفس النوع. تحديث مقصود: node test/modules-contract.test.js --write', modules: {} };
for (const n of MODULES) {
  let m = null;
  try { m = require('../' + n); } catch (e) { ok(false, 'موديول ' + n + ' بيتحمّل', e.message); continue; }
  const out = {};
  if (m && typeof m === 'object') for (const k of Object.keys(m)) { const t = typeof m[k]; if (t === 'function') out[k] = 'function'; }
  if (Object.keys(out).length) snap.modules[n] = out;
  ok(true, 'موديول ' + n);
}
if (WRITE) { fs.writeFileSync(BASE, JSON.stringify(snap, null, 1) + '\n'); console.log('كتبت العقد: ' + Object.keys(snap.modules).length + ' موديول'); process.exit(0); }
const base = JSON.parse(fs.readFileSync(BASE, 'utf8'));
for (const [mod, exps] of Object.entries(base.modules || {})) {
  const m = snap.modules[mod];
  if (!m) { ok(false, 'موديول ' + mod + ' اختفى', 'مش بيتحمّل أو مفيش تصدير'); continue; }
  const missing = Object.keys(exps).filter((k) => m[k] !== exps[k]);
  ok(missing.length === 0, 'تصدير ' + mod, missing.length ? 'ناقص: ' + missing.join(', ') : '');
}

const files = fs.readdirSync(ROOT).filter((f) => f.endsWith('.js'));
// ===== ٢) استيراد مدفون في تعليق في نص السطر =====
// الشكل اللي ضرب 2026-12-20:  const CF = require('./x');  // تعليق const K = require('./y'); const EX = ...
// يعني تعريفات require بعد التعليق، والملف بيستخدم الأسماء دي بعد كده → ReferenceError وقت التشغيل.
for (const f of files) {
  const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
  const lines = src.split('\n');
  lines.forEach((line, i) => {
    const tr = line.trim();
    if (tr.startsWith('//') || tr.startsWith('*') || tr.startsWith('/*')) return;
    const c = line.indexOf('//');
    if (c < 0) return;
    if (line[c - 1] === ':') return;   // // جوه رابط (https://) مش تعليق
    const after = line.slice(c + 2);
    const declared = [...after.matchAll(/(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*require\s*\(/g)].map((m) => m[1]);
    if (!declared.length) return;
    const rest = lines.slice(i + 1).join('\n') + '\n' + line.slice(0, c);
    for (const name of declared) {
      const used = new RegExp('\\b' + name.replace(/\$/g, '\\$') + '\\s*\\.').test(rest);
      ok(!used, 'استيراد مدفون في تعليق', f + ':' + (i + 1) + ' → ' + name + ' = require(...) جوّه التعليق والملف بيستخدمه');
    }
  });
}

// ===== ٣) أول وسيط لـ D.update / D.insert لازم اسم كيان =====
const ENT = new Set(Object.keys(require('../meta').entities).concat(['users', 'settings', 'sessions', 'audit', 'action_log', 'attachments',
  'notifications', 'op_stage_events', 'shipment_events', 'place_distances', 'app_secrets', 'dept_plans', 'email_optout', 'op_extras',
  'registered_devices', 'login_fails', 'pw_audit', 'chain_log', 'price_log', 'bols', 'bol_signatures', 'track_links', 'track_points',
  'signups', 'signup_docs', 'vault_gate_sessions', 'drv_sessions', 'admin_login_log', 'custody_acks', 'projects', 'project_members', 'treasuries', 'installment_plans']));
const CALLS = /(?:D|D0|D\.db)\s*\.\s*(update|insert|getRow|del)\s*\(/g;
for (const f of files) {
  const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
  const lines = src.split('\n');
  lines.forEach((line, i) => {
    if (line.trim().startsWith('//')) return;
    let m; CALLS.lastIndex = 0;
    while ((m = CALLS.exec(line))) {
      const rest = line.slice(m.index + m[0].length).trim();
      const q = rest.match(/^(['"])([^'"]+)\1/);
      if (q) { ok(ENT.has(q[2]), 'كيان معروف في ' + m[1], f + ':' + (i + 1) + ' → ' + q[2]); continue; }
      // اسم كيان محسوب: المتغيرات العامة (e, p[1]) مقبولة — الخطأ هو تمرير خاصية صف مكان اسم الكيان (o.code)
      if (/^[A-Za-z_$][\w$]*\s*\.\s*code\b/.test(rest) && !/^b\./.test(rest)) ok(false, 'نداء ' + m[1] + ' باسم كيان محسوب من خاصية', f + ':' + (i + 1) + ' → ' + rest.slice(0, 70));
    }
  });
}

// 2026-12-20 (أمر main): كل require('./x') في server.js لازم ملفه موجود.
// بند ٣٨٨ (المراقبة) اتقفل «شغال» وmonitor.js عمره ما كان في الريبو — الفحص ده هو اللي يمنع تكراره.
{
  const _srv = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  const _mods = [...new Set([..._srv.matchAll(/require\('\.\/([A-Za-z0-9_.-]+)'\)/g)].map((m) => m[1]))];
  // قايمة معروفة بالنقص — بند مفتوح عند محمد (بند ٣٨٨: المراقبة الدورية). أي موديول ناقص جديد يفشل.
  const KNOWN_MISSING = ['monitor'];
  const _missing = _mods.filter((m) => !fs.existsSync(path.join(ROOT, m + '.js')));
  const _new = _missing.filter((m) => KNOWN_MISSING.indexOf(m) < 0);
  ok(_new.length === 0, 'كل موديولات server.js لها ملفات (' + _mods.length + ' موديول) — الناقص المعروف: ' + (KNOWN_MISSING.join(', ') || 'لا شيء'), _new.join(', '));
}

console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
