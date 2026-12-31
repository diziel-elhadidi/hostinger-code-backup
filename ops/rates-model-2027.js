'use strict';
// ============================================================================
// ops/rates-model-2027.js — سكربت تطبيق جدول الفلوس الجديد على الإعدادات.
//
// قرار main ٣١ ديسمبر ٢٠٢٦ (بانتظار تأكيد محمد على الجدول):
//   المالك = سعر العربية ١٠٠٪ (صفر خصم) · ديزل ٨٪ من سعر العربية فوق سعر العميل ·
//   الوكيل ٢٪ من سعر العربية بتخرج من نصيب ديزل.
//   مثال مرجعي: ٤٨٬٠٠٠ ⇒ عميل ٥١٬٨٤٠ · ديزل ٣٬٨٤٠ · وكيل ٩٦٠ · مالك ٤٨٬٠٠٠.
//
// الأمان (قاعدة محمد: تغيير أرقام فلوس = أمر + موافق):
//   • الافتراضي dry-run — مفيش كتابة.
//   • --apply بيرفض إلا مع --i-approve-prod.
//   • --rollback بيرجّع القيم اللي اتسجلت في --backup.
//   • السكربت مايمسحش أي نسبة اتحطت بإيد حد غير إنه بيستبدلها بالقيمة الجديدة المسجلة في النسخة.
//
// الاستخدام:
//   node ops/rates-model-2027.js                     # عرض الجدول بس (dry-run)
//   node ops/rates-model-2027.js --apply --i-approve-prod --backup backup.json
//   node ops/rates-model-2027.js --rollback --backup backup.json
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');

const TABLE = { truck_pct: 1.00, diesel_pct: 0.08, agent_commission_pct: 0.02 };   // الجدول المقترح
const MODEL_KEY = 'rates_model';
const SAMPLE = 48000;

function arg(name, def) {
  const i = process.argv.indexOf('--' + name);
  if (i < 0) return def;
  const v = process.argv[i + 1];
  return v && !v.startsWith('--') ? v : true;
}

function preview() {
  const owner = SAMPLE * TABLE.truck_pct;
  const diesel = SAMPLE * TABLE.diesel_pct;
  const agent = SAMPLE * TABLE.agent_commission_pct;
  return { truck_price: SAMPLE, owner, diesel, agent, diesel_net: diesel - agent, client: SAMPLE + diesel };
}

function db() { return require('../db'); }

function run() {
  const dry = !arg('apply', false);
  const rollback = !!arg('rollback', false);
  const approve = !!arg('i-approve-prod', false);
  const backupPath = arg('backup', null);
  const p = preview();

  console.log('RATES-MODEL-2027  جدول: ' + JSON.stringify(TABLE));
  console.log('RATES-MODEL-2027  مثال ' + SAMPLE + ': عميل ' + p.client + ' · ديزل ' + p.diesel
    + ' · وكيل ' + p.agent + ' · صافي ديزل ' + p.diesel_net + ' · مالك ' + p.owner);

  if (dry && !rollback) { console.log('RATES-MODEL-2027  dry-run — مفيش كتابة. للتطبيق: --apply --i-approve-prod --backup <file>'); return 0; }
  if (!backupPath || backupPath === true) { console.error('RATES-MODEL-2027  لازم --backup <file>'); return 2; }

  if (rollback) {
    const b = JSON.parse(fs.readFileSync(String(backupPath), 'utf8'));
    const D = db(); D.setSettings(Object.assign({}, D.getSettings(), b.before || {}));
    console.log('RATES-MODEL-2027  رجعنا القيم القديمة من ' + backupPath); return 0;
  }
  if (!approve) { console.error('RATES-MODEL-2027  --apply محتاج --i-approve-prod (تغيير أرقام فلوس على برود)'); return 2; }

  const D = db(); const s = D.getSettings() || {};
  const before = { truck_pct: s.truck_pct, diesel_pct: s.diesel_pct, agent_commission_pct: s.agent_commission_pct, [MODEL_KEY]: s[MODEL_KEY] };
  fs.writeFileSync(String(backupPath), JSON.stringify({ at: new Date().toISOString(), before }, null, 2));
  D.setSettings(Object.assign({}, s, TABLE, { [MODEL_KEY]: { table: TABLE, applied_at: new Date().toISOString(), sample: p } }));
  console.log('RATES-MODEL-2027  اتطبق. النسخة القديمة في ' + backupPath);
  return 0;
}

if (require.main === module) process.exit(run());
module.exports = { TABLE, preview, run, MODEL_KEY };
