'use strict';
// test/DEF-138-missing-tables.test.js — بند MISSING-15-TABLES (مانع إطلاق)
// العيب: جداول موديولات كاملة كانت بتتعمل **كسول** جوه الموديول عند أول استخدام، فقاعدة نضيفة
// تفضل من غيرها لحد أول نداء — وأي قراءة قبل كده بترمي «no such table» (ده جذر DEF-089 كمان).
// الإصلاح: boottables.ensureAll() بينادي ensure() بتاعة كل موديول — خطوة واحدة وقت البوت.
// التيست ده بيمنع الرجوع: بيبوت قاعدة نضيفة، بيشغّل الخطوة، وبعدها بيقارن كل جدول/فيو مذكور
// في كود السيرفر بالواقع. أي اسم جديد يظهر في الكود ومش موجود بعد البوت = فشل.
// التشغيل: node test/DEF-138-missing-tables.test.js
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 300) : '')); } };
const ROOT = path.join(__dirname, '..');
const DIR = path.join(os.homedir(), '.dz-def138');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'X', assertBoot: () => { }, assert: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
const D = require('../db');
const BT = require('../boottables');

// ١) الخطوة نفسها
const r = BT.ensureAll();
ok('DEF-138: ensureAll() بينجح من غير فشل', r.ok === true, JSON.stringify({ failed: r.failed, missing: r.missing }));
ok('DEF-138: مفيش جدول/فيو متوقع ناقص بعد الخطوة', (r.missing || []).length === 0, (r.missing || []).join(' · '));

// ٢) اللي كان ناقص فعلًا (المقاس قبل الإصلاح) لازم يكون موجود
const WAS_MISSING = ['request_steps', 'wallet_accounts', 'wallet_entries', 'wallet_topups', 'wallet_refunds',
  'wallet_moves', 'trip_diversions', 'track_revocations', 'user_prefs', 'weather_alerts',
  'shipments', 'shipment_seq', 'v_ledger_unified', 'v_fin_by_currency'];
const still = WAS_MISSING.filter((t) => !BT.exists(t));
ok('DEF-138: الـ١٤ اللي كانوا ناقصين/بيتعملوا عند التحميل كلهم موجودين', still.length === 0, still.join(' · '));

// ٣) الخطوة آمنة ومتكررة (IF NOT EXISTS) — تشغيلها تاني مابيرميش ومابيغيّرش حاجة
let again = null; try { again = BT.ensureAll(); } catch (e) { again = { ok: false, failed: [{ error: e.message }] }; }
ok('DEF-138: تشغيل الخطوة تاني آمن (متكرر)', again && again.ok === true, again && JSON.stringify(again.failed));
const n1 = D.db.prepare("SELECT count(*) c FROM sqlite_master WHERE type IN ('table','view')").get().c;
BT.ensureAll();
const n2 = D.db.prepare("SELECT count(*) c FROM sqlite_master WHERE type IN ('table','view')").get().c;
ok('DEF-138: مفيش جداول بتتزود بالتكرار', n1 === n2, n1 + ' → ' + n2);

// ٤) الحارس: كل جدول/فيو بيعمله الكود بـCREATE ... IF NOT EXISTS لازم يكون موجود بعد البوت.
//    (ده القياس المباشر: نقرا الـDDL من كل موديولات الجذر ونقارنه بالواقع — مش تخمين أسماء.)
const DDL = /CREATE\s+(?:TABLE|VIEW)\s+IF\s+NOT\s+EXISTS\s+([a-zA-Z_][a-zA-Z0-9_]*)/gi;
const defined = new Map();
for (const f of fs.readdirSync(ROOT)) {
  if (!f.endsWith('.js')) continue;
  let s = ''; try { s = fs.readFileSync(path.join(ROOT, f), 'utf8'); } catch (e) { continue; }
  let m; while ((m = DDL.exec(s))) { if (!defined.has(m[1])) defined.set(m[1], new Set()); defined.get(m[1]).add(f); }
}
ok('DEF-138: الكود بيعرّف جداول/فيوهات كتير (القياس شغال)', defined.size >= 400, String(defined.size));
const missing = [...defined.keys()].filter((t) => !BT.exists(t));
ok('DEF-138: مفيش جدول/فيو معرّف في الكود وناقص بعد البوت', missing.length === 0,
  missing.map((t) => t + ' <- ' + [...defined.get(t)].slice(0, 2).join(',')).join(' · '));

// ٥) السيرفر بينادي الخطوة وقت البوت (مش سطر ميت في ملف)
const SRV = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
ok('DEF-138: server.js بينادي boottables.ensureAll() وقت البوت', /require\('\.\/boottables'\)\.ensureAll\(\)/.test(SRV));

console.log('\nDEF-138: ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
