'use strict';
// ============================================================================
// UJ-AQH-8 · UJ-AQH-8.1 · UJ-AQH-8.2 · UJ-AQH-8.3 — محرك شروط قبول المرشح
//   node test/uj-aqh-8.test.js
//
// البنود:
//   UJ-AQH-8    شروط إجبارية (لازم) — ناقصها = مفيش قبول
//   UJ-AQH-8.1  شروط تفضيلية (بتزوّد النسبة)
//   UJ-AQH-8.2  شروط مانعة (ترفض فورًا)
//   UJ-AQH-8.3  قاعدة القبول: مفيش قبول لو الإجباري ناقص
//
// التيست بينادي المحرك الحقيقي (candrules.evaluate / canAccept) على قاعدة دريل
// وبيزرع الشروط في جدول cand_rules زي ما شاشة الإدارة بتعمل.
// ============================================================================
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');

let pass = 0, fail = 0;
const t = (label, fn) => { try { fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };

const DIR = path.join(os.homedir(), '.dz-test-aqh8');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const CR = require('../candrules');

// شروط زي اللي بتتضاف من الشاشة
function rule(level, field, op, value, weight) {
  D.db.prepare('INSERT INTO cand_rules (kind, scope, level, field, op, value, weight, active, note, created_at, created_by) VALUES (?,?,?,?,?,?,?,1,?,?,?)')
    .run('*', null, level, field, op, value == null ? null : String(value), weight || 10, level + ':' + field, D.now(), 'test');
}
try { D.wipeTable('cand_rules', { reason: 'UJ-AQH-8 test drill' }); } catch (e) { D.db.prepare('UPDATE cand_rules SET active=0').run(); }
rule('mandatory', 'phone', 'exists', null, 0);       // رقم صحيح = إجباري
rule('preferred', 'email', 'exists', null, 20);      // بريد = تفضيلي (٢٠ نقطة)
rule('blocking', 'phone_dup', 'exists', null, 0);    // رقم مستخدم في حساب تاني = مانع

t('UJ-AQH-8: شرط إجباري ناقص ⇒ الطلب مش مقبول (hold)', () => {
  const ev = CR.evaluate({ id: 0, kind: 'driver', phone: '12345' }, []);
  ok(ev.mandatory_missing.length === 1, 'الإجباري الناقص: ' + JSON.stringify(ev.mandatory_missing));
  ok(ev.decision === 'hold', 'القرار: ' + ev.decision);
});

t('UJ-AQH-8: الشرط الإجباري متحقق ⇒ مفيش ناقص', () => {
  const ev = CR.evaluate({ id: 0, kind: 'driver', phone: '01012345678' }, []);
  ok(ev.mandatory_missing.length === 0, 'لسه ناقص: ' + JSON.stringify(ev.mandatory_missing));
});

t('UJ-AQH-8.1: الشرط التفضيلي بيزوّد النسبة', () => {
  const without = CR.evaluate({ id: 0, kind: 'driver', phone: '01012345678' }, []);
  const withMail = CR.evaluate({ id: 0, kind: 'driver', phone: '01012345678', email: 'a@b.com' }, []);
  ok(without.max > 0, 'مفيش وزن تفضيلي محسوب');
  ok(withMail.score > without.score, 'النقاط مازادتش: ' + without.score + ' → ' + withMail.score);
  ok(withMail.percent === 100, 'النسبة: ' + withMail.percent);
  ok(without.percent === 0, 'النسبة من غير بريد: ' + without.percent);
});

t('UJ-AQH-8.2: الشرط المانع بيرفض فورًا (reject)', () => {
  // رقم مستخدم في حساب تاني ⇒ phone_dup
  const pcols = new Set(D.db.prepare('PRAGMA table_info(parties)').all().map((r) => r.name));
  const prow = { code: 'PT-AQH8', name: 'طرف بنفس الرقم', type: 'عميل', phone: '01098765432', status: 'نشط' };
  const pk = Object.keys(prow).filter((k) => pcols.has(k));
  D.db.prepare('INSERT INTO parties (' + pk.map((k) => '"' + k + '"').join(',') + ') VALUES (' + pk.map(() => '?').join(',') + ')').run(...pk.map((k) => prow[k]));
  const ev = CR.evaluate({ id: 0, kind: 'driver', phone: '01098765432' }, []);
  ok(ev.blocking_hits.length === 1, 'المانع ماضربش: ' + JSON.stringify(ev.blocking_hits));
  ok(ev.decision === 'reject', 'القرار: ' + ev.decision);
});

t('UJ-AQH-8.3: canAccept بيرفض الإجباري الناقص ويقبل المكتمل', () => {
  const uid1 = D.db.prepare("INSERT INTO users (username,name,role,salt,hash,active) VALUES ('aqh8-s1','مرشح','applicant','s','h',1)").run().lastInsertRowid;
  const r1 = D.db.prepare("INSERT INTO signups (kind,name,phone,status,created_at,user_id) VALUES ('driver','مرشح ناقص','12345','بانتظار التحقق',?,?)").run(D.now(), uid1).lastInsertRowid;
  const bad = CR.canAccept(r1);
  ok(bad.ok === false, 'قبل طلب ناقص');
  ok(/إجباري/.test(String(bad.why)), 'السبب: ' + bad.why);
  const uid2 = D.db.prepare("INSERT INTO users (username,name,role,salt,hash,active) VALUES ('aqh8-s2','مرشح٢','applicant','s','h',1)").run().lastInsertRowid;
  const r2 = D.db.prepare("INSERT INTO signups (kind,name,phone,status,created_at,user_id) VALUES ('driver','مرشح كامل','01011112222','بانتظار التحقق',?,?)").run(D.now(), uid2).lastInsertRowid;
  const good = CR.canAccept(r2);
  ok(good.ok === true, 'رفض طلب مكتمل: ' + good.why);
});

console.log('\nuj-aqh-8: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
