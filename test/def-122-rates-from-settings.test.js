'use strict';
// DEF-122 — النسب من الإعدادات بس، وجدول الفلوس الجديد.
// ٨٠/٢/١٨ ملغي: المالك ١٠٠٪ · ديزل ٨٪ فوق سعر العميل · الوكيل ٢٪ من سعر العربية بتخرج من الـ٨٪.
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
let ok = 0, bad = 0;
const t = (n, c, x) => { if (c) { ok++; console.log('✓ ' + n); } else { bad++; console.log('✗ ' + n + (x ? ' — ' + x : '')); } };

const rd = fs.readFileSync(path.join(root, 'ratedefaults.js'), 'utf8');
const rm = require(path.join(root, 'ratemodel.js'));

// ١) مفيش أرقام الفلوس مكتوبة في ملفات النسب
const files = ['ratedefaults.js', 'ratemodel.js'];
for (const f of files) {
  const s = fs.readFileSync(path.join(root, f), 'utf8');
  const body = s.split('\n').filter((l) => !/^\s*(\/\/|\*)/.test(l)).join('\n');   // الكومنتات مش كود
  t(f + ': مفيش 0.18 في الكود', !/0\.18\b/.test(body));
  t(f + ': مفيش 0.20 في الكود', !/0\.20\b/.test(body));
  t(f + ': مفيش 0.08 في الكود', !/0\.08\b/.test(body));
}
t('مفيش ٨٠/٢/١٨ كقاعدة سارية', !/٨٠\/٢\/١٨/.test(rd) || /ملغي/.test(rd));

// ٢) النسب بتتقرا من الإعدادات
t('المفاتيح معرّفة في مكان واحد', /diesel_pct/.test(rd) && /agent_commission_pct/.test(rd) && /truck_pct/.test(rd));
t('إعداد ناقص = خطأ صريح مش رقم صامت', /RATES-NOT-CONFIGURED/.test(rd));
const RD = require(path.join(root, 'ratedefaults.js'));
t('readAll بيرجّع الناقص', typeof RD.readAll === 'function' && Array.isArray(RD.readAll().missing));

// ٣) جدول الفلوس: ٤٨٬٠٠٠ عربية
const T = rm.table(48000, { truck: 1, diesel: 0.08, agent: 0.02 });
t('المالك ٤٨٬٠٠٠ (صفر خصم)', T.owner === 48000, String(T.owner));
t('ديزل ٣٬٨٤٠', T.diesel === 3840, String(T.diesel));
t('الوكيل ٩٦٠', T.agent === 960, String(T.agent));
t('صافي ديزل ٢٬٨٨٠', T.diesel_net === 2880, String(T.diesel_net));
t('العميل ٥١٬٨٤٠', T.client === 51840, String(T.client));
t('الجدول بيقفل (مالك + صافي ديزل + وكيل = العميل)', T.check === true);
t('سعر صفر مرفوض', rm.table(0, { truck: 1, diesel: 0.08, agent: 0.02 }).ok === false);

// ٤) سكربت التطبيق: dry-run افتراضي، و--apply محتاج موافقة صريحة
const sc = require(path.join(root, 'ops/rates-model-2027.js'));
const pv = sc.preview();
t('السكربت: عميل ٥١٬٨٤٠', pv.client === 51840, String(pv.client));
t('السكربت: مالك ٤٨٬٠٠٠', pv.owner === 48000, String(pv.owner));
t('السكربت: ديزل ٣٬٨٤٠', pv.diesel === 3840, String(pv.diesel));
t('السكربت: وكيل ٩٦٠', pv.agent === 960, String(pv.agent));
const scSrc = fs.readFileSync(path.join(root, 'ops/rates-model-2027.js'), 'utf8');
t('السكربت: --apply محتاج --i-approve-prod', /--apply محتاج --i-approve-prod/.test(scSrc));
t('السكربت: dry-run افتراضي', /const dry = !arg\('apply', false\)/.test(scSrc));
t('السكربت: بيعمل نسخة قبل الكتابة', /writeFileSync\(String\(backupPath\)/.test(scSrc));

// ٥) الاسم الجديد لنسبة ديزل + alias قديم معلّم
const rdSrc = fs.readFileSync(path.join(root, 'ratedefaults.js'), 'utf8');
t('DEFAULT_DIESEL_PCT موجود بالاسم الصح', /get DEFAULT_DIESEL_PCT\(\)/.test(rdSrc));
t('DEFAULT_COMM_PCT معلّم deprecated', /DEFAULT_COMM_PCT\(\)[\s\S]{0,80}@deprecated/.test(rdSrc));
const plSrc = fs.readFileSync(path.join(root, 'pricelayer.js'), 'utf8');
t('pricelayer بيستخدم الاسم الجديد', plSrc.indexOf('DEFAULT_DIESEL_PCT') > 0 && plSrc.indexOf('DEFAULT_COMM_PCT') < 0);

// ٦) الفحص قبل النشر
const pf = require(path.join(root, 'ops/rates-preflight.js'));
t('preflight: المفاتيح التلاتة مطلوبة', pf.REQUIRED.join(',') === 'truck_pct,diesel_pct,agent_commission_pct');
const gateSrc = fs.readFileSync(path.join(root, 'scripts/predeploy-gate.sh'), 'utf8');
t('preflight مربوط بالبوابة قبل النشر', /rates-preflight\.js/.test(gateSrc) && /ممنوع النشر — مفاتيح النسب ناقصة/.test(gateSrc));
t('preflight بيرصد القيمة القديمة 0.18/0.20', Object.keys(pf.STALE).includes('diesel_pct'));
// سلوك حقيقي على قاعدة مؤقتة
try {
  const os = require('node:os'); const fsx = require('node:fs');
  const { DatabaseSync } = require('node:sqlite');
  const dir = fsx.mkdtempSync(path.join(os.tmpdir(), 'pf-'));
  const file = path.join(dir, 'app.db');
  const db = new DatabaseSync(file);
  db.exec('CREATE TABLE settings (k TEXT PRIMARY KEY, v TEXT)');
  db.prepare("INSERT INTO settings VALUES('truck_pct','1')").run();
  let r1 = pf.check(file);
  t('قاعدة ناقصة → فحص فاشل ومفاتيح مسمّاة', r1.ok === false && r1.missing.includes('diesel_pct'));
  db.prepare("INSERT INTO settings VALUES('diesel_pct','0.18')").run();
  db.prepare("INSERT INTO settings VALUES('agent_commission_pct','0.02')").run();
  const r2 = pf.check(file);
  t('المفاتيح كاملة → الفحص ناجح', r2.ok === true);
  t('القيمة القديمة 0.18 → تحذير', r2.stale.length === 1 && r2.stale[0].value === 0.18);
  db.close();
} catch (e) { t('فحص preflight على قاعدة مؤقتة', false, e.message); }

console.log('النتيجة: ' + ok + ' ✓ / ' + bad + ' ✗');
process.exit(bad ? 1 : 0);
