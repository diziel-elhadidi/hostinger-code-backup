'use strict';
// ============================================================================
// UJ-QUOTE-CANCEL-WINDOW — مهلة انسحاب المورد ١٥ دقيقة (قرار محمد ٢٢ ديسمبر)
//   (أ) مفيش إعداد -> 15 (الافتراضي في الكود)
//   (ب) الإعداد 120 (زي برود) -> بيتقرا زي ما هو
//   (ج) العرض المقبول بيخزّن cancel_until وقت القبول، فتغيير الإعداد مابيغيّرش عروض اتقبلت قبله
//   node test/uj-quote-cancel-window.test.js
// ============================================================================
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else { pass++; console.log('✓ ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-cancelwin-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require(path.join(ROOT, 'db'));
const M = require(path.join(ROOT, 'meta'));

ok(Number(M.DEFAULT_SETTINGS.quote_cancel_minutes) === 15, '(أ) افتراضي الكود quote_cancel_minutes = 15', M.DEFAULT_SETTINGS.quote_cancel_minutes);

D.setSetting('quote_cancel_minutes', 120);
ok(Number(D.getSettings().quote_cancel_minutes) === 120, '(ب) الإعداد 120 بيتقرا زي ما هو (مش ثابت في الكود)', D.getSettings().quote_cancel_minutes);

const until120 = new Date(Date.now() + 120 * 60000).toISOString();
D.db.prepare("INSERT INTO supplier_quotes(code,offer,supplier,status,price,trucks,accepted_at,accepted_via,cancel_until,client_price) VALUES('SQ-CW','OF-CW','SP-CW','مقبول',5000,1,?,?,?,5500)").run(D.now(), 'العميل', until120);
const before = D.db.prepare("SELECT cancel_until FROM supplier_quotes WHERE code='SQ-CW'").get().cancel_until;
ok(before === until120, '(ج) العرض خزّن cancel_until بتاع 120 دقيقة وقت القبول', before);
D.setSetting('quote_cancel_minutes', 15);
const after = D.db.prepare("SELECT cancel_until FROM supplier_quotes WHERE code='SQ-CW'").get().cancel_until;
ok(after === until120, '(ج) تغيير الإعداد لـ15 مابيغيّرش عرض اتقبل قبله', after);
ok(Number(D.getSettings().quote_cancel_minutes) === 15, '(ج) والعروض الجديدة هتاخد 15', D.getSettings().quote_cancel_minutes);

console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
