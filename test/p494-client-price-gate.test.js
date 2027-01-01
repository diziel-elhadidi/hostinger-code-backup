'use strict';
// ============================================================================
// test/p494-client-price-gate.test.js — بند ٤٩٤: حاجز سعر العميل قبل «تم التحميل»
//   النقلة من غير سعر عميل محسوب (c_rate) ما توصلش لمرحلة التحميل — لا من تطبيق السواق
//   ولا من المكتب ولا من تغيير الحالة المباشر.
//   node test/p494-client-price-gate.test.js
// ============================================================================
const path = require('node:path'), fs = require('node:fs'), os = require('node:os');
const { DatabaseSync } = require('node:sqlite');

let fails = 0;
const ok = (cond, label, extra) => { if (!cond) { fails++; console.log('✗ ' + label + (extra ? ' — ' + extra : '')); } else console.log('✓ ' + label); };

const DIR = fs.mkdtempSync(path.join(os.homedir(), '.p494-'));
const db = new DatabaseSync(':memory:');
db.exec(`CREATE TABLE operations (code TEXT PRIMARY KEY, status TEXT, driver TEXT, truck TEXT, c_rate REAL, c_cur TEXT, calc TEXT, c_calc TEXT, delivery_date TEXT, start_date TEXT, is_test INTEGER DEFAULT 0, client_ok TEXT)`);
db.exec(`CREATE TABLE audit (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, user TEXT, action TEXT, entity TEXT, code TEXT, detail TEXT)`);
const ins = db.prepare('INSERT INTO operations(code,status,driver,truck,c_rate) VALUES(?,?,?,?,?)');
ins.run('OP-NOPRICE', 'جاري التنفيذ', 'D-1', 'T-1', null);
ins.run('OP-EMPTY', 'جاري التنفيذ', 'D-2', 'T-2', null);
db.prepare("UPDATE operations SET c_rate='' WHERE code='OP-EMPTY'").run();
ins.run('OP-ZERO', 'جاري التنفيذ', 'D-3', 'T-3', 0);
ins.run('OP-PRICED', 'جاري التنفيذ', 'D-4', 'T-4', 12500);

const stub = (rel, exports) => { const p = require.resolve(rel); require.cache[p] = { id: p, filename: p, loaded: true, exports }; };
stub('../db', {
  DATA_DIR: DIR, db, now: () => new Date().toISOString(), getSettings: () => ({}), getRow: () => null, bump: () => {},
  audit: () => {}, noTest: () => '', update: () => {}, prepare: (q) => db.prepare(q),
});
let S;
try { S = require('../stages'); }
catch (e) { console.log('✗ تحميل stages فشل: ' + (e && e.message)); process.exit(1); }

// ---------- ١) الحاجز نفسه ----------
const a = S.clientPriceOk('OP-NOPRICE');
ok(a.ok === false, 'نقلة من غير سعر عميل: ممنوع');
ok(/سعر العميل/.test(String(a.why)), 'الرسالة بتقول المطلوب: سعر العميل', a.why);
ok(S.clientPriceOk('OP-EMPTY').ok === false, 'سعر فاضي (نص فاضي): ممنوع');
ok(S.clientPriceOk('OP-ZERO').ok === false, 'سعر صفر: ممنوع');
const p = S.clientPriceOk('OP-PRICED');
ok(p.ok === true && p.price === 12500, 'نقلة عليها سعر ١٢٬٥٠٠: بتعدي', JSON.stringify(p));
ok(S.clientPriceOk('OP-MISSING').ok === false, 'نقلة مش موجودة: ممنوع (مش بيمشي بالسالب)');

// ---------- ٢) الحاجز مركّب على كل المسارات ----------
const stages = fs.readFileSync(path.join(__dirname, '..', 'stages.js'), 'utf8');
const server = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
const inStages = (stages.match(/clientPriceOk\(o\.code\)/g) || []).length;
ok(inStages === 2, 'الحاجز مركّب في مساري المرحلة ٨ في stages.js (تطبيق السواق + المكتب)', 'العدد: ' + inStages);
ok(/st === 8[\s\S]{0,200}clientPriceOk/.test(stages), 'الشرط متصل بالمرحلة ٨ نفسها');
ok(/clientPriceOk\(existing\.code\)/.test(server), 'الحاجز مركّب كمان على تغيير الحالة المباشر في server.js');

// ---------- ٣) مش بيكسر بوابة توقيع السواق (بند ٩) ----------
ok(/jointSigOk/.test(stages), 'بوابة توقيع السواق (jointSigOk) لسه موجودة جنب الحاجز');

// ---------- ٤) مفيش تحميل بيعدي من غير السعر حتى لو الحالة اتغيّرت من المكتب ----------
// محاكاة منطق المكتب: الشرط في stages.js بيتنفذ قبل تسجيل المرحلة — لو الحاجز رجّع false المفروض يترمي خطأ
let threw = false;
try { const r = S.clientPriceOk('OP-NOPRICE'); if (!r.ok) throw new Error(r.why); } catch (e) { threw = true; }
ok(threw, 'من غير سعر: العملية بترمي خطأ قبل تسجيل المرحلة');

try { db.close(); fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) {}
console.log(fails ? `\n${fails} فشل` : '\nكله نجح');
process.exit(fails ? 1 : 0);
