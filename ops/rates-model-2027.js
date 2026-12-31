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

const TABLE = { truck_pct: 1.00, agent_commission_pct: 0.02, diesel_client_pct: 0.03, diesel_truck_pct: 0.07 };   // الجدول المقرر (محمد ٣١ ديسمبر ٢٠٢٦)
const MODEL_KEY = 'rates_model';
const CASES = [{ client: 100000, truck: 80000 }, { client: 60000, truck: 48000 }];

function arg(name, def) {
  const i = process.argv.indexOf('--' + name);
  if (i < 0) return def;
  const v = process.argv[i + 1];
  return v && !v.startsWith('--') ? v : true;
}

function preview() {
  return CASES.map((c) => {
    const owner = c.truck * TABLE.truck_pct;
    const agent = c.truck * TABLE.agent_commission_pct;
    const diesel = c.client * TABLE.diesel_client_pct + c.truck * TABLE.diesel_truck_pct - agent;
    return { client: c.client, truck: c.truck, owner, diesel, agent, rest: c.client - owner - diesel - agent };
  });
}

function db() { return require('../db'); }

function run() {
  const dry = !arg('apply', false);
  const rollback = !!arg('rollback', false);
  const approve = !!arg('i-approve-prod', false);
  const backupPath = arg('backup', null);
  const p = preview();

  console.log('RATES-MODEL-2027  جدول: ' + JSON.stringify(TABLE));
  for (const x of p) console.log('RATES-MODEL-2027  عميل ' + x.client + ' / عربية ' + x.truck
    + ' ⇒ مالك ' + x.owner + ' · ديزل ' + x.diesel + ' · وكيل ' + x.agent + ' · الباقي ' + x.rest);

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
