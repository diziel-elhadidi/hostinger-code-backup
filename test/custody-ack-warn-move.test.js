'use strict';
// ============================================================================
// test/custody-ack-warn-move.test.js — أمر-١٩٣/١ (محمد، ٢٣ ديسمبر ٢٠٢٦ ٢:٠٠ ص)
//
// شرط إقرار العميل على العهدة (`custodyack.bothOk`) في driver.js كان **بيمنع** التحويل
// لـ«في الطريق»، ومفيش شاشة بتسجّل إقرار العميل → نقلات مفتوحة واقفة.
// المطلوب: يبقى **warn + سطر في اللوج**، والشرط يفضل ظاهر ومقروء في الكود عشان لما الشاشة
// تتبني يرجع المنع. (بند «شاشة إقرار العميل + رجوع المنع» في خطة البناء.)
//  ٢٨ ديسمبر ٢٠٢٦: محمد قلب القرار — «إقرار العميل والسواق قبل التحرك يمنع التحرك (مش تحذير)».
//  التيست ده بقى بيقيس **المنع**: throw برسالة بتسمّي الطرف الناقص + صف تدقيق block.
//   node test/custody-ack-warn-move.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };
const SRC = fs.readFileSync(path.join(__dirname, '..', 'driver.js'), 'utf8');

// القطعة اللي فيها بوابة العهدة قبل التحرك
const start = SRC.indexOf("if (to === 'في الطريق') {");
const end = SRC.indexOf("if (to === 'في الطريق') require('./paygate').guardMove");
const block = (start >= 0 && end > start) ? SRC.slice(start, end) : '';
ok(!!block, 'لقيت بلوك «في الطريق» في driver.js', { start, end });

// ١) الشرط لسه موجود ومقروء (مش اتشال)
ok(/custodyack'\)\.bothOk\(_caRow\)/.test(block), 'شرط custodyack.bothOk لسه في الكود (ظاهر ومقروء)');
ok(/missingSide\(_caRow\)/.test(block), 'وبيحسب الناقص بـmissingSide (عشان يبان في اللوج)');

// ٢) مابيرميش — warn
// ٢٨ ديسمبر ٢٠٢٦: القطعة القديمة كانت بتقف عند بوابة المقدم، وبقت تشمل بوابة اتفاق الأرقام
// (TRIP-AGREE-GATE) اللي بترمي فعلًا — فالفحص بقى بيقيس حاجة مش بتاعته. بنقف عند بوابة العهدة نفسها.
const branch = block.slice(block.indexOf('bothOk'), block.indexOf('CF.gate(cur.code)'));
ok(/throw _e;/.test(branch), 'الفرع بيرمي خطأ (منع التحرك) — قرار محمد ٢٨ ديسمبر');

// ٣) بيسجّل في اللوج باسم واضح
ok(/D\.audit\([^)]*'custody_ack_block_move'/.test(branch), "بيسجّل صف audit باسم 'custody_ack_block_move'");
ok(/policy: 'block'/.test(branch), 'والصف مكتوب عليه policy: block');
ok(/missingSide\(_caRow\)/.test(branch) && /الناقص: ' \+ _miss/.test(branch), 'الرسالة بتسمّي الطرف الناقص');

// ٤) بوابة custodyflow (CF.gate) متلمستش
ok(/CF\.gate\(cur\.code\)/.test(block), 'بوابة CF.gate لسه شغالة زي ما هي');

console.log('\nCUSTODY-ACK-WARN-MOVE: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
