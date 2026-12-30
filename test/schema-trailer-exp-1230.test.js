'use strict';
// ============================================================================
// test/schema-trailer-exp-1230.test.js — ٢٠٢٦-١٢-٣٠
//   db.js بيقرا trucks.trailer_exp جوّه ترحيل trailers_done. العمود موجود على برود
//   (اتضاف بإيد زمان) ومكانش موجود في schema.sql — فأي قاعدة جديدة بتفشل في البوت
//   (no such column: trailer_exp) و٤٠٩ ملف تيست كانوا بيفشلوا بسببه.
//   الفحص: بوت من schema.sql على قاعدة فاضية ⇒ العمود موجود + الترحيل عدّى.
//   node test/schema-trailer-exp-1230.test.js
// ============================================================================
const fs = require('node:fs'); const path = require('node:path'); const os = require('node:os');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x) : '')); } else { pass++; console.log('✓ ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-schema-trailer');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'X', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}

const schema = fs.readFileSync(path.join(__dirname, '..', 'schema.sql'), 'utf8');
const _tb=(()=>{const s=schema.indexOf('CREATE TABLE IF NOT EXISTS "trucks" (');return s<0?'':schema.slice(s,schema.indexOf(');',s));})();
ok(/trailer_plate/.test(_tb)&&/trailer_exp/.test(_tb),'schema.sql: trucks فيها trailer_plate و trailer_exp','');

let D = null, bootErr = null;
try { D = require('../db'); } catch (e) { bootErr = e && e.message; }
ok(!bootErr, 'البوت من schema.sql نجح (مفيش no such column: trailer_exp)', bootErr);

if (D) {
  const cols = D.db.prepare('PRAGMA table_info(trucks)').all().map((r) => r.name);
  ok(cols.includes('trailer_exp'), 'جدول trucks فيه عمود trailer_exp', cols.filter((c) => /trailer/.test(c)).join(','));
  const flag = (() => { try { return D.db.prepare("SELECT v FROM settings WHERE k='trailers_done'").get(); } catch (e) { return null; } })();
  ok(!!flag, 'ترحيل trailers_done اتعمل ومفيش استثناء', JSON.stringify(flag));
}

console.log('\n' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
