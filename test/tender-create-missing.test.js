"use strict";
// TENDER-CREATE-MISSING — العميل ينشئ مناقصة من بوابته
//   بلا خط سير ٤٠٠ · خط ناقص ٤٠٠ · إنشاء سليم ٢٠٠ · بتظهر في تاب مناقصاته · مش عند عميل تاني ·
//   بنودها محفوظة · حالة «جديدة» · مش من حساب مورد ٤٠٣ · حدث الإنشاء متسجل.
const H = require('./_wallet');
H.setup('tender-create');
const D = require('../db');
const PO = require('../portal');
const CT = require('../clienttenders');
const { ok, done, caller, people } = H;

(async () => {
  const U = people(D, [['a', 'PT-TC-A', 'portal', 'tc-a'], ['b', 'PT-TC-B', 'portal', 'tc-b']]);
  D.db.prepare("INSERT INTO parties(code,name,type,status,created_at) VALUES(?,?,?,?,?)").run('PT-TC-S', 'مورد', 'مورد', 'نشط', D.now());
  D.db.prepare('INSERT INTO users(id,username,role,party,active,created_at) VALUES(?,?,?,?,?,?)').run(9991, 'tc-sup', 'portal', 'PT-TC-S', 1, D.now());
  const U_S = { id: 9991, username: 'tc-sup', role: 'portal', party: 'PT-TC-S' };
  const call = caller(PO);

  ok('بلا خط سير ⇒ ٤٠٠', (await call(['portal', 'tenders'], 'POST', U.a, { title: 'مناقصة' })).status === 400);
  ok('خط ناقص (بلا «إلى») ⇒ ٤٠٠', (await call(['portal', 'tenders'], 'POST', U.a, { lanes: [{ from: 'القاهرة' }] })).status === 400);
  const made = await call(['portal', 'tenders'], 'POST', U.a, { title: 'حديد أسوان', deadline: '2027-01-15', lanes: [{ from: 'القاهرة', to: 'أسوان', truck_type: 'تريلا', tons: 30, trips: 5 }, { from: 'الجيزة', to: 'أسيوط' }] });
  ok('الإنشاء رد ٢٠٠ بكود', made.status === 200 && /^TN-C-/.test(String(made.payload.code || '')), JSON.stringify(made.payload || made.error));
  const code = made.payload.code;
  ok('الحالة «جديدة»', made.payload.status === 'جديدة', JSON.stringify(made.payload.status));
  ok('البنود محفوظة (٢)', D.db.prepare('SELECT COUNT(*) c FROM tender_items WHERE tender=?').get(code).c === 2);
  const list = await call(['portal', 'tenders'], 'GET', U.a);
  ok('بتظهر في تاب مناقصاته', (list.payload.items || []).some((x) => x.code === code), JSON.stringify((list.payload.items || []).map((x) => x.code)));
  const other = await call(['portal', 'tenders'], 'GET', U.b);
  ok('مش عند عميل تاني', !(other.payload.items || []).some((x) => x.code === code));
  ok('مش من حساب مورد ⇒ ٤٠٣', (await call(['portal', 'tenders'], 'POST', U_S, { lanes: [{ from: 'أ', to: 'ب' }] })).status === 403);
  ok('حدث الإنشاء متسجل', D.db.prepare("SELECT COUNT(*) c FROM tender_events WHERE tender=?").get(code).c >= 1);
  done('TENDER-CREATE-MISSING');
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
