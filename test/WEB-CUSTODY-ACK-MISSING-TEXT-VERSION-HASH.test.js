// WEB-CUSTODY-ACK-MISSING-TEXT-VERSION-HASH — إقرار العهد من الويب لازم يبعت إصدار النص وبصمته، والسيرفر يقبلهم
// node test/WEB-CUSTODY-ACK-MISSING-TEXT-VERSION-HASH.test.js
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 180) : '')); } };
const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const ACK = fs.readFileSync(path.join(ROOT, 'custodyack.js'), 'utf8');

// ١) الويب بيبعت الحقلين
const webAck = APP.match(/custody-confirm[\s\S]{0,400}/);
ok(!!webAck, '١) الويب بينادي مسار إقرار العهد', '');
const seg = webAck ? webAck[0] : '';
ok(/ack_text_version/.test(seg) || /text_version/.test(seg), '٢) الويب بيبعت إصدار النص', seg.slice(0, 120));
ok(/ack_text_hash/.test(seg) || /text_hash/.test(seg), '٣) الويب بيبعت بصمة النص (hash)', seg.slice(0, 120));

// ٢) السيرفر بيقرا الحقلين (يقبل ack_* والاسم القديم) — مش بيرفض ٤٠٠
const route = ACK.match(/custody-ack[\s\S]{0,600}/);
ok(!!route, '٤) مسار الإقرار موجود في custodyack.js', '');
const rseg = route ? route[0] : '';
ok(/text_version:\s*b\.ack_text_version\s*\|\|\s*b\.text_version/.test(ACK), '٥) السيرفر بيقبل ack_text_version أو text_version', '');
ok(/text_hash:\s*b\.ack_text_hash\s*\|\|\s*b\.text_hash/.test(ACK), '٦) السيرفر بيقرا البصمة (ack_text_hash أو text_hash)', '');
ok(/function checkAckText/.test(ACK) && /400/.test(ACK), '٧) السيرفر بيرفض الإقرار من غير نسخة وبصمة (400)', '');

// ٣) الشاشة بتمنع الإرسال لو النص اتغير (تحقق البصمة قبل الإرسال)
ok(/info\.hash/.test(APP) || /drvSha256/.test(APP), '٨) الشاشة بتحسب بصمة النص قبل الإرسال', '');
console.log('\nWEB-CUSTODY-ACK-MISSING-TEXT-VERSION-HASH: ' + pass + ' ok / ' + fail + ' fail');
process.exit(fail ? 1 : 0);
