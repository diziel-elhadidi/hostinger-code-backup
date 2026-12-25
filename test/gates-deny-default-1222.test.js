'use strict';
// test/gates-deny-default-1222.test.js — 2026-12-22 (قرار محمد): خمس بوابات مالهاش إعداد
// (move_pay · load_pay · payout · payplan · bol) تبقى «منع» افتراضيًا، وتتقرا كـboolean مش نص.
// العيب اللي بنقفله: الإعداد كان بيتقرا String(...) ويتقارن بقايمة، فقيمة منطقية (true/false)
// كانت بتتقرا كنص فماتأثرش في البوابة خالص — نفس عيب docs_gate_enforce.
const path = require('node:path'); const fs = require('node:fs');
const DIR = path.join(__dirname, '..', '.testdata-denydefault1222');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
let egPath = null; try { egPath = require.resolve('../envguard'); } catch (e) { egPath = null; }
if (egPath) require.cache[egPath] = { id: egPath, filename: egPath, loaded: true, exports: {
  ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {},
  drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test',
  envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } };

const D = require('../db');
const WG = require('../warngate');
const PG = require('../paygate');
const PP = require('../payplan');
const POG = require('../payoutgate');
const BOL = require('../bol');

let pass = 0, fail = 0;
const t = (l, f) => { try { f(); console.log('✓ ' + l); pass++; } catch (e) { console.log('✗ ' + l + ' — ' + e.message); fail++; } };
const set = (k, v) => D.setSetting(k, v, 'test');
const clear = (k) => { try { D.db.prepare('DELETE FROM settings WHERE k=?').run(k); } catch (e) {} };

// ===== ١) قراءة القيمة: boolean مش نص =====
// التطبيع مابقاش دالة منشورة (norm مش في module.exports) — الفحص بقى على السلوك الظاهر عبر mode().
// ٢٥ ديسمبر ٢٦: البوابات مايصحّ ترجع مطفية بالسكوت ⇒ أي قيمة مش 'off' صريحة بتقع على الافتراضي block،
// حتى false/'false'/'0'. الطريقة الوحيدة لإطفاء بوابة = 'off' صريح.
const gname = 'periodlock';
const gmode = (v) => { if (v === undefined) clear(gname + '_gate_mode'); else set(gname + '_gate_mode', v); return WG.mode(gname); };
t('boolean true = منع', () => { if (gmode(true) !== 'block') throw new Error(gmode(true)); });
t('boolean false = منع (مش off بالسكوت)', () => { if (gmode(false) !== 'block') throw new Error(gmode(false)); });
t('نص "true" = منع', () => { if (gmode('true') !== 'block') throw new Error(gmode('true')); });
t('نص "false" = منع (مش off بالسكوت)', () => { if (gmode('false') !== 'block') throw new Error(gmode('false')); });
t('"1" منع و"0" منع', () => { if (gmode('1') !== 'block' || gmode('0') !== 'block') throw new Error(gmode('1') + '/' + gmode('0')); });
t('"warn" = تحذير', () => { if (gmode('warn') !== 'warn') throw new Error(gmode('warn')); });
t('"off" صريح = مطفية (الطريقة الوحيدة)', () => { if (gmode('off') !== 'off') throw new Error(gmode('off')); });
t('قيمة مش معروفة = الافتراضي منع', () => { if (gmode('xyz') !== 'block') throw new Error(gmode('xyz')); });
clear(gname + '_gate_mode');

// ===== ٢) غياب الإعداد = منع، لكل بوابة =====
clear('load_pay_gate_mode'); clear('move_pay_gate_mode'); clear('payout_gate_mode'); clear('payplan_gate_mode'); clear('bol_gate_mode');
t('load_pay: مفيش إعداد = منع', () => { if (PG.mode() !== 'block') throw new Error(PG.mode()); });
t('move_pay: مفيش إعداد = منع (مقدم ١٠٪ قبل التحرك)', () => { if (PG.moveMode() !== 'block') throw new Error(PG.moveMode()); });
t('payout: مفيش إعداد = منع', () => { if (POG.mode() !== 'block') throw new Error(POG.mode()); });
t('payplan: مفيش إعداد = منع', () => { if (PP.mode() !== 'block') throw new Error(PP.mode()); });
t('bol: مفيش إعداد = منع (البوليصة من غير تأمين الناقل ماتطلعش)', () => { if (BOL.gateMode() !== 'block') throw new Error(BOL.gateMode()); });

// ===== ٣) قيمة منطقية صريحة بتتحول لوضع مفهوم =====
set('load_pay_gate_mode', false);
t('load_pay: false منطقية = مقفولة (مش منع ولا تجاهل)', () => { if (PG.mode() !== 'off') throw new Error(PG.mode()); });
set('load_pay_gate_mode', 'warn');
t('load_pay: "warn" = تحذير', () => { if (PG.mode() !== 'warn') throw new Error(PG.mode()); });
set('move_pay_gate_mode', false);
t('move_pay: false منطقية = مقفولة', () => { if (PG.moveMode() !== 'off') throw new Error(PG.moveMode()); });
set('payout_gate_mode', 'false');
t('payout: نص "false" = مقفولة (النص بيتقرا مش بيتجاهل)', () => { if (POG.mode() !== 'off') throw new Error(POG.mode()); });
set('payplan_gate_mode', true);
t('payplan: true منطقية = منع', () => { if (PP.mode() !== 'block') throw new Error(PP.mode()); });
set('bol_gate_mode', 'warn');
t('bol: "warn" = تحذير', () => { if (BOL.gateMode() !== 'warn') throw new Error(BOL.gateMode()); });
set('bol_gate_mode', false);
t('bol: false = منع (البوليصة مالهاش وضع مقفولة)', () => { if (BOL.gateMode() !== 'block') throw new Error(BOL.gateMode()); });

// ===== ٤) قيمة مش معروفة = منع، مش مفتوحة =====
set('load_pay_gate_mode', 'حاجة غريبة');
t('load_pay: قيمة مش معروفة = منع (مش مقفولة)', () => { if (PG.mode() !== 'block') throw new Error(PG.mode()); });

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) {}
process.exit(fail ? 1 : 0);
