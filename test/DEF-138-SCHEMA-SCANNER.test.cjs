// DEF-138 — «جداول ناقصة في القاعدة». الماسح `ops/sql-cols-scan.js` طلّع ٢٢ فرق بين الكود والمخطط
//   (جدولان: pods · client_wallet، و٢٠ عمود). السبب الجذري: `schemafix.ensure` (إصلاح P9) كان **جوه**
//   `require.main === module`، وعلى برود المدخل `hostinger-test.js` فالبلوك ده عمره ما اشتغل.
// الفحص ده بيسقط لو أي فرق رجع: بيبني قاعدة من الكود ويشغّل الماسح عليها.
const path = require('node:path'), fs = require('node:fs'), assert = require('assert');
const { execFileSync } = require('node:child_process');
const DIR = '/tmp/dz-def138-scan';
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR;
const H = require('./_evharness').boot('def138');

(async () => {
  const dbFile = path.join(DIR, 'app.db');
  assert.ok(fs.existsSync(dbFile), 'قاعدة البيانات اتبنت — ' + dbFile);

  const out = execFileSync(process.execPath, [path.join(__dirname, '..', 'ops', 'sql-cols-scan.js'), path.join(__dirname, '..'), dbFile], { encoding: 'utf8', timeout: 180000 });
  const m = /PROBLEMS=(\d+)/.exec(out);
  assert.ok(m, 'الماسح طبع PROBLEMS — آخر سطور: ' + out.slice(-200));
  const probs = Number(m[1]);
  const lines = out.split('\n').filter((l) => /^- /.test(l));
  assert.strictEqual(probs, 0, 'صفر فرق بين الكود والمخطط — الفعلي ' + probs + ': ' + lines.slice(0, 6).join(' | '));

  // عيّنة من اللي كان ناقص — لازم تكون موجودة بالاسم
  const cols = (t) => new Set(H.db.prepare('PRAGMA table_info("' + t + '")').all().map((r) => r.name));
  assert.ok(cols('bol_payments').has('method') && cols('bol_payments').has('bol_no'), 'bol_payments.method/bol_no اتعملوا');
  assert.ok(cols('payment_receipts').has('cheque_no') && cols('payment_receipts').has('bank'), 'payment_receipts.cheque_no/bank اتعملوا');
  assert.ok(cols('weigh_tickets').has('drv_weight'), 'weigh_tickets.drv_weight اتعمل');
  assert.ok(cols('operations').has('custody_driver_ack'), 'operations.custody_driver_ack اتعمل');

  console.log('DEF-138-SCHEMA-SCANNER PASS ' + JSON.stringify({ problems: probs, tried: (/TRIED=(\d+)/.exec(out) || [])[1], ok: (/OK=(\d+)/.exec(out) || [])[1] }));
  H.done();
})().catch((e) => { console.error('FAILED: ' + (e && e.stack || e)); process.exit(1); });
