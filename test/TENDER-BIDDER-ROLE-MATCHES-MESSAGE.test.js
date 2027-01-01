'use strict';
// ============================================================================
// test/TENDER-BIDDER-ROLE-MATCHES-MESSAGE.test.js — ٢ يناير ٢٠٢٧
//   AGENT-ROLE-BLOCKED-FROM-TENDERS: الرسالة في tenderbids.js بتقول «للموردين والوكلاء بس»
//   والقايمة `BIDDER_TYPES` فيها ['مورد','مالك فرد','بروكر'].
//   السؤال الحقيقي مش «نزوّد وكيل؟» — «وكيل» **مش نوع طرف** في النظام أصلًا
//   (meta.PARTY_TYPES = عميل مباشر · عميل باطن · مورد · بروكر · مالك فرد)، والوكيل بيتسجل
//   كطرف نوعه **«مورد»** (onboard.js: agent ⇒ party_type:'مورد') و«المورد = الوكيل» اسم واحد
//   لنفس الدور (قرار محمد ١٩ ديسمبر).
//   فالقاعدة اللي التيست ده بيثبّتها: **الدور والرسالة لازم يتطابقوا**
//     (أ) كل نوع طرف مسموح له يكون وكيل ⇒ لازم يكون في BIDDER_TYPES (وإلا الوكيل بيترفض فعلًا).
//     (ب) كل نوع في BIDDER_TYPES ⇒ لازم يكون نوع طرف موجود فعلًا (مفيش نوع وهمي في الكود).
//   لو حد غيّر واحد منهم بعدين، التيست يقع.
//   التشغيل: node test/TENDER-BIDDER-ROLE-MATCHES-MESSAGE.test.js
// ============================================================================
let pass = 0, fail = 0;
const t = (n, ok, x) => { ok ? (pass++, console.log('✓ ' + n)) : (fail++, console.log('✗ ' + n + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 240) : ''))); };
function need(m) { try { return require(m); } catch (e) { console.log('✗ اعتماد التيست مش موجود: ' + m); process.exit(1); } }
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const SRC = fs.readFileSync(path.join(ROOT, 'tenderbids.js'), 'utf8');
const META = need('../meta');

// القايمة من الملف نفسه (مش منسوخة هنا — عشان التيست يقع لو اتغيّرت)
const m = /const BIDDER_TYPES = \[([^\]]+)\]/.exec(SRC);
if (!m) { console.log('✗ مش لاقي BIDDER_TYPES في tenderbids.js — الفحص ماتعملش'); process.exit(1); }
const BIDDER_TYPES = m[1].split(',').map((s) => s.trim().replace(/^['"]|['"]$/g, '')).filter(Boolean);
const PARTY_TYPES = Object.keys(META.PARTY_TYPES || {});

t('٠) القايمة اتقرأت من الملف', BIDDER_TYPES.length >= 3, BIDDER_TYPES);

// ---- (أ) كل نوع طرف ممكن يكون وكيل ⇒ لازم يقدّم ----
// الوكيل بيتسجل بطرف نوعه «مورد» (onboard.js)، والمالك فرد والبروكر مسموحين بالنص.
const AGENT_CAPABLE = ['مورد', 'مالك فرد', 'بروكر'];
const blocked = AGENT_CAPABLE.filter((k) => !BIDDER_TYPES.includes(k));
t('١) ★ مفيش نوع طرف يقدر يكون وكيل وممنوع من التقديم', blocked.length === 0, blocked);
t('٢) والوكيل بيدخل كطرف «مورد» — والنوع ده في القايمة', PARTY_TYPES.includes('مورد') && BIDDER_TYPES.includes('مورد'), { party: PARTY_TYPES, bidder: BIDDER_TYPES });

// ---- (ب) مفيش نوع وهمي في القايمة ----
const phantom = BIDDER_TYPES.filter((k) => !PARTY_TYPES.includes(k));
t('٣) ★ كل نوع في BIDDER_TYPES نوع طرف موجود فعلًا (مفيش «وكيل» وهمي)', phantom.length === 0, phantom);
t('٤) و«وكيل» مش نوع طرف في النظام (ده اللي بيخلي إضافته في القايمة كود ميت)', !PARTY_TYPES.includes('وكيل'), PARTY_TYPES);

// ---- (ج) الرسالة والواقع متطابقين ----
// الرسائل اللي **بترفض بسبب الدور** بس — فيه رسائل تانية بنفس البداية سببها «التقديم مقفول»، مش الدور.
const msgs = (SRC.match(/'(التقديم على المناقصات[^']*|الدعوة للموردين[^']*)'/g) || []).map((s) => s.replace(/'/g, ''))
  .filter((s) => /للموردين والوكلاء|للموردين/.test(s));
t('٥) رسائل رفض الدور بتقول «للموردين والوكلاء»', msgs.length >= 3 && msgs.every((s) => /للموردين والوكلاء/.test(s)), msgs);
t('٦) ★ وكل نوع في القايمة عنده مرادف «وكيل» في الرسالة أو هو الوكيل نفسه',
  BIDDER_TYPES.every((k) => k === 'مورد' || AGENT_CAPABLE.includes(k)), BIDDER_TYPES);

console.log('\nTENDER-BIDDER-ROLE-MATCHES-MESSAGE: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
