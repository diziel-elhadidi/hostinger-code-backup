'use strict';
// p12-drill-sweep-stale.test.js — بند الشيت RUN-ALL-STALE-DRILL-CLEANUP (P12)
// البند: الرن المقتول بيسيب القالب ومجلد التيست — ١٧٩ مجلد restore-drill بـ٣٫٢ جيجا.
// run-all بينادي _drill.sweep({minAgeMinutes:10}) في الأول والآخر (run-all.js:99 و204)،
// فالقياس: بعد كل ده، فيه مجلدات دريل أقدم من ١٠ دقايق لسه على القرص؟ لو فيه، السحب مش شغال.
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 220) : '')); } };

const HOME = os.homedir();
const now = Date.now();
let total = 0, stale = 0, bytes = 0;
const sizeOf = (p) => { let s = 0; try { for (const e of fs.readdirSync(p, { withFileTypes: true })) { const q = path.join(p, e.name); if (e.isDirectory()) s += sizeOf(q); else { try { s += fs.statSync(q).size; } catch (x) { } } } } catch (x) { } return s; };
for (const n of fs.readdirSync(HOME)) {
  if (!/^\.dz-/.test(n)) continue;
  if (n === '.dz-security') continue;   // إعداد حقيقي مش سكراتش — مستثنى من المسح بالقصد
  const p = path.join(HOME, n);
  let st; try { st = fs.statSync(p); } catch (e) { continue; }
  if (!st.isDirectory()) continue;
  total++;
  const ageMin = (now - st.mtimeMs) / 60000;
  if (ageMin > 10) { stale++; bytes += sizeOf(p); }
}

console.log('   مجلدات الدريل على القرص: ' + total + ' — أقدم من ١٠ دقايق: ' + stale + ' — الحجم: ' + Math.round(bytes / 1048576) + ' ميجا');
ok(stale === 0, '١) مفيش مجلد دريل أقدم من ١٠ دقايق (قاعدة sweep نفسها) — العدد الحقيقي ' + stale + ' بـ' + Math.round(bytes / 1048576) + ' ميجا', { stale: stale, mb: Math.round(bytes / 1048576) });
ok(/sweepDrills\('start'\)/.test(fs.readFileSync(path.join(__dirname, 'run-all.js'), 'utf8')), '٢) run-all بينضف في بداية الران (سطر sweepDrills(start))');
ok(/sweepDrills\('end'\)/.test(fs.readFileSync(path.join(__dirname, 'run-all.js'), 'utf8')), '٣) وبينضف في الآخر كمان');

console.log('\np12-drill-sweep-stale: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
