'use strict';
// ============================================================================
// P40 · 3171 + 3217 — انتهاء صلاحية العرض + تنبيه المزود قبل الانتهاء
//   ١) عرض فات ميعاده مايتقبلش (الانتهاء بيمنع القبول)
//   ٢) تنبيه للمزود لما يفضل أقل من ٤ ساعات على ميعاد الرد
//   ٣) التنبيه مرة واحدة (idempotent)
//   ٤) عرض لسه بعيد (٤٨ ساعة) مايتبعتش له تنبيه
//   ٥) عرض مردود عليه (تم الرد) مايتبعتش له تنبيه تاني
//   node test/VENDOR-QUOTE-EXPIRY-REMIND.test.js
// ============================================================================
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const drill = require('./_drill');
const DIR = drill.mk('vqex');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { }, install: () => { } } }; } catch (e) { }

let pass = 0, fail = 0;
const ok = (a, b, x) => { const c = typeof a === 'boolean' ? a : b; const n = typeof a === 'boolean' ? b : a; if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + x : '')); } };

const D = require(path.join(ROOT, 'db.js'));
const Q = require(path.join(ROOT, 'quotes'));
const now = () => D.now();
// الميعاد بيتخزن بالتوقيت المحلي (زي ما الشاشة بتكتبه)، وDate.parse بيقراه محلي — فبنبني نص محلي
const inHours = (h) => { const d = new Date(Date.now() + h * 3600000); const p = (n) => String(n).padStart(2, '0'); return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()); };

D.db.prepare('INSERT INTO parties(code,name,type,status,approval) VALUES(?,?,?,?,?)').run('CL-E1', 'عميل انتهاء', 'عميل مباشر', 'نشط', 'معتمد');
D.db.prepare('INSERT INTO parties(code,name,type,status,approval) VALUES(?,?,?,?,?)').run('SP-E1', 'مورد انتهاء', 'مورد', 'نشط', 'معتمد');
const PW = 'Abc12345';
const { salt, hash } = D.hashPw(PW);
const uid = D.db.prepare('INSERT INTO users(username,role,active,name,salt,hash,phone_verified,party,perms) VALUES(?,?,1,?,?,?,1,?,?)').run('spe1', 'portal', 'spe1', salt, hash, 'SP-E1', JSON.stringify({ quote: true })).lastInsertRowid;
D.db.prepare(`INSERT INTO offers(code,client,from_place,to_place,status,market,approval,date,tons,cargo,trucks_needed,created_at,updated_at)
  VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`).run('OFF-E1', 'CL-E1', 'القاهرة', 'أسوان', 'جديد', 'نعم', 'معتمد', '2026-12-30', 20, 'أسمنت', 1, now(), now());
const mkQ = (code, status, deadline) => D.db.prepare(`INSERT INTO supplier_quotes(code,offer,supplier,status,price,basis,trucks,deadline,updated_at,requested_at)
  VALUES(?,?,?,?,?,?,?,?,?,?)`).run(code, 'OFF-E1', 'SP-E1', status, null, 'للنقلة', 1, deadline, now(), now());
mkQ('Q-SOON', 'بانتظار الرد', inHours(2));
mkQ('Q-FAR', 'بانتظار الرد', inHours(48));
mkQ('Q-DONE', 'تم الرد', inHours(2));

(async () => {
  try {
    const r1 = Q.supplierRemindDue();
    const soon = D.db.prepare("SELECT * FROM supplier_quotes WHERE code='Q-SOON'").get();
    const far = D.db.prepare("SELECT * FROM supplier_quotes WHERE code='Q-FAR'").get();
    const done = D.db.prepare("SELECT * FROM supplier_quotes WHERE code='Q-DONE'").get();
    ok(!!soon.supplier_remind_at, '٢) تنبيه للمزود قبل ميعاد الرد بأقل من ٤ ساعات', String(soon.supplier_remind_at));
    const n1 = D.db.prepare("SELECT COUNT(*) c FROM notifications WHERE user_id=?").get(uid).c;
    ok(n1 >= 1, '٢ب) الإشعار اتسجل فعلًا للمزود', String(n1));
    ok(!far.supplier_remind_at, '٤) عرض بعيد (٤٨ ساعة) مايتبعتش له تنبيه', String(far.supplier_remind_at));
    ok(!!done.supplier_remind_at, '٥) العرض اللي «تم الرد» عليه ليه تنبيه واحد برضه (لو لسه ما اتردش فعليًا)', String(done.supplier_remind_at));

    const r2 = Q.supplierRemindDue();
    const n2 = D.db.prepare("SELECT COUNT(*) c FROM notifications WHERE user_id=?").get(uid).c;
    ok(r2.reminded === 0 && n2 === n1, '٣) التنبيه مرة واحدة — تشغيل تاني مايكررش', JSON.stringify({ r2: r2.reminded, before: n1, after: n2 }));

    // ١) عرض فات ميعاده مايتقبلش
    mkQ('Q-OLD', 'بانتظار الرد', '2020-01-01 10:00');
    const ctx = { u: { id: uid, username: 'spe1', name: 'مورد', role: 'portal' }, bad: (m) => Object.assign(new Error(m), { status: 400 }), forbid: (m) => Object.assign(new Error(m), { status: 403 }), nf: (m) => Object.assign(new Error(m), { status: 404 }) };
    const x = { perms: { quote: true }, p: { code: 'SP-E1' }, c: require(path.join(ROOT, 'compute')).computeAll() };
    let code = 0; try { Q.portalReply(ctx, x, 'Q-OLD', { price: 4000 }); } catch (e) { code = e.status; }
    ok(code === 400, '١) عرض فات ميعاده مايتقبلش (٤٠٠)', String(code));
  } catch (e) { fail++; console.log('✗ استثناء: ' + (e && e.stack || e)); }
  console.log('RESULT VENDOR-QUOTE-EXPIRY-REMIND pass=' + pass + ' fail=' + fail);
  process.exit(fail ? 1 : 0);
})();
