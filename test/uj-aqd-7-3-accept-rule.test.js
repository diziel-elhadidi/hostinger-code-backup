'use strict';
// ============================================================================
// UJ-AQD-7.3 — قاعدة القبول: مفيش قبول لو الإجباري ناقص
//   node test/uj-aqd-7-3-accept-rule.test.js
//
// البند: قبول السواق/الوكيل بيمشي على قواعد (إجباري · تفضيلي · مانع): الإجباري
// الناقص بيوقف القبول، المانع بيرفض، والتفضيلي بيزوّد النسبة. التيست بيحط قواعد
// حقيقية في cand_rules وبينادي agentrules.decide/evaluateAgent الحقيقية.
// ============================================================================
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');

let pass = 0, fail = 0;
const t = (label, fn) => { try { fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };

const DIR = path.join(os.homedir(), '.dz-test-aqd73');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const CR = require('../candrules');
const AR = require('../agentrules');
// candrules بتعمل الجدول عند التحميل (candrules.js:15)

const addRule = (o) => D.db.prepare('INSERT INTO cand_rules(kind,scope,level,field,op,value,weight,note,active,created_at) VALUES(?,?,?,?,?,?,?,?,1,?)')
  .run(o.kind || '*', o.scope || null, o.level, o.field, o.op || 'exists', o.value || null, o.weight || 0, o.note || '', new Date().toISOString()).lastInsertRowid;

const DRV = D.insert('drivers', { name: 'سواق القواعد', phone: '01000000821', status: 'نشط', approval: 'معتمد', license_no: 'L-21', license_exp: '2030-01-01', is_test: 0 }, 'test');

// القواعد الافتراضية بتشترط مستندات مش موجودة في التيست — بنقفلها عشان نقيس قاعدة واحدة كل مرة
D.db.prepare('UPDATE cand_rules SET active=0').run();
const MAND = addRule({ kind: 'driver', level: 'mandatory', field: 'phone', op: 'exists', note: 'رقم موبايل صحيح' });
D.db.prepare('UPDATE drivers SET phone=? WHERE code=?').run('123', DRV);

t('قاعدة إجبارية ناقصة = «موقوف» مش «مقبول»', () => {
  const d = AR.decide(DRV, 'driver');
  ok(d.ok === true, 'التقييم فشل: ' + JSON.stringify(d).slice(0, 100));
  ok(d.decision === 'hold', 'القرار ' + d.decision + ' مش hold');
  ok(d.can_accept === false, 'can_accept بقت true والإجباري ناقص');
  ok((d.mandatory_missing || []).length >= 1, 'الإجباري الناقص مش متسجل');
  ok(d.reasons.some((r) => /ناقص إجباري/.test(r)), 'السبب مش بيقول ناقص إجباري: ' + JSON.stringify(d.reasons));
});

t('لما الإجباري يكمل = «مقبول»', () => {
  D.db.prepare('UPDATE drivers SET phone=? WHERE code=?').run('01000000821', DRV);
  const d = AR.decide(DRV, 'driver');
  ok(d.decision === 'accept', 'القرار ' + d.decision + ' مش accept — ناقص: ' + JSON.stringify(d.mandatory_missing));
  ok(d.can_accept === true, 'can_accept لسه false');
  ok((d.mandatory_missing || []).length === 0, 'لسه فيه إجباري ناقص');
});

t('قاعدة مانعة = «مرفوض» فورًا حتى لو الإجباري كامل', () => {
  D.insert('drivers', { name: 'سواق تاني', phone: '01000000821', status: 'نشط', approval: 'معتمد', is_test: 0 }, 'test');
  addRule({ kind: 'driver', level: 'blocking', field: 'phone_dup', op: 'exists', note: 'رقم مكرر' });
  const d = AR.decide(DRV, 'driver');
  ok(d.decision === 'reject', 'القرار ' + d.decision + ' مش reject');
  ok(d.can_accept === false, 'المانع مامنعش القبول');
  ok(d.reasons.some((r) => /مانع/.test(r)), 'السبب مش بيقول مانع');
});

t('السواق مالوش نسبة مخترعة', () => {
  ok(AR.pctOf(DRV, 'driver') === null, 'السواق طلعت له نسبة');
});

t('سجل مش موجود = نتيجة واضحة مش رمي', () => {
  const d = AR.decide('NO-SUCH', 'driver');
  ok(d.ok === false && /غير موجود/.test(d.why), 'النتيجة مش واضحة: ' + JSON.stringify(d));
});

t('البروفايل بيتبني من سجل الوكيل نفسه', () => {
  const prof = AR.profileOf(DRV, 'driver');
  ok(prof && prof.kind === 'driver' && prof.phone === '01000000821', 'البروفايل غلط: ' + JSON.stringify(prof).slice(0, 120));
  ok(prof.self_code === DRV, 'كود السجل مش في البروفايل');
});

console.log('\nCOUNTER ok=' + pass + ' bad=' + fail);
console.log(fail ? fail + ' فشل · ' + pass + ' نجح' : 'كله تمام — ' + pass + ' نجح');
process.exit(fail ? 1 : 0);
