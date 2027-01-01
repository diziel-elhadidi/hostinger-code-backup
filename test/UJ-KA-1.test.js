'use strict';
// test/UJ-KA-1.test.js — «تصنيف العميل (A / B / C)»
// شرط الإقفال: دليل — شحنة #1، خطوة الطلب · التصنيف بيتحفظ على العميل وبيغيّر المعاملة والتسعير.
// بيقيس keyaccounts.tierOf: التصنيف اليدوي على الطرف، التصنيف المسمّى من الإعدادات، وترتيب الأولوية A<B<C.
const path = require('node:path'); const os = require('node:os'); const fs = require('node:fs');
const N = require('./_named')('UJ-KA-1');
const DIR = path.join(os.homedir(), '.dz-test-ujka1-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assert: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
const D = require('../db');
const KA = require('../keyaccounts');
const SNAP = { R: { parties: [], operations: [], offers: [], invoices: [], ledger: [] }, maps: { par: new Map(), off: new Map(), op: new Map() }, at: D.now() };
(async () => {
  const t = D.now();
  const mk = (code, tier, mode) => D.db.prepare('INSERT INTO parties(code,name,type,status,created_at,approval,credit_limit,client_class,tier,tier_mode) VALUES(?,?,?,?,?,?,?,?,?,?)').run(code, 'عميل ' + code, 'عميل مباشر', 'نشط', t, 'معتمد', 1000000, 'شركة', tier, mode);
  mk('KA-1', 'A', 'يدوي'); mk('KA-2', 'C', 'يدوي'); mk('KA-3', '', 'آلي');
  D.bump();
  N.ok(Array.isArray(KA.TIERS) && KA.TIERS.join(',') === 'A,B,C', '١) التصنيفات مقفولة على A · B · C', { tiers: KA.TIERS });
  N.ok(KA.RANK.A === 1 && KA.RANK.B === 2 && KA.RANK.C === 3, '٢) ترتيب الأولوية A قبل B قبل C', { rank: KA.RANK });
  const a = KA.priorityOf('KA-1');
  N.ok(a.tier === 'A' && a.rank === 1, '٣) التصنيف المحفوظ على الطرف بيحدد الأولوية', { got: a.tier, rank: a.rank, mode: a.mode });
  const c = KA.priorityOf('KA-2');
  N.ok(c.tier === 'C' && c.rank === 3, '٤) تصنيف C بيرتب بعد A', { got: c.tier, rank: c.rank });
  const k1 = KA.isKey('KA-1');
  N.ok(k1.key === true && k1.tier === 'A', '٥) العميل المتصنّف بيتعامل كعميل كبير', { got: k1 });
  const auto = KA.priorityOf('KA-3');
  N.ok(auto.tier === null && auto.rank === 9, '٦) عميل آلي من غير معايير = غير مصنف (المعايير مستنية قرار محمد)', { got: auto.tier, rank: auto.rank });
  N.done();
})().catch((e) => { console.log('✗ x UJ-KA-1: الفحص وقع — ' + ((e && e.message) || e)); console.log('COUNTER ok=0 bad=1'); process.exit(1); });
