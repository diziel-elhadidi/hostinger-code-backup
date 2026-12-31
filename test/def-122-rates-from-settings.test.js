'use strict';
// DEF-122 — النسب من الإعدادات بس، وجدول الفلوس المقرر (محمد ٣١ ديسمبر ٢٠٢٦):
//   المالك = سعر العربية صافي (صفر خصم) · الوكيل ٢٪ من العربية ·
//   ديزل = ٣٪ من سعر العميل + ٧٪ من سعر العربية − نصيب الوكيل · الباقي تأمين ومصاريف.
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
let ok = 0, bad = 0;
const t = (n, c, x) => { if (c) { ok++; console.log('✓ ' + n); } else { bad++; console.log('✗ ' + n + (x ? ' — ' + x : '')); } };

const rd = fs.readFileSync(path.join(root, 'ratedefaults.js'), 'utf8');
const RD = require(path.join(root, 'ratedefaults.js'));
const rm = require(path.join(root, 'ratemodel.js'));
const RATES = { truck: 1, agent: 0.02, diesel_client: 0.03, diesel_truck: 0.07 };

// ١) مفيش أرقام الفلوس مكتوبة في ملفات النسب
for (const f of ['ratedefaults.js', 'ratemodel.js']) {
  const s = fs.readFileSync(path.join(root, f), 'utf8');
  const body = s.split('\n').filter((l) => !/^\s*(\/\/|\*)/.test(l)).join('\n');
  t(f + ': مفيش 0.18 في الكود', !/0\.18\b/.test(body));
  t(f + ': مفيش 0.20 في الكود', !/0\.20\b/.test(body));
  t(f + ': مفيش 0.08 في الكود', !/0\.08\b/.test(body));
  t(f + ': مفيش 0.03/0.07 محسومة في الكود', !/0\.03\b/.test(body) && !/0\.07\b/.test(body));
}
t('٨٠/٢/١٨ اتشال كقاعدة', !/٨٠\/٢\/١٨/.test(rd) || /ملغي/.test(rd));

