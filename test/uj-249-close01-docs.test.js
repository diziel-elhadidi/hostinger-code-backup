'use strict';
// test/uj-249-close01-docs.test.js — بند ٢٤٩ (UJ-CLOSE-01-1): أنواع المرفقات على النقلة.
//   بوليصة · إثبات تسليم · صور التحميل · تذكرة ميزان تحميل · تذكرة ميزان تفريغ · توقيع عميل بديل · كود عميل بديل
//   node test/uj-249-close01-docs.test.js
// UJ-CLOSE-01-FIXTURE (٣١ ديسمبر ٢٠٢٦): الملف ده كان بيقع عند الفحص الخامس (addAlt) برسالة
// «النقلة غير موجودة» — مش عيب في الكود: الفيكستشر في _ujseed بيعمل صفوف is_test=1، والفلتر
// شغال افتراضيًا زي برود، فـcomputeAll مابيشوفش النقلة. كان بيطبع ٤✓/٠✗ ويخرج بكود ١ (دليل تالف).
// نفس النمط المعتمد في باقي الملفات: إطفاء الفلتر محليًا على مستوى الملف.
process.env.FORCE_TEST_FILTER = '0';
const fs = require('node:fs');
const S = require('./_ujseed');
const { D, op } = S('uj249');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 300) : '')); } else { pass++; console.log('✓ ' + l); } };

const M = require('../meta');
const PP = require('../podpolicy');
const W = require('../weigh');

// ===== ١) قايمة أنواع المرفقات فيها مستندات النقلة =====
const KINDS = M.FIXED.attach_kinds || [];
ok(KINDS.includes('بوليصة شحن'), 'نوع مرفق «بوليصة شحن» موجود في القايمة');
ok(KINDS.includes('إثبات تسليم (POD)'), 'نوع مرفق «إثبات تسليم (POD)» موجود في القايمة');
ok(KINDS.includes('صورة'), 'نوع مرفق «صورة» موجود (صور التحميل والتفريغ)');

// ===== ٢) تذكرة الميزان على النقلة: جانبين (تحميل/تفريغ) =====
ok(W.SIDES.load === 'تحميل' && W.SIDES.unload === 'تفريغ', 'تذكرة الميزان مسجلة بجانبين: تحميل وتفريغ');

// ===== ٣) البديلان (توقيع العميل وكوده) بيتسجلوا على النقلة نفسها =====
PP.ensure();
const c1 = PP.addAlt({ username: 'qa-249' }, op, 'code', '1234');
ok(c1 && c1.ok && c1.alt === true, 'كود العميل البديل (٤ أرقام) اتحفظ على النقلة');
const c2 = PP.addAlt({ username: 'qa-249' }, op, 'signature', 'data:image/svg+xml;base64,' + 'A'.repeat(120));
ok(c2 && c2.ok, 'توقيع العميل البديل اتحفظ على النقلة');

const rows = PP.altRows(op);
ok(rows.length === 2, 'النقلة عليها إثباتان بديلان', rows.map((r) => r.kind));
ok(rows.some((r) => r.kind === PP.ALT_CODE) && rows.some((r) => r.kind === PP.ALT_SIGN), 'النوعان: كود عميل (بديل) وتوقيع عميل (بديل)');
ok(rows.every((r) => r.created_by === 'qa-249' && !!r.created_at), 'كل إثبات مسجل بمين ومتى');
ok(PP.hasProof({ code: op }) === true, 'hasProof بيعتبر البديل إثباتًا للتسليم');

// ===== ٤) الإثبات البديل مسجل في سجل التدقيق =====
const aud = D.db.prepare("SELECT action FROM audit WHERE entity='operations' AND code=? AND action IN ('pod_alt_code','pod_alt_signature')").all(op).map((r) => r.action);
ok(aud.includes('pod_alt_code') && aud.includes('pod_alt_signature'), 'التدقيق سجل الإثباتين', aud);

// ===== ٥) الكود المكرر مرفوض (إثبات واحد لكل نقلة) =====
let dup = null; try { PP.addAlt({ username: 'qa-249' }, op, 'code', '5678'); } catch (e) { dup = e.message; }
ok(!!dup && /كود مسجل/.test(dup), 'كود عميل تاني على نفس النقلة مرفوض', dup);

// ===== ٦) صور التحميل والتفريغ تتحفظ كمرفقات النقلة (weigh_parts.photo) =====
require('../weighmatch').ensure();
W.addPart({ op: op, side: 'load', gross: 31000, tare: 12000, photo: 'load-ticket.jpg', by: 'qa-249' });
W.addPart({ op: op, side: 'unload', gross: 30500, tare: 12000, photo: 'unload-ticket.jpg', by: 'qa-249' });
const l = W.partsOf(op, 'load')[0], u = W.partsOf(op, 'unload')[0];
ok(l && l.photo === 'load-ticket.jpg' && u && u.photo === 'unload-ticket.jpg', 'تذكرة ميزان التحميل والتفريغ محفوظة بصورها على النقلة');

// ===== ٧) صورة إثبات التسليم المرفوعة بتعدي نفس الفحص =====
const FS = fs;
ok(FS.existsSync(require('node:path').join(__dirname, '..', 'bol.js')), 'البوليصة موجودة كموديول (bol.js)');

console.log('\n' + (fail ? '✗' : '✓') + ' 249 (UJ-CLOSE-01-1): ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
