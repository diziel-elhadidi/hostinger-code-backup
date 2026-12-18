'use strict';
// test/530-owner-agent-depts.test.cjs — بند 530: أقسام المالك والوكيل الأربعة على نفس العربية
//   اللي بيتأكد: الأسطول (العربية ظاهرة للطرفين) · الصيانة (بند مصروف + سجل) · المالية (إيراد/مصروف/صافي)
//   · الطلبات (نقلات خارجية متسجلة) — عند المالك وعند الوكيل. على قاعدة حقيقية، مش محاكاة.
const path = require('node:path');
const fs = require('node:fs');

const DIR = path.join(__dirname, '..', '.testdata530');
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
D.db.exec('CREATE TABLE IF NOT EXISTS car_entries (id INTEGER PRIMARY KEY AUTOINCREMENT, truck TEXT, kind TEXT, category TEXT, amount REAL, date TEXT, note TEXT, by_kind TEXT, by_code TEXT, created_at TEXT, void INTEGER DEFAULT 0, void_reason TEXT, void_by TEXT, void_at TEXT)');
D.db.exec('CREATE TABLE IF NOT EXISTS external_trips (id INTEGER PRIMARY KEY AUTOINCREMENT, truck TEXT, kind TEXT, by_party TEXT, start_date TEXT, price REAL, status TEXT, created_at TEXT)');
D.db.exec('CREATE TABLE IF NOT EXISTS agent_owner_links (id INTEGER PRIMARY KEY AUTOINCREMENT, agent TEXT, party TEXT, initiated_by TEXT, status TEXT, note TEXT, created_at TEXT, decided_at TEXT, decided_by TEXT)');
D.db.exec('CREATE TABLE IF NOT EXISTS truck_agents (id INTEGER PRIMARY KEY AUTOINCREMENT, truck TEXT, agent TEXT, party TEXT, status TEXT, created_at TEXT, decided_at TEXT)');
D.db.exec(`CREATE TABLE IF NOT EXISTS truck_agent_links (id INTEGER PRIMARY KEY AUTOINCREMENT, truck TEXT NOT NULL, agent_party TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'ملك غيره', status TEXT NOT NULL DEFAULT 'مطلوب', requested_by_side TEXT, requested_by_user TEXT, requested_at TEXT, decided_by_user TEXT, decided_at TEXT, ended_by TEXT, ended_at TEXT, end_reason TEXT, note TEXT, created_at TEXT, created_by TEXT, is_test INTEGER NOT NULL DEFAULT 0)`);
try { D.db.exec('ALTER TABLE agents ADD COLUMN own_party TEXT'); } catch (e) {}
const CA = require('../caracct');

let pass = 0, fail = 0;
const t = (label, fn) => { try { fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const today = new Date().toISOString().slice(0, 10);
const bad = (m) => Object.assign(new Error(m), { status: 400 });
const nf = (m) => Object.assign(new Error(m), { status: 404 });
const ok = (c, m) => { if (!c) throw new Error(m); };

// مالك + وكيل مربوط بيه + عربية على المالك ومعيّنة للوكيل
const SP = D.insert('parties', { name: 'مالك 530', type: 'مورد', supplier_class: 'فرد', status: 'نشط', approval: 'معتمد', phone: '01000000530', is_test: 0 }, 'test');
D.db.prepare("INSERT INTO agents(code,name,phone,status,track) VALUES(?,?,?,?,?)").run('AG-530', 'وكيل 530', '01000000531', 'نشط', 'عام');
const AG = 'AG-530';
const TR = D.insert('trucks', { head_plate: 'ن ق ل 5301', type: 'تريلا ستارة', body_type: 'ستائر', tons: 30, supplier: SP, owner1: SP, status: 'متاحة', approval: 'معتمد', is_test: 0 }, 'test');
D.db.prepare("INSERT INTO agent_owner_links(agent,party,initiated_by,status,created_at) VALUES(?,?,?,?,?)").run(AG, SP, 'owner', 'active', D.now());
D.db.prepare("INSERT INTO truck_agents(truck,agent,party,status,created_at) VALUES(?,?,?,?,?)").run(TR, AG, SP, 'active', D.now());
D.bump();

t('530/الأسطول: العربية ظاهرة عند المالك', () => {
  const l = CA.trucksOf('owner', SP) || [];
  ok(l.some(x => x.code === TR), 'العربية مش في أسطول المالك: ' + JSON.stringify((l || []).map(x => x.code)));
});

t('530/الأسطول: العربية ظاهرة عند الوكيل', () => {
  const l = CA.trucksOf('agent', AG) || [];
  ok(l.some(x => x.code === TR), 'العربية مش في أسطول الوكيل: ' + JSON.stringify((l || []).map(x => x.code)));
});

t('530/الصيانة: بند «صيانة» موجود في بنود المصروف', () => {
  ok((CA.cats('expense') || []).includes('صيانة'), 'صيانة مش في البنود');
});

t('530/الصيانة: قيد صيانة بيتسجل على العربية', () => {
  CA.add({ side: 'owner', code: SP, body: { truck: TR, kind: 'expense', category: 'صيانة', amount: 1200, date: today }, bad, nf });
  const l = CA.list({ side: 'owner', code: SP, truck: TR, from: '2000-01-01', to: '2099-12-31' }) || [];
  ok(l.length === 1 && +l[0].amount === 1200, 'سجل الصيانة: ' + JSON.stringify(l.map(x => x.amount)));
});

t('530/الطلبات: نقلة خارجية متسجلة على العربية', () => {
  D.db.prepare("INSERT INTO external_trips(truck,kind,by_party,start_date,price,status,created_at) VALUES(?,?,?,?,?,?,?)").run(TR, 'owner', SP, today, 3000, 'approved', D.now());
  const s = CA.summary({ side: 'owner', code: SP, truck: TR, from: '2000-01-01', to: '2099-12-31' });
  const row = (s.trucks || []).find(x => x.truck === TR);
  ok(row && +row.income.external === 3000, 'الإيراد الخارجي: ' + (row ? row.income.external : 'مفيش صف'));
});

t('530/المالية: الملخص بيرجع إيراد ومصروف وصافي للمالك', () => {
  const s = CA.summary({ side: 'owner', code: SP, truck: TR, from: '2000-01-01', to: '2099-12-31' });
  const row = (s.trucks || []).find(x => x.truck === TR);
  ok(row && row.income && row.expenses && typeof row.profit !== 'undefined', 'شكل الملخص ناقص');
  ok(+row.expenses.total === 1200, 'المصروف = ' + row.expenses.total);
  ok(+row.profit === 1800, 'الصافي = ' + row.profit + ' بدل 1800');
});

t('530/المالية: الوكيل بيشوف نفس أرقام عربيته', () => {
  const s = CA.summary({ side: 'agent', code: AG, truck: TR, from: '2000-01-01', to: '2099-12-31' });
  const row = (s.trucks || []).find(x => x.truck === TR);
  ok(row, 'العربية مش في ملخص الوكيل');
  ok(+row.expenses.total === 1200, 'مصروف الوكيل = ' + row.expenses.total);
});

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) {}
process.exit(fail ? 1 : 0);
