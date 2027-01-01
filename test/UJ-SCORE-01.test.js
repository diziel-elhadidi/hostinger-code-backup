'use strict';
// test/UJ-SCORE-01.test.js — «نسبة التوثيق — الفكرة والحساب»
// شرط الإقفال: دليل — شحنة #1، خطوة التعيين، كارت السواق والعربية · نسبة التوثيق محسوبة من المستندات المعتمدة.
// الحساب في docscore.partyScore: مجموعتين (فرد · شركة)، النسبة = floor(المتحقق/المطلوب × ١٠٠)،
// والإعفاء = فئة «شركة» + ١٠٠٪ بس (مفيش تقريب لفوق).
const path = require('node:path'); const os = require('node:os'); const fs = require('node:fs');
const N = require('./_named')('UJ-SCORE-01');
const DIR = path.join(os.homedir(), '.dz-test-ujscore01-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assert: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
const DS = require('../docscore');
const F = DS.PARTY_FIELDS;
const s0 = DS.partyScore({ code: 'X1', client_class: 'شركة' });
N.ok(s0.group === 'company' && s0.total === F.company.length, '١) فئة «شركة» بتتحسب على مجموعة الشركة', { group: s0.group, total: s0.total });
N.ok(s0.pct === 0 && s0.done === 0, '٢) طرف فاضي = ٠٪', { pct: s0.pct, done: s0.done });
const s1 = DS.partyScore({ code: 'X1', client_class: 'شركة', commercial_reg: 'CR-1', tax_no: '123-456', address: 'القاهرة' });
N.ok(s1.done === 3 && s1.pct === Math.floor(3 / s1.total * 100), '٣) السجل التجاري والبطاقة الضريبية والعنوان بيرفعوا النسبة', { done: s1.done, pct: s1.pct, total: s1.total });
N.ok(Array.isArray(s1.missing_codes) && s1.missing_codes.length === s1.total - s1.done, '٤) الناقص بيرجع بالأكواد (مش نص عربي بس)', { missing: s1.missing_codes });
N.ok(s1.exempt === false, '٥) ناقص ⇒ مش معفي', { exempt: s1.exempt });
const ind = DS.partyScore({ code: 'X2', client_class: 'فرد', national_id: '29001011234567' });
N.ok(ind.group === 'individual' && ind.total === F.individual.length && ind.done >= 1, '٦) فئة «فرد» بتتحسب على مجموعة الفرد (٢ بند)', { group: ind.group, total: ind.total, done: ind.done });
N.ok(ind.exempt === false, '٧) الإعفاء لفئة «شركة» بس — الفرد مابيتعفاش', { exempt: ind.exempt });
// سقف التقريب: ٤ من ٥ = ٨٠٪ مش ١٠٠
const four = DS.partyScore({ code: 'X3', client_class: 'شركة', commercial_reg: 'CR', tax_no: 'T', address: 'A', national_id: '29001011234567' });
N.ok(four.pct === Math.floor(four.done / four.total * 100) && four.pct <= 100, '٨) النسبة = floor(المتحقق ÷ المطلوب) ومابتتعداش ١٠٠', { done: four.done, total: four.total, pct: four.pct });
N.ok(four.pct < 100 ? four.exempt === false : true, '٩) أقل من ١٠٠٪ ⇒ مفيش إعفاء حتى لو قرب', { pct: four.pct, exempt: four.exempt });
N.done();
