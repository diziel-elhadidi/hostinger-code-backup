// UJ-MONEY-02 — قرار main ٢٨ ديسمبر: `client_credits` متعرّف مرتين بمخططين مختلفين.
// التعريف الوحيد بقى واحد: نفس الأعمدة، ونفس القيود، في schema.sql وفي invoices.ensureClientCredits.
// التست بيثبت: (١) الأعمدة متطابقة في التعريفين · (٢) الكتابة بالمخطط الجديد بتنجح على قاعدة مبنية من schema.sql
// · (٣) مفيش تعريف تالت في credits.js.
const H = require('./_evharness').boot('ujv-money-02');
const D = H.D, assert = require('assert');
const fs = require('node:fs'), path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
// (١) عمود كل تعريف
const live = D.db.prepare('PRAGMA table_info(client_credits)').all();
const liveCols = live.map((c) => c.name).sort();
const sqlTxt = fs.readFileSync(path.join(__dirname, '..', 'schema.sql'), 'utf8');
const blk = sqlTxt.slice(sqlTxt.indexOf('CREATE TABLE IF NOT EXISTS client_credits'), sqlTxt.indexOf('CREATE TABLE IF NOT EXISTS client_pay_methods'));
const sqlCols = [...blk.matchAll(/^\s*"?([a-z_]+)"?\s+(INTEGER|TEXT|REAL)/gim)].map((m) => m[1]).sort();
assert.deepStrictEqual(liveCols, sqlCols, 'أعمدة client_credits في الكود = أعمدة schema.sql — الكود: ' + liveCols.join(',') + ' · schema: ' + sqlCols.join(','));
// (٢) الكتابة بالمخطط الجديد على قاعدة من schema.sql
const tmp = path.join(process.env.DATA_DIR, 'schema-only.db');
const raw = new DatabaseSync(tmp);
raw.exec(blk);
raw.prepare("INSERT INTO client_credits(party_code, currency, amount, remaining, at) VALUES('CL-X','جنيه',500,500,'2026-12-28')").run();
const row = raw.prepare("SELECT party_code, amount, remaining, cur, created_at FROM client_credits").get();
raw.close();
assert.strictEqual(row.party_code, 'CL-X', 'الكتابة بالمخطط الجديد نجحت');
assert.strictEqual(row.cur, 'EGP', 'العمود القديم cur بياخد قيمته الافتراضية — مش إجباري');
assert.strictEqual(row.created_at, null, 'العمود القديم created_at مش إجباري');
// (٣) credits.js مابيعرّفش جدول
const cr = fs.readFileSync(path.join(__dirname, '..', 'credits.js'), 'utf8');
assert.strictEqual(/CREATE TABLE[^;]*client_credits/i.test(cr), false, 'credits.js مابيعرّفش client_credits — بينده invoices.ensureClientCredits');
console.log('UJ-MONEY-02 PASS ' + JSON.stringify({ cols: liveCols.length, newSchemaInsert: 'ok', curDefault: row.cur, creditsJsNoDdl: true }));
H.done(null, { pass: 5 });   // 2026-12-31 (أمر main): إعلان عدد الفحوص — الهارنس بيرفض صفر فحوص