// ٢) النسب بتتقرا من الإعدادات
t('المفاتيح معرّفة في مكان واحد', ['truck_pct', 'agent_commission_pct', 'diesel_client_pct', 'diesel_truck_pct'].every((k) => rd.includes(k)));
t('إعداد ناقص = خطأ صريح مش رقم صامت', /RATES-NOT-CONFIGURED/.test(rd));
t('readAll بيرجّع الناقص', typeof RD.readAll === 'function' && Array.isArray(RD.readAll().missing));
t('DEFAULT_DIESEL_PCT مجموع الجزئين', /DEFAULT_DIESEL_PCT\(\)\s*\{\s*return num\(KEYS\.diesel_client\) \+ num\(KEYS\.diesel_truck\)/.test(rd));
t('DEFAULT_COMM_PCT معلّم deprecated', /DEFAULT_COMM_PCT\(\)[\s\S]{0,120}@deprecated/.test(rd) || /@deprecated[\s\S]{0,120}DEFAULT_COMM_PCT\(\)/.test(rd));

// ٣) الحالة المرجعية ١: ١٠٠٬٠٠٠ عميل / ٨٠٬٠٠٠ عربية
const A = rm.table({ client: 100000, truck: 80000 }, RATES);
t('A · المالك ٨٠٬٠٠٠ صافي (صفر خصم)', A.owner === 80000, String(A.owner));
t('A · الوكيل ١٬٦٠٠', A.agent === 1600, String(A.agent));
t('A · ديزل ٧٬٠٠٠', A.diesel === 7000, String(A.diesel));
t('A · ديزل = ٣٬٠٠٠ (عميل) + ٥٬٦٠٠ (عربية) − ١٬٦٠٠ (وكيل)', A.diesel_client_part === 3000 && A.diesel_truck_part === 5600);
t('A · الباقي ١١٬٤٠٠', A.rest === 11400, String(A.rest));
t('A · الجدول بيقفل على سعر العميل', A.check === true);

// ٤) الحالة المرجعية ٢: ٦٠٬٠٠٠ عميل / ٤٨٬٠٠٠ عربية
const B = rm.table({ client: 60000, truck: 48000 }, RATES);
t('B · المالك ٤٨٬٠٠٠', B.owner === 48000, String(B.owner));
t('B · الوكيل ٩٦٠', B.agent === 960, String(B.agent));
t('B · ديزل ٤٬٢٠٠', B.diesel === 4200, String(B.diesel));
t('B · الباقي ٦٬٨٤٠', B.rest === 6840, String(B.rest));
t('B · الجدول بيقفل', B.check === true);

// ٥) مدخلات غلط
t('سعر عميل صفر مرفوض', rm.table({ client: 0, truck: 1000 }, RATES).ok === false);
t('عربية أغلى من العميل مرفوضة', rm.table({ client: 1000, truck: 2000 }, RATES).ok === false);

// ٦) السكربت والفحص قبل النشر
const sc = require(path.join(root, 'ops/rates-model-2027.js'));
const pv = sc.preview();
t('السكربت: الحالتين', pv.length === 2);
t('السكربت: ١٠٠٬٠٠٠ ⇒ ديزل ٧٬٠٠٠ · وكيل ١٬٦٠٠ · الباقي ١١٬٤٠٠', pv[0].diesel === 7000 && pv[0].agent === 1600 && pv[0].rest === 11400);
t('السكربت: ٦٠٬٠٠٠ ⇒ ديزل ٤٬٢٠٠ · وكيل ٩٦٠ · الباقي ٦٬٨٤٠', pv[1].diesel === 4200 && pv[1].agent === 960 && pv[1].rest === 6840);
const scSrc = fs.readFileSync(path.join(root, 'ops/rates-model-2027.js'), 'utf8');
t('السكربت: --apply محتاج --i-approve-prod', /--apply محتاج --i-approve-prod/.test(scSrc));
t('السكربت: dry-run افتراضي', /const dry = !arg\('apply', false\)/.test(scSrc));
t('السكربت: بيعمل نسخة قبل الكتابة', /writeFileSync\(String\(backupPath\)/.test(scSrc));

const pf = require(path.join(root, 'ops/rates-preflight.js'));
t('preflight: المفاتيح الأربعة مطلوبة', pf.REQUIRED.join(',') === 'truck_pct,agent_commission_pct,diesel_client_pct,diesel_truck_pct');
t('preflight بيرصد 0.08 القديمة كقيمة مش قديمة صح', Object.keys(pf.STALE).includes('diesel_client_pct'));
const gateSrc = fs.readFileSync(path.join(root, 'scripts/predeploy-gate.sh'), 'utf8');
t('preflight مربوط بالبوابة قبل النشر', /rates-preflight\.js/.test(gateSrc));

// سلوك حقيقي على قاعدة مؤقتة
try {
  const os = require('node:os');
  const { DatabaseSync } = require('node:sqlite');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pf-'));
  const file = path.join(dir, 'app.db');
  const db = new DatabaseSync(file);
  db.exec('CREATE TABLE settings (k TEXT PRIMARY KEY, v TEXT)');
  db.prepare("INSERT INTO settings VALUES('truck_pct','1')").run();
  const r1 = pf.check(file);
  t('قاعدة ناقصة → فحص فاشل ومفاتيح مسمّاة', r1.ok === false && r1.missing.includes('diesel_client_pct'));
  db.prepare("INSERT INTO settings VALUES('diesel_client_pct','0.03')").run();
  db.prepare("INSERT INTO settings VALUES('diesel_truck_pct','0.07')").run();
  db.prepare("INSERT INTO settings VALUES('agent_commission_pct','0.02')").run();
  const r2 = pf.check(file);
  t('المفاتيح كاملة → الفحص ناجح', r2.ok === true);
  db.close();
} catch (e) { t('فحص preflight على قاعدة مؤقتة', false, e.message); }

console.log('النتيجة: ' + ok + ' ✓ / ' + bad + ' ✗');
process.exit(bad ? 1 : 0);
