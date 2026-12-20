'use strict';
// ============================================================================
// UJ-AQA-6 — «وكيل في خطر» بيظهر في التنبيهات (نفس notify.js، مفيش نظام جديد)
//   node test/uj-aqa-6-alerts.test.js
// ============================================================================
const path = require('node:path');
const fs = require('node:fs');

const DIR = path.join(__dirname, '..', '.testdata-ujrisk');
fs.rmSync(DIR, { recursive: true, force: true });
fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR;
process.env.NODE_ENV = 'test';

try {
  const ep = require.resolve('../envguard');
  require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: {
    ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {},
    drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test',
    envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }),
  } };
} catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}

const D = require('../db');
const AQA = require('../agentacq');
const AA = require('../appapi');
AA.ensureTables();

let pass = 0, fail = 0;
const t = async (label, fn) => { try { await fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };
const today = new Date().toISOString().slice(0, 10);
const daysAgo = (n) => { const d = new Date(today + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10); };

// --- مستلمين: أدمن + مبيعات (لازم يستقبلوا)، وتشغيل (مالوش علاقة بالوكلاء)
const mkUser = (username, role) => Number(D.db.prepare("INSERT INTO users(username,name,role,salt,hash,active,phone,created_at) VALUES(?,?,?,?,?,1,?,?)")
  .run(username, username, role, 's', 'h', '0100000' + Math.floor(1000 + Math.random() * 8999), D.now()).lastInsertRowid);
const U_ADMIN = mkUser('qa-admin', 'admin');
const U_SALES = mkUser('qa-sales', 'sales');
const U_OPS = mkUser('qa-ops', 'operations');

// --- وكيل ساكت ٩٠ يوم (له نقلة قديمة واحدة)
const AG_IDLE = 'AG-IDLE';
D.db.prepare("INSERT INTO agents(code,name,phone,status,track,join_date) VALUES(?,?,?,?,?,?)").run(AG_IDLE, 'وكيل ساكت', '01000000311', 'نشط', 'عام', daysAgo(200));
// --- وكيل من غير أي نقلة
const AG_NONE = 'AG-NONE';
D.db.prepare("INSERT INTO agents(code,name,phone,status,track,join_date) VALUES(?,?,?,?,?,?)").run(AG_NONE, 'وكيل لسه بادي', '01000000312', 'نشط', 'عام', daysAgo(10));
// --- وكيل شغال (نقلة قريبة)
const AG_LIVE = 'AG-LIVE';
D.db.prepare("INSERT INTO agents(code,name,phone,status,track,join_date) VALUES(?,?,?,?,?,?)").run(AG_LIVE, 'وكيل شغال', '01000000313', 'نشط', 'عام', daysAgo(120));

const P1 = D.insert('parties', { name: 'مالك تنبيه', type: 'مالك فرد', status: 'نشط', approval: 'معتمد', phone: '01000000314', is_test: 0 }, 'test');
const CL = D.insert('parties', { name: 'عميل تنبيه', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', phone: '01000000315', is_test: 0 }, 'test');
const TR = D.insert('trucks', { head_plate: 'س ت ق 9001', type: 'تريلا', tons: 30, status: 'متاحة', approval: 'معتمد', is_test: 0 }, 'test');
const DR = D.insert('drivers', { name: 'سواق تنبيه', phone: '01000000316', status: 'نشط', approval: 'معتمد', license_no: 'L-9', license_exp: '2030-01-01', national_id: '29001011239999', is_test: 0 }, 'test');
const mkOp = (agent, date, status) => {
  const code = D.insert('operations', { client: CL, truck: TR, driver: DR, start_date: date, delivery_date: status === 'تم التسليم' ? date : null, status, approval: 'معتمد' }, 'test');
  D.db.prepare('INSERT INTO op_agent(operation,agent,party,pct,status,created_at) VALUES(?,?,?,?,?,?)').run(code, agent, P1, 5, 'active', D.now());
  return code;
};
mkOp(AG_IDLE, daysAgo(90), 'تم التسليم');   // آخر نقلة من ٣ شهور
mkOp(AG_LIVE, daysAgo(3), 'تم التسليم');    // شغال

const notes = (uid, kind) => D.db.prepare('SELECT * FROM notifications WHERE user_id=? AND kind=? ORDER BY id').all(uid, kind);

(async () => {
  let first = null;

  await t('UJ-AQA-6 وكيل ساكت ووكيل بادي بيطلعوا «في خطر» على لوحة الاستقطاب', () => {
    const b = AQA.board(50);
    ok(b.find((x) => x.agent === AG_IDLE).at_risk === true, 'الوكيل الساكت مش في خطر');
    ok(b.find((x) => x.agent === AG_NONE).at_risk === true, 'الوكيل اللي من غير نقلات مش في خطر');
    ok(b.find((x) => x.agent === AG_LIVE).at_risk === false, 'الوكيل الشغال اتقال عليه في خطر');
  });

  await t('UJ-AQA-6 التنبيه بيتصدر: وكيلين في خطر = تنبيهين', () => {
    first = AQA.alertTick();
    ok(first && first.due === 2, 'المطلوب: ' + JSON.stringify(first));
    ok(first.sent === 2, 'المتبعت: ' + first.sent);
  });

  await t('UJ-AQA-6 التنبيه بيوصل للأدمن والمبيعات — بنفس مركز الإشعارات', () => {
    const a = notes(U_ADMIN, 'agent_risk'), s = notes(U_SALES, 'agent_risk');
    ok(a.length === 2, 'إشعارات الأدمن: ' + a.length);
    ok(s.length === 2, 'إشعارات المبيعات: ' + s.length);
    ok(a.every((n) => n.title === 'وكيل في خطر'), 'العنوان: ' + a.map((n) => n.title).join('|'));
    ok(a.every((n) => n.url === '/agent-acq'), 'اللينك: ' + a.map((n) => n.url).join('|'));
    ok(a.some((n) => String(n.body).includes('وكيل ساكت')) && a.some((n) => String(n.body).includes('وكيل لسه بادي')), 'الأسماء: ' + a.map((n) => n.body).join(' | '));
  });

  await t('UJ-AQA-6 التشغيل مالوش إشعار — النوع ده للإدارة والمبيعات', () => {
    ok(notes(U_OPS, 'agent_risk').length === 0, 'التشغيل استلم تنبيه وكيل');
  });

  await t('UJ-AQA-6 الوكيل الشغال مفيش عليه تنبيه', () => {
    const all = notes(U_ADMIN, 'agent_risk');
    ok(!all.some((n) => String(n.body).includes('وكيل شغال')), 'اتنبّه على وكيل شغال');
  });

  await t('UJ-AQA-6 مفيش تكرار في نفس الشهر', () => {
    const again = AQA.alertTick();
    ok(again.due === 2 && again.sent === 0 && again.skipped === 2, 'تاني تشغيل: ' + JSON.stringify(again));
    ok(notes(U_ADMIN, 'agent_risk').length === 2, 'اتكرر: ' + notes(U_ADMIN, 'agent_risk').length);
  });

  await t('UJ-AQA-6 فيه سجل للتنبيهات المبعوتة (زي lic_alert_log)', () => {
    const n = D.db.prepare('SELECT COUNT(*) c FROM agent_risk_alert_log').get().c;
    ok(n === 2, 'صفوف السجل: ' + n);
  });

  await t('UJ-AQA-6 التشغيل الدوري مربوط (start موجود ومش بيكسر)', () => {
    ok(typeof AQA.start === 'function', 'start مش موجود');
  });

  console.log(fail ? `\n${fail} فشل · ${pass} نجح` : `\n${pass} نجح · 0 فشل`);
  process.exit(fail ? 1 : 0);
})();
