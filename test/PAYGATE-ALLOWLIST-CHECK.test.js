'use strict';
// ============================================================================
// PAYGATE-ALLOWLIST-CHECK.test.js — بوابة قايمة المصرّح لهم لبوابات الفلوس (٢٥ ديسمبر ٢٠٢٦)
//   الشك في الجرد: البوابة «مبنية ومش شغالة» — الفحص موجود في ops/ ومحدش بينادي عليه.
//   الفحص ده بيثبت حاجتين: (١) الفحص بيقول BLOCKED صح على ٤ حالات، (٢) بوابة الرفعة بتناديه فعلًا.
//   التشغيل: node test/PAYGATE-ALLOWLIST-CHECK.test.js
// ============================================================================
const fs = require('fs'), path = require('path'), os = require('os'), { spawnSync } = require('node:child_process');
const { DatabaseSync } = require('node:sqlite');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const t = (n, ok, x) => { ok ? (pass++, console.log('✓ ' + n)) : (fail++, console.log('✗ ' + n + (x !== undefined ? ' — ' + String(x).slice(0, 240) : ''))); };
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'paygate-'));

function mkDb(name, rows) {
  const f = path.join(TMP, name);
  const db = new DatabaseSync(f);
  db.exec('CREATE TABLE users(id INTEGER PRIMARY KEY, username TEXT, active INTEGER)');
  for (const r of rows) db.prepare('INSERT INTO users(id,username,active) VALUES(?,?,?)').run(r[0], r[1], r[2]);
  db.close();
  return f;
}
function run(dbFile) {
  const env = Object.assign({}, process.env, { DATA_DIR: path.join(TMP, 'data-' + Math.random().toString(36).slice(2)), DZ_PROD_DB: dbFile || path.join(TMP, 'missing.db') });
  const r = spawnSync(process.execPath, [path.join(ROOT, 'ops', 'paygate-allowlist-check.js')], { env, encoding: 'utf8' });
  return { code: r.status, out: (r.stdout || '') + (r.stderr || '') };
}

// ١) قايمة الـseed سليمة في برود
{
  const f = mkDb('good.db', [[3, 'elhadidi', 1], [159, 'melhadidi', 1], [4, 'melhadidi93', 0]]);
  const r = run(f);
  t('١) حسابات القايمة موجودة ونشطة في برود ⇒ OK', r.code === 0 && /PAYGATE_ALLOWLIST OK/.test(r.out), r.out.slice(-200));
}
// ٢) حساب من القايمة مش موجود
{
  const f = mkDb('missing159.db', [[3, 'elhadidi', 1]]);
  const r = run(f);
  t('٢) حساب 159 مش موجود ⇒ BLOCKED وخروج ١', r.code === 1 && /PAYGATE_ALLOWLIST BLOCKED/.test(r.out) && /الحساب 159/.test(r.out) && /مش موجود/.test(r.out), r.out.slice(-200));
}
// ٣) حساب موجود بس متعطّل
{
  const f = mkDb('inactive.db', [[3, 'elhadidi', 1], [159, 'melhadidi', 0]]);
  const r = run(f);
  t('٣) حساب 159 متعطّل ⇒ BLOCKED', r.code === 1 && /159 نشط/.test(r.out) && /BLOCKED/.test(r.out), r.out.slice(-200));
}
// ٤) قاعدة برود نفسها مش موجودة ⇒ BLOCKED (مش «نعدّي بالشك»)
{
  const r = run(null);
  t('٤) تعذّر قراءة قاعدة برود ⇒ BLOCKED (fail closed)', r.code === 1 && /تعذر قراءة قاعدة برود/.test(r.out), r.out.slice(-200));
}
// ٥) البوابة بتنادي الفحص فعلًا
{
  const g = fs.readFileSync(path.join(ROOT, 'scripts', 'predeploy-gate.sh'), 'utf8');
  t('٥) scripts/predeploy-gate.sh فيه خطوة paygate-allowlist', /step\s+"paygate-allowlist"\s+\d+\s+node ops\/paygate-allowlist-check\.js/.test(g));
}
// ٦) مفيش اعتماد على أداة sqlite3 الخارجية (كانت بتفشل لو مش مركّبة على الاستضافة)
{
  const src = fs.readFileSync(path.join(ROOT, 'ops', 'paygate-allowlist-check.js'), 'utf8');
  t('٦) بيقرا القاعدة بـnode:sqlite في وضع قراءة فقط', /require\('node:sqlite'\)/.test(src) && /readOnly:\s*true/.test(src) && !/execFileSync\('sqlite3'/.test(src));
}

fs.rmSync(TMP, { recursive: true, force: true });
console.log('\nPAYGATE-ALLOWLIST-CHECK: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
