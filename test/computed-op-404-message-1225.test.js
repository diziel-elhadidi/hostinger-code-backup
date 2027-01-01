'use strict';
// ============================================================================
// COMPUTED-OP-404-1225 — فشل الحساب مايتقالش عليه «النقلة مش موجودة»
//
//   computedOp(opCode) كان: try { … computeAll() … } catch (e) { return null; }
//   والمستدلعين التلاتة (createFromOp · createDraftFromOp · issueDraft) بيحوّلوا null لـ
//   ٤٠٤ «النقلة غير موجودة أو غير محسوبة». يعني عطل في الحساب بيطلع للموظف كأن النقلة مش موجودة —
//   رسالة بتوديه يدوّر في المكان الغلط، وبتمنع إصدار الفاتورة بلا سبب حقيقي.
//
//   بعد: فشل الحساب = ٤٠٩ OP_COMPUTE_FAILED برسالة بتقول إن المشكلة في الحساب.
//   و«النقلة مش موجودة فعلاً» تفضل ٤٠٤ زي ما هي (null من الخريطة، مش استثناء).
//
//   بيفشل على الأب df144659 (وبدون الإصلاح) ويعدّي بعده.
//   node test/computed-op-404-message-1225.test.js
// ============================================================================
const path = require('node:path');
const H = require('./_evharness').boot('compop');
const D = H.D;
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 240) : '')); } else console.log('✓ ' + l); };

const IN = require('../invoices');
const compPath = require.resolve(path.join(__dirname, '..', 'compute'));
const saved = require.cache[compPath];

// ---------- ١) فشل الحساب ----------
require.cache[compPath] = { id: compPath, filename: compPath, loaded: true, exports: Object.assign({}, saved && saved.exports, { computeAll: () => { throw new Error('compute blew up'); } }) };
let err = null;
try { IN.createFromOp({ opCode: 'OP-NOPE', dueDays: null, user: 'admin', notes: 'probe' }); } catch (e) { err = e; }
require.cache[compPath] = saved;
ok(!!err, '١) فشل الحساب بيرمي', err ? (err.status + ' ' + err.code) : 'no throw');
ok(err && err.status === 409, '١) ٤٠٩ — مش ٤٠٤ (كان بيقول النقلة مش موجودة)', err && err.status);
ok(err && err.code === 'OP_COMPUTE_FAILED', '١) الكود OP_COMPUTE_FAILED', err && err.code);
ok(err && /الحساب/.test(String(err.message)) && !/غير موجودة/.test(String(err.message)), '١) الرسالة بتقول المشكلة في الحساب مش في الوجود', err && err.message);

// ---------- ٢) النقلة مش موجودة فعلاً: ٤٠٤ زي ما هي ----------
let err2 = null;
try { IN.createFromOp({ opCode: 'OP-DOES-NOT-EXIST', dueDays: null, user: 'admin', notes: 'probe2' }); } catch (e) { err2 = e; }
ok(!!err2 && err2.status === 404, '٢) نقلة مش موجودة فعلاً -> ٤٠٤ (السلوك القديم محفوظ)', err2 && (err2.status + ' ' + err2.message));

// ---------- ٣) نفس السلوك في المسارين التانيين ----------
require.cache[compPath] = { id: compPath, filename: compPath, loaded: true, exports: Object.assign({}, saved && saved.exports, { computeAll: () => { throw new Error('compute blew up'); } }) };
let e3 = null, e4 = null;
try { IN.createDraftFromOp({ opCode: 'OP-NOPE', user: 'admin' }); } catch (e) { e3 = e; }
try { IN.issueDraft({ opCode: 'OP-NOPE', dueDays: null, user: 'admin' }); } catch (e) { e4 = e; }
require.cache[compPath] = saved;
ok(e3 && e3.code === 'OP_COMPUTE_FAILED', '٣) createDraftFromOp: OP_COMPUTE_FAILED', e3 && (e3.status + ' ' + e3.code));
ok(e4 && e4.code === 'OP_COMPUTE_FAILED', '٣) issueDraft: OP_COMPUTE_FAILED', e4 && (e4.status + ' ' + e4.code));

try { H.server.close(); } catch (e) { }
console.log(fails ? ('\nFAILED: ' + fails) : '\nOK COMPUTED-OP-404-1225');
process.exit(fails ? 1 : 0);
