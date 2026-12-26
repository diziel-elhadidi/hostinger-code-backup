// قرارات محمد ٢٦ ديسمبر ٢٠٢٦ (رسالة 268427289)
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('✗ ' + l); } };
const src = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const BOL = src('bol.js');
ok(/if \(!r\) return true;/.test(BOL), '١) bol_declared_value_gate: الغياب = القفل شغال');
ok(/v === 'off' \|\| v === false \|\| v === 0\) return false/.test(BOL), '١ب) الإطفاء بمفتاح صريح off بس');
const META = src('meta.js'), APP = src('public/app.js');
ok(/custody_client_ack_decided: true/.test(META), '٥) custody_client_ack_decided = true');
ok(/custody_client_ack_mode: 'electronic'/.test(META), '٥ب) الافتراضي إلكتروني');
ok(!/custody_client_ack_decided: false/.test(META), '٥ج) مفيش false متبقي');
ok(!/مؤقت لحد قرار محمد \(القرار ٧\)/.test(APP), '٥د) شيلنا صفة مؤقت');
const PR = src('pricing.js');
ok(/شرائح الحجم مؤجلة بقرار محمد/.test(PR), '٧) شرائح الحجم بند مؤجل');
ok(/pct: 0, tier: null/.test(PR), '٧ب) الخصم صفر');
console.log(`\n${pass} ok · ${fail} ✗`);
process.exit(fail ? 1 : 0);
