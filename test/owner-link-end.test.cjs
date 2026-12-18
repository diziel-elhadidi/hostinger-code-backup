'use strict';
// test/owner-link-end.test.cjs — بند «ربط المالك بالوكيل»: إنهاء العلاقة لازم يقفل صلاحية الوكيل على عربيات المالك
//   اللي بيتأكد: (١) قبل الإنهاء الوكيل شايف عربية المالك · (٢) بعد الإنهاء العلاقة «منتهية» والتعيين «منتهي»
//   والعربية خرجت من الأسطول · (٣) وكيل تاني ما بيتأثرش · (٤) تعيين من غير علاقة مفعّلة ميظهرش في الأسطول أصلًا.
//   على قاعدة حقيقية، مش محاكاة.
const path = require('node:path');
const fs = require('node:fs');

const DIR = path.join(__dirname, '..', '.testdata533');
fs.rmSync(DIR, { recursive: true, force: true });
fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR;
process.env.NODE_ENV = 'test';

let egPath = null; try { egPath = require.resolve('../envguard'); } catch (e) { egPath = null; }
if (egPath) require.cache[egPath] = {
  id: egPath, filename: egPath, loaded: true,
  exports: {
    ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW',
    assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
    testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test',
    envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }),
  },
};

const D = require('../db');
// الجداول دي بتتعمل في التشغيل العادي من appapi.js — على قاعدة فاضية بنعملها هنا
D.db.exec('CREATE TABLE IF NOT EXISTS agent_owner_links (id INTEGER PRIMARY KEY AUTOINCREMENT, agent TEXT, party TEXT, initiated_by TEXT, status TEXT, note TEXT, created_at TEXT, decided_at TEXT, decided_by TEXT)');
D.db.exec('CREATE TABLE IF NOT EXISTS truck_agents (id INTEGER PRIMARY KEY AUTOINCREMENT, truck TEXT, agent TEXT, party TEXT, status TEXT, created_at TEXT, decided_at TEXT)');
D.db.exec(`CREATE TABLE IF NOT EXISTS truck_agent_links (id INTEGER PRIMARY KEY AUTOINCREMENT, truck TEXT NOT NULL, agent_party TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'ملك غيره', status TEXT NOT NULL DEFAULT 'مطلوب', requested_by_side TEXT, requested_by_user TEXT, requested_at TEXT, decided_by_user TEXT, decided_at TEXT, ended_by TEXT, ended_at TEXT, end_reason TEXT, note TEXT, created_at TEXT, created_by TEXT, is_test INTEGER NOT NULL DEFAULT 0)`);
D.db.exec('CREATE TABLE IF NOT EXISTS truck_owner_links (id INTEGER PRIMARY KEY AUTOINCREMENT, truck TEXT, owner_party TEXT, status TEXT, created_at TEXT)');
const L = require('../links');
require('../linking'); // بيعمل جدول truck_agent_links

