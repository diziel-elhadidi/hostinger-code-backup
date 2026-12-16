// فحص قبل النشر (2026-12-17، نصيحة محمد): كل require('./m').name في ملفات الجذر — هل m بيصدّر name فعلًا؟
// اتعمل بعد ما 97cce41 وقع عند التشغيل: docsgate.checkColumns متعرّفة ومش متصدّرة.
// التشغيل (على نسخة قاعدة في مجلد drill، مش القاعدة الحية):
//   node tools/preflight/exports.js <مجلد الكود> <DATA_DIR نسخة>
// الخروج 1 لو فيه أي اسم ناقص. الدوال جوه try/catch بتفشل في الصمت، فدي بتتعد هنا كمان.
const [codeDir, dataDir] = process.argv.slice(2); process.env.DATA_DIR = dataDir; process.env.DZ_STAGING_NO_JOBS = '1';
const fs = require('fs'), path = require('path'); const oe = console.error; console.error = () => {}; console.log = () => {};
const uses = new Map();
for (const f of fs.readdirSync(codeDir).filter(f => f.endsWith('.js'))) {
  const src = fs.readFileSync(path.join(codeDir, f), 'utf8'); const lines = src.split('\n');
  lines.forEach((ln, i) => { for (const m of ln.matchAll(/require\(\s*['"]\.\/([\w.-]+?)(?:\.js)?['"]\s*\)\s*\.\s*([A-Za-z_$][\w$]*)/g)) { const k = m[1] + '.' + m[2]; if (!uses.has(k)) uses.set(k, []); uses.get(k).push(f + ':' + (i + 1)); } });
}
const bad = []; const loadErr = {};
for (const [k, at] of uses) { const [mod, name] = [k.slice(0, k.lastIndexOf('.')), k.slice(k.lastIndexOf('.') + 1)];
  let m; try { m = require(path.join(codeDir, mod + '.js')); } catch (e) { loadErr[mod] = String(e.message).slice(0, 120); continue; }
  if (m == null || !(name in Object(m))) bad.push({ use: k, at: at.slice(0, 5), n: at.length }); }
oe('RESULT ' + JSON.stringify({ distinct_uses: uses.size, missing: bad, load_errors: loadErr }, null, 1)); oe(bad.length ? 'MISSING EXPORTS: ' + bad.length : 'EXPORTS OK'); process.exit(bad.length ? 1 : 0);
