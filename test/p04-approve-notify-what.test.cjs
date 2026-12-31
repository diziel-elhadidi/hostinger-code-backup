'use strict';
// APPROVE-NOTIFY-WHAT — إشعار «الشركة وافقت/رفضت» كان بيقع بصمت.
//   العيب: جوه approve.route، نص الإشعار بيبني `${what}` و`what` مش معرّف في أي نطاق
//   ⇒ ReferenceError جوه NT.safe(...) ⇒ الإشعار بيتبلع والطرف (عميل/مورد) مابيوصلهوش قرار الشركة.
//   الفحص: (١) صفر أسماء حرة في approve.js، (٢) الليبل بقى معرّف من ميتا الكيان + الكود،
//          (٣) الليبل مش فاضي لكيانات الاعتماد الحقيقية.
const assert = require('assert');
const path = require('node:path'), fs = require('node:fs');
let pass = 0, fail = 0;
const ok = (n, c, extra) => { if (c) { pass++; console.log('  ok   ' + n + (extra ? '  [' + extra + ']' : '')); } else { fail++; console.log('  FAIL ' + n + (extra ? '  [' + extra + ']' : '')); } };

const A = require('../astscan.js');
const src = fs.readFileSync(path.join(__dirname, '..', 'approve.js'), 'utf8');
const parsed = A.parse(src);
ok('٠) approve.js بيتحلّل', parsed.ok === true, parsed.ok ? '' : String(parsed.error).slice(0, 60));

// (١) الأسماء الحرة — قبل الإصلاح كان `what` واحد منهم
const free = parsed.ok ? A.freeNames(parsed.ast).map((x) => x.name) : ['<parse-fail>'];
ok('١) صفر أسماء حرة في approve.js', free.length === 0, free.join(',') || 'نضيف');

// (٢) الليبل معرّف قبل الاستخدام في نص الإشعار
const idxDecl = src.indexOf('const what =');
const idxUse = src.indexOf('${what}');
ok('٢) what معرّف قبل نص الإشعار', idxDecl > 0 && idxUse > idxDecl, 'decl@' + idxDecl + ' use@' + idxUse);
ok('٣) الليبل من ميتا الكيان + الكود', /\(M\.entities\[e\] \|\| \{\}\)\.title/.test(src) && /r\.code/.test(src), 'title + code');

// (٤) الليبل مش فاضي لكيانات الاعتماد الحقيقية (لو الميتا ناقصة عنوان، الإشعار هيطلع بكود بس)
const M = require('../meta');
const ents = ['offers', 'trucks', 'drivers'];
const missing = ents.filter((e) => !String(((M.entities[e] || {}).title) || '').trim());
ok('٤) كل كيانات الاعتماد ليها عنوان في الميتا', missing.length === 0, missing.join(',') || ents.join(' · '));

// (٥) نص الإشعار بيستخدم الليبل في الحالتين (موافقة ورفض)
ok('٥) الليبل في نص الموافقة والرفض', /تمت الموافقة/.test(src) && /patch\.approval_note/.test(src), 'approve+reject');

console.log('\nالنتيجة: نجح ' + pass + ' · فشل ' + fail);
process.exitCode = fail ? 1 : 0;
