'use strict';
// ============================================================================
// test/contractplans-wiring-1228.test.js — تركيب خطة النقل في البوابة
// ٧ بنود (2657 · 2658 · 2659 · 2660 · 2661 · 2662 · 2664) — المنطق والـAPI عند وكيل الخطة في
// `contractplans.js`، وشغلي هنا **التركيب بس**: ensure عند الإقلاع + serve في الموجّه.
// شرط السلامة: الموديول بينزل مع وكيله، فلو التركيب كان `require` مكشوف والباقي مش موجود
// البوابة كلها تقع (زي ما حصل مع partyclass.js). فالتركيب محمي بوجود الملف.
//   node test/contractplans-wiring-1228.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (c) console.log('✓ ' + l); else { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const SRC = fs.readFileSync(path.join(__dirname, '..', 'portal.js'), 'utf8');

// ---- ١) ensure عند الإقلاع، جانب transportplans ----
const iTP = SRC.indexOf("require('./transportplans').ensure()");
const iCP = SRC.indexOf("require('./contractplans').ensure()");
ok(iTP > 0, 'transportplans.ensure موجود (المرجع)');
ok(iCP > 0, 'contractplans.ensure موجود');
ok(iCP > iTP, 'وجانبه — بعد سطر transportplans مباشرةً');
ok(/existsSync\(require\('path'\)\.join\(__dirname, 'contractplans\.js'\)\)[^\n]*require\('\.\/contractplans'\)\.ensure\(\)/.test(SRC), 'ensure محمي بوجود الملف (مش require مكشوف)');

// ---- ٢) serve في الموجّه، جانب transportplans ----
const iTPS = SRC.indexOf("require('./transportplans').serve(p, method");
const iCPS = SRC.indexOf("require('./contractplans').serve(p, method");
ok(iTPS > 0, 'transportplans.serve موجود (المرجع)');
ok(iCPS > 0, 'contractplans.serve موجود');
ok(iCPS > iTPS, 'وجانبه في نفس الموجّه — بعد سطر transportplans');
ok(/existsSync\(require\('path'\)\.join\(__dirname, 'contractplans\.js'\)\) && require\('\.\/contractplans'\)\.serve\(p, method, \{ u, b: _pb, res, send, bad, nf, forbid, context \}\)/.test(SRC), 'serve بنفس التوقيع ونفس الـcontext ونفس الحماية');
ok(/if \([^\n]*contractplans'\)\.serve\(p, method, [^\n]*\) return true;/.test(SRC), 'الرد بيرجع true لما الخطة تمسك الطلب (زي transportplans)');

// ---- ٣) الموديول مش موجود حاليًا: البوابة لازم تفضل شغالة ----
// ٢٨ ديسمبر ٢٠٢٦: الموديول نزل مع وكيله — الفحص بقى «يتحمّل لو موجود، والتركيب محمي في الحالتين»
// بدل ما يشترط غيابه (كان بيفشل بعد نزوله، وهو مش عيب في التركيب).
let _cpLoads = true; try { if (fs.existsSync(path.join(__dirname, '..', 'contractplans.js'))) require('../contractplans'); } catch (e) { _cpLoads = false; }
ok(_cpLoads, 'contractplans.js يتحمّل لما يكون في الشجرة — والتركيب محمي في الحالتين');
const body = SRC.slice(iCP - 200, iCP + 200);
ok(/existsSync/.test(body), 'الحماية موجودة حوالين النداء نفسه');

console.log(fails ? '\n✗ ' + fails + ' فشل من ' + checks : '\n✓ كل الـ' + checks + ' فحص عدّوا');
process.exit(fails ? 1 : 0);
