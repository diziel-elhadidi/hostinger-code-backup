'use strict';
// tools/tenant-init.js — أول تشغيل لشركة مستأجرة: مجلد بيانات + قاعدة مختومة ببيئتها.
//
//   node tools/tenant-init.js --id nova --env test              # معاينة (مابيكتبش)
//   node tools/tenant-init.js --id nova --env test --apply      # ينشئ المجلد والختم
//
// ليه الأداة دي موجودة: الحارس (envguard) بيرفض أي مجلد بيانات من غير قاعدة مختومة
// بـsettings.env_name، وده مقصود — عشان مايتشغلش كود على قاعدة مش بتاعته. يعني أول تشغيل
// لشركة جديدة مستحيل يعدي من غير خطوة إنشاء الختم. الخطوة دي هي الأداة.
//
// الحرّاس:
//   • الشركة لازم تكون موجودة في ملفات الشركات (tenants/<id>.json).
//   • المسار لازم يكون **المسار المعلن في ملف الشركة** لنفس البيئة (env_roots[env]) — مفيش مسارات من الإدخال الحر.
//   • مابيلمسش قاعدة موجودة (لو فيه app.db: يرفض ويقول).
//   • مابيلمسش ديزل ولا برود: --env prod مرفوض من الأداة (برود بتتعمل بإيد، مش بأداة).
const fs = require('node:fs');
const path = require('node:path');

const args = process.argv.slice(2);
const val = (k) => { const i = args.indexOf('--' + k); return i > -1 ? args[i + 1] : ''; };
const apply = args.includes('--apply');
const id = String(val('id')).trim().toLowerCase();
const env = String(val('env') || 'test').trim().toLowerCase();

let fails = 0;
const die = (m) => { fails++; console.log('✗ ' + m); process.exit(1); };

if (!id) die('لازم --id');
if (env === 'prod') die('برود مش بأداة. الأداة دي للتيست بس — برود بتتعمل بقرار محمد وبإيد.');
if (!['test', 'dashboard'].includes(env)) die('--env لازم test أو dashboard');

const T = require('../tenant');
const t = T.load(id);
if (!t) die('مفيش شركة اسمها ' + id + ' في ملفات الشركات');
if (id === T.DEFAULT_ID) die('ديزل مش شركة مستأجرة — ممنوع');

const roots = (t.paths && t.paths.env_roots) || {};
const target = String(roots[env] || '').trim();
if (!target) die('ملف الشركة مش معلن فيه paths.env_roots.' + env + ' — الأداة مش بتخترع مسار');
if (!target.startsWith('/')) die('المسار لازم يكون مطلق: ' + target);

const dbFile = path.join(target, 'app.db');
console.log('الشركة: ' + id + ' · البيئة: ' + env + ' · المجلد: ' + target);
// قاعدة موجودة؟ مسموح بس لو فاضية/مش مختومة (بقايا تشغيل فاشل قبل الختم). قاعدة فيها ختم = ممنوع.
if (fs.existsSync(dbFile)) {
  let sealed = '';
  try {
    const { DatabaseSync } = require('node:sqlite');
    const ro = new DatabaseSync(dbFile, { readOnly: true });
    try { const r = ro.prepare("SELECT v FROM settings WHERE k='env_name'").get(); sealed = r ? String(r.v || '') : ''; } catch (e) { sealed = ''; }
    try { ro.close(); } catch (e) {}
  } catch (e) { sealed = ''; }
  if (sealed) die('فيه قاعدة مختومة بالفعل: ' + dbFile + ' (' + sealed + ') — الأداة مابتلمسش قاعدة قائمة');
  console.log('(فيه قاعدة من غير ختم من محاولة سابقة — هتتختم، مفيش أي بيانات فيها)');
}

if (!apply) { console.log('(معاينة) هيتعمل: المجلد + app.db بختم settings.env_name=' + env + '\nشغّل تاني بـ--apply'); process.exit(0); }

fs.mkdirSync(target, { recursive: true });
const { DatabaseSync } = require('node:sqlite');
const db = new DatabaseSync(dbFile);
db.exec('CREATE TABLE IF NOT EXISTS settings (k TEXT PRIMARY KEY, v TEXT)');
db.prepare('INSERT INTO settings (k,v) VALUES (?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').run('env_name', JSON.stringify(env));
db.close();

const G = require('../envguard');
const chk = G.check({ dataDir: target });
if (!chk.ok) { fails++; console.log('✗ الختم اتعمل بس الحارس لسه رافض: ' + JSON.stringify(chk.problems)); process.exit(1); }
console.log('✓ اتجهز: ' + target + ' · ختم ' + env + ' · الحارس قبل: ok=' + chk.ok);
console.log('اللي بعده: شغّل التطبيق بـDATA_DIR=' + target + ' — أول تشغيل بيعمل حساب admin (كلمة السر من ADMIN_PASSWORD).');
process.exit(fails ? 1 : 0);