let pass = 0, fail = 0;
const t = (label, fn) => { try { fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const bad = (m) => Object.assign(new Error(m), { status: 400 });
const nf = (m) => Object.assign(new Error(m), { status: 404 });
const ok = (c, m) => { if (!c) throw new Error(m); };

// مالك أول + وكيلين + عربية لكل مالك
const P1 = D.insert('parties', { name: 'مالك أول', type: 'مورد', supplier_class: 'فرد', status: 'نشط', approval: 'معتمد', phone: '01000000533', is_test: 0 }, 'test');
const P2 = D.insert('parties', { name: 'مالك تاني', type: 'مورد', supplier_class: 'فرد', status: 'نشط', approval: 'معتمد', phone: '01000000534', is_test: 0 }, 'test');
D.db.prepare("INSERT INTO agents(code,name,phone,status,track) VALUES(?,?,?,?,?)").run('AG-533A', 'وكيل أول', '01000000535', 'نشط', 'عام');
D.db.prepare("INSERT INTO agents(code,name,phone,status,track) VALUES(?,?,?,?,?)").run('AG-533B', 'وكيل تاني', '01000000536', 'نشط', 'عام');
try { D.db.exec('ALTER TABLE agents ADD COLUMN own_party TEXT'); } catch (e) {}
const AG1 = 'AG-533A', AG2 = 'AG-533B';
const T1 = D.insert('trucks', { head_plate: 'ن ق ل 5331', type: 'تريلا ستارة', body_type: 'ستائر', tons: 30, owner1: P1, supplier: P1, status: 'متاحة', approval: 'معتمد', is_test: 0 }, 'test');
const T2 = D.insert('trucks', { head_plate: 'ن ق ل 5332', type: 'تريلا ستارة', body_type: 'ستائر', tons: 30, owner1: P2, supplier: P2, status: 'متاحة', approval: 'معتمد', is_test: 0 }, 'test');

// ربط مفعّل (وكيل أول ↔ مالك أول) + تعيين العربية على الوكيل في الجدولين
const linkId = D.db.prepare("INSERT INTO agent_owner_links(agent,party,initiated_by,status,created_at) VALUES(?,?,?,?,?)").run(AG1, P1, 'owner', 'active', D.now()).lastInsertRowid;
D.db.prepare("INSERT INTO truck_agents(truck,agent,party,status,created_at) VALUES(?,?,?,?,?)").run(T1, AG1, P1, 'active', D.now());
D.db.prepare("INSERT INTO truck_agent_links(truck,agent_party,status,created_at) VALUES(?,?,?,?)").run(T1, AG1, 'نشط', D.now());
// ربط مفعّل تاني (وكيل تاني ↔ مالك تاني) — لازم ما يتأثرش بالإنهاء
D.db.prepare("INSERT INTO agent_owner_links(agent,party,initiated_by,status,created_at) VALUES(?,?,?,?,?)").run(AG2, P2, 'owner', 'active', D.now()).lastInsertRowid;
D.db.prepare("INSERT INTO truck_agents(truck,agent,party,status,created_at) VALUES(?,?,?,?,?)").run(T2, AG2, P2, 'active', D.now());

t('قبل الإنهاء: الوكيل الأول شايف عربية المالك', () => {
  ok(L.fleetOf(AG1).includes(T1), 'العربية مش في أسطول الوكيل قبل الإنهاء: ' + JSON.stringify(L.fleetOf(AG1)));
});

t('إنهاء العلاقة بيرجع ok', () => {
  const r = L.act({ side: 'owner', code: P1, id: linkId, action: 'end', bad, nf });
  ok(r && r.ok, 'الإنهاء ما رجعش ok');
});

t('العلاقة بقت منتهية', () => {
  const r = D.db.prepare('SELECT status FROM agent_owner_links WHERE id=?').get(linkId);
  ok(r.status === 'ended', 'حالة العلاقة: ' + r.status);
});

t('تعيين العربية على الوكيل اتقفل', () => {
  const r = D.db.prepare('SELECT status FROM truck_agents WHERE truck=? AND agent=?').get(T1, AG1);
  ok(r.status === 'ended', 'حالة التعيين: ' + r.status);
});

t('بعد الإنهاء: العربية خرجت من أسطول الوكيل', () => {
  const f = L.fleetOf(AG1);
  ok(!f.includes(T1), 'العربية لسه في الأسطول بعد الإنهاء: ' + JSON.stringify(f));
});

t('وكيل تاني ما اتأثرش', () => {
  const f = L.fleetOf(AG2);
  ok(f.includes(T2), 'عربية الوكيل التاني اختفت: ' + JSON.stringify(f));
});

t('تعيين من غير علاقة مفعّلة ميظهرش في الأسطول', () => {
  D.db.prepare("INSERT INTO truck_agents(truck,agent,party,status,created_at) VALUES(?,?,?,?,?)").run(T1, AG1, P1, 'active', D.now());
  const f = L.fleetOf(AG1);
  ok(!f.includes(T1), 'تعيين بلا رابط مفعّل ظهر في الأسطول: ' + JSON.stringify(f));
});

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
