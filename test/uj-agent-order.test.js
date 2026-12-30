'use strict';
// ============================================================================
// UJ-AGENT-09 — الطلب كعميل: الوكيل بيطلب بشرطه هو (نسبة على النقلة، مفيش آجل)،
// والعمولة بتتخصم من حساب العربية وبتستحق له — نفس الرقم من نفس الدالة (agentcomm).
//   node test/uj-agent-order.test.js
// ============================================================================
const path = require('node:path');
const fs = require('node:fs');

const DIR = path.join(__dirname, '..', '.testdata-ujagentorder');
fs.rmSync(DIR, { recursive: true, force: true });
fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR;
process.env.NODE_ENV = 'test';
process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
process.env.BOOTFP_DB = path.join(DIR, 'app.db');

try {
  const ep = require.resolve('../envguard');
  require.cache[ep] = {
    id: ep, filename: ep, loaded: true,
    exports: {
      ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {},
      drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test',
      envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }),
    },
  };
} catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}

const D = require('../db');
// portal بيضيف أعمدة agent_code/agent_pct على offers — لازم يتحمّل قبل البيانات
const P = require('../portal');
const AG = require('../agent');
const AC = require('../agentcomm');
const PA = require('../partneracct');
const K = require('../compute');

let pass = 0, fail = 0;
const t = async (label, fn) => { try { await fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };

const cols = (tb) => { try { return new Set(D.db.prepare(`PRAGMA table_info("${tb}")`).all().map((r) => r.name)); } catch (e) { return new Set(); } };
const ins = (tb, o) => { const have = cols(tb); const k = Object.keys(o).filter((x) => have.has(x)); if (!k.length) return null; return D.db.prepare(`INSERT INTO "${tb}" (${k.map((x) => `"${x}"`).join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map((x) => o[x])); };
const today = new Date().toISOString().slice(0, 10);

// ---------- البيانات: وكيل عنده طرف، مالك عربيته هو المورد عليها، وعربية ----------
ins('parties', { code: 'OW-1', name: 'مالك العربية', type: 'مالك فرد', status: 'نشط', approval: 'معتمد', phone: '01000000002' });
ins('parties', { code: 'AG-1', name: 'وكيل ديزل', type: 'مورد', status: 'نشط', approval: 'معتمد', phone: '01000000004' });
ins('agents', { code: 'AG-001', user_id: null, name: 'وكيل ديزل', phone: '01000000004', own_party: 'AG-1', status: 'نشط', reg_fee: 500, trip_pct: 2, join_date: today, created_at: D.now(), created_by: 'admin' });
ins('trucks', { code: 'TK-1', type: 'تريلا', supplier: 'OW-1', owner1: 'OW-1', status: 'متاحة', approval: 'معتمد', head_plate: 'ط ب ج 1234', head_exp: '2028-12-31', insurance_exp: '2028-12-31', tons: 40 });
// الطلب اللي الوكيل عمله بنفسه: عليه كوده ونسبته وقت الطلب (زي ما portal.js بيكتبهم)
ins('offers', { code: 'ORD-1', status: 'تم الاتفاق', client: 'AG-1', agent_code: 'AG-001', agent_pct: 2, source: 'تطبيق (وكيل)' });
// ٢٢ ديسمبر ٢٠٢٦ (أمر main): العمولة بتستحق بعد اعتماد النقلة — عمولة على شغل غير معتمد = فلوس على شغل مفتوح.
//   APPROVAL-DEFAULT (83969b82) خلّى النقلة الجديدة «بانتظار الموافقة»، فالتيست بيعتمد نقلته قبل ما يقيس كشف الوكيل.
ins('operations', { approval: 'معتمد', code: 'OP-1', offer: 'ORD-1', truck: 'TK-1', status: 'مقفلة مالياً', start_date: today, date: today, s_rate: 1000, s_cur: 'EGP', from_place: 'PL-1', to_place: 'PL-2', is_test: 0 });
try { ins('attachments', { entity: 'operations', ref_code: 'OP-1', kind: K.POD_KIND, name: 'pod.pdf', mime: 'application/pdf', size: 1, stored: 'pod-store', created_at: D.now(), created_by: 'test' }); } catch (e) {}
D.bump();

const agentUser = { id: 77, username: 'ag-user', name: 'وكيل', role: 'portal', party: 'AG-1', perms: '{}' };
const agentRow = D.db.prepare('SELECT * FROM agents WHERE code=?').get('AG-001');

(async () => {
  // ---------- شروط الوكيل: من سجل الوكيل، مش شروط العميل الائتمانية ----------
  await t('UJ-AGENT-09 الوكيل بيطلب بشرطه: نسبة على النقلة ومفيش آجل', () => {
    const h = P.home(agentUser);
    ok(h && h.terms, 'الشروط مش راجعة في بوابة الوكيل');
    ok(h.terms.kind === 'agent' && h.terms.agent === 'AG-001', 'الشروط مش من سجل الوكيل: ' + JSON.stringify(h.terms));
    ok(h.terms.pay_basis === 'per_trip', 'أساس السداد: ' + h.terms.pay_basis);
    ok(h.terms.credit === false && h.terms.trusted_required === false, 'الوكيل أخد شروط العميل الائتمانية: ' + JSON.stringify(h.terms));
    ok(+h.terms.trip_pct === 2, 'نسبة الوكيل: ' + h.terms.trip_pct);
  });

  await t('UJ-AGENT-09 الوكيل بيشوف الطلب اللي عمله بنفسه في طلباته', () => {
    const h = P.home(agentUser);
    const mine = (h.requests || []).map((r) => r.code);
    ok(mine.includes('ORD-1'), 'طلبه مش ظاهر: ' + JSON.stringify(mine));
  });

  // ---------- العمولة: نسبة الطلب × تكلفة العربية ----------
  await t('UJ-AGENT-09 العمولة = نسبة الطلب × تكلفة العربية', () => {
    const c = K.computeAll();
    const comm = AC.ofOperation(c.maps.ops.get('OP-1'), c.maps.off.get('ORD-1'));
    ok(comm, 'مفيش عمولة محسوبة');
    ok(comm.agent === 'AG-001' && +comm.pct === 2, 'الوكيل/النسبة: ' + JSON.stringify(comm));
    ok(Math.abs(+comm.base - 1000) < 0.01, 'أساس العمولة مش تكلفة العربية: ' + comm.base);
    ok(Math.abs(+comm.amount - 20) < 0.01, 'العمولة غلط: ' + comm.amount);
  });

  await t('UJ-AGENT-09 النسبة بتتثبت على الطلب: تغيير نسبة الوكيل بعد كده مش بيرجع يغيّر العمولة', () => {
    D.db.prepare('UPDATE agents SET trip_pct=5 WHERE code=?').run('AG-001');
    D.bump();
    const c = K.computeAll();
    const comm = AC.ofOperation(c.maps.ops.get('OP-1'), c.maps.off.get('ORD-1'));
    ok(comm && +comm.pct === 2 && Math.abs(+comm.amount - 20) < 0.01, 'العمولة اتغيرت بنسبة الوكيل الجديدة: ' + JSON.stringify(comm));
    D.db.prepare('UPDATE agents SET trip_pct=2 WHERE code=?').run('AG-001');
    D.bump();
  });

  // ---------- نفس الرقم على الحسابين ----------
  await t('UJ-AGENT-09 نفس الرقم على حساب العربية وحساب الوكيل (مفيش حساب مرتين)', () => {
    const c = K.computeAll();
    const comm = AC.ofOperation(c.maps.ops.get('OP-1'), c.maps.off.get('ORD-1'));
    const st = AG.stats(c, D.db.prepare('SELECT * FROM agents WHERE code=?').get('AG-001'));
    ok(st.own.length === 1 && st.own[0].code === 'OP-1', 'طلب الوكيل مش في حساباته: ' + JSON.stringify(st.own.map((x) => x.code)));
    ok(Math.abs(st.own[0].commission - comm.amount) < 0.01, 'عمولة كشف الوكيل ≠ عمولة الطلب: ' + st.own[0].commission + ' vs ' + comm.amount);
    ok(Math.abs(st.sum.own_earned - comm.amount) < 0.01, 'إجمالي مستحق الوكيل: ' + st.sum.own_earned);
    ok(st.trips.length === 0, 'النقلة اتحسبت مرتين في حساب الوكيل: ' + JSON.stringify(st.trips.map((x) => x.code)));
    const lines = PA.buildLines({ owner: 'OW-1', trucks: ['TK-1'], as: 'owner', showTest: false }).lines;
    const ln = lines.find((l) => l.operation === 'OP-1');
    ok(ln && ln.supplier_side === true, 'النقلة مش ظاهرة على حساب المالك/المورد: ' + JSON.stringify(ln || null));
    ok(Math.abs(+ln.agent_commission - comm.amount) < 0.01, 'الخصم على حساب العربية ≠ عمولة الطلب: ' + ln.agent_commission);
    ok(Math.abs(+ln.pending_due - (1000 - comm.amount)) < 0.01, 'المستحق على العربية مش ناقص العمولة: ' + ln.pending_due);
  });

  console.log(fail ? `\n${fail} فشل · ${pass} نجح` : `\n${pass} نجح · 0 فشل`);
  process.exit(fail ? 1 : 0);
})();
