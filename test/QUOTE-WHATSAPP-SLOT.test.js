'use strict';
// QUOTE-WHATSAPP-SLOT-HAS-EMAIL — خانة «كلّمنا» في /quote.html بتفتح واتساب من الإعدادات، ومفيش رقم مكتوب في الصفحة
//   node test/QUOTE-WHATSAPP-SLOT.test.js
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
const SRC = fs.readFileSync(path.join(ROOT, 'public', 'quote.html'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x === undefined ? '' : ' — ' + JSON.stringify(x))); } };
ok(/id="qf-wa"/.test(SRC), '١) خانة التواصل ليها معرّف واحد (qf-wa)', null);
ok(/wa\.me\//.test(SRC), '٢) بتبني رابط واتساب', null);
ok(/emergency_whatsapp\|\|j\.company_phone/.test(SRC), '٣) الرقم من الإعدادات (/api/public) مش مكتوب في الصفحة', null);
ok(!/wa\.me\/\d{8,}/.test(SRC), '٤) مفيش رقم واتساب مكتوب بالكود في الصفحة', null);
ok(/mailto:diziel\.eg@gmail\.com/.test(SRC), '٥) الإيميل لسه بديل لما مفيش رقم', null);
ok(!/>كلّمنا على الإيميل: diziel\.eg@gmail\.com<\/a>/.test(SRC), '٦) مفيش نص ثابت بيقول «كلّمنا على الإيميل» قبل ما يتحل الرقم', null);
console.log('RESULT QUOTE-WHATSAPP-SLOT pass=' + pass + ' fail=' + fail);
process.exit(fail ? 1 : 0);
