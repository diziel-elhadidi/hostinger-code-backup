'use strict';
// ============================================================================
// UJ-AQA-7.3 — قاعدة القبول: مفيش قبول لو الإجباري ناقص (kind=agent)
//   node test/uj-aqa-7-3.test.js
//
// التيست بيزرع شروط وكيل في cand_rules زي شاشة الإدارة، وبينادي candrules.canAccept
// الحقيقية على طلبات تسجيل حقيقية في الجدول: ناقص الإجباري = مرفوض، مكتمل = مقبول،
// ومانع = مرفوض فورًا.
// ============================================================================
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');

let pass = 0, fail = 0;
const t = (label, fn) => { try { fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };

const DIR = path.join(os.homedir(), '.dz-test-aqa73');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const CR = require('../candrules');

function rule(level, field, op, value, weight) {
  D.db.prepare('INSERT INTO cand_rules (kind, scope, level, field, op, value, weight, active, note, created_at, created_by) VALUES (?,?,?,?,?,?,?,1,?,?,?)')
    .run('agent', null, level, field, op, value == null ? null : String(value), weight || 10, level + ':' + field, D.now(), 'test');
}
try { D.wipeTable('cand_rules', { reason: 'UJ-AQA-7.3 drill' }); } catch (e) { D.db.prepare('UPDATE cand_rules SET active=0').run(); }
rule('mandatory', 'phone', 'exists', null, 0);
rule('blocking', 'phone_dup', 'exists', null, 0);

function signup(name, phone) {
  const uid = D.db.prepare("INSERT INTO users (username,name,role,salt,hash,active) VALUES (?,?, 'applicant','s','h',1)").run('aqa73-' + name, name).lastInsertRowid;
  return D.db.prepare("INSERT INTO signups (kind,name,phone,status,created_at,user_id) VALUES ('agent',?,?,'بانتظار التحقق',?,?)").run(name, phone, D.now(), uid).lastInsertRowid;
}

t('UJ-AQA-7.3: طلب وكيل بإجباري ناقص مرفوض', () => {
  const id = signup('وكيل ناقص', '999');
  const r = CR.canAccept(id);
  ok(r.ok === false, 'قبل طلب ناقص');
  ok(/إجباري/.test(String(r.why)), 'السبب: ' + r.why);
});

t('UJ-AQA-7.3: طلب وكيل مكتمل مقبول', () => {
  const id = signup('وكيل كامل', '01055556666');
  const r = CR.canAccept(id);
  ok(r.ok === true, 'رفض طلب مكتمل: ' + r.why);
});

t('UJ-AQA-7.3: شرط مانع بيرفض حتى لو الإجباري مكتمل', () => {
  const pcols = new Set(D.db.prepare('PRAGMA table_info(parties)').all().map((r) => r.name));
  const prow = { code: 'PT-AQA73', name: 'طرف بنفس الرقم', type: 'عميل', phone: '01077778888', status: 'نشط' };
  const pk = Object.keys(prow).filter((k) => pcols.has(k));
  D.db.prepare('INSERT INTO parties (' + pk.map((k) => '"' + k + '"').join(',') + ') VALUES (' + pk.map(() => '?').join(',') + ')').run(...pk.map((k) => prow[k]));
  const id = signup('وكيل مكرر', '01077778888');
  const r = CR.canAccept(id);
  ok(r.ok === false, 'قبل طلب فيه مانع');
  ok(/مانع/.test(String(r.why)), 'السبب: ' + r.why);
});

console.log('\nuj-aqa-7-3: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
