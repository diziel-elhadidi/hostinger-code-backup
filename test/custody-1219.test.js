'use strict';
// ============================================================================
// العهدة (قرار محمد ١٩ ديسمبر ٢٠٢٦، عبر main):
// ١) بتتاخد في موقع التحميل قبل ما العربية تتحرك من التحميل.
// ٢) إقرار مزدوج منفصل: العميل أقر بالدفع + السواق أقر بالاستلام، كل واحد بوقته.
// ٣) تفويض بالاسم والوقت (وصورة اختيارية) للعميل والسواق.
// ٤) «في الطريق» مايتفتحش غير لما الإقرارين يكتملوا.
//   node test/custody-1219.test.js
// ============================================================================
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else { console.log('✓ ' + l); } };
const fs = require('node:fs'); const path = require('node:path');
const R = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const CA = require('../custodyack');
const DRV = R('driver.js'), SRV = R('server.js');

// ---- ١) الموقع: العهدة في التحميل ----
const atLoad = { code: 'OP-CU-1', has_custody: 'نعم', load_arrived_at: '2026-12-19T09:00:00Z' };
const beforeLoad = { code: 'OP-CU-2', has_custody: 'نعم', dwell_json: null, load_arrived_at: null };
ok(CA.arrivedAtLoad(atLoad) === true, 'العربية وصلت التحميل: العهدة مسموحة');
ok(CA.arrivedAtLoad(beforeLoad) === false, 'قبل الوصول للتحميل: العهدة ممنوعة');
ok(CA.arrivedAtLoad({ has_custody: 'نعم', dwell_json: JSON.stringify({ marks: { load_arrived: { at: '2026-12-19T09:00:00Z' } } }) }) === true, 'علامة «وصلت للتحميل» من العطلة بتكفي كإثبات وصول');

// ---- ٢) الإقرار المزدوج ----
const noAck = { code: 'OP-CU-3', has_custody: 'نعم', c_custody: 5000 };
let s = CA.state(noAck);
ok(s.required === true && s.client_ok === false && s.driver_ok === false, 'عهدة موجودة: مفيش إقرار من حد');
ok(CA.bothOk(noAck) === false, 'التحرك مقفول قبل الإقرارين');
ok(CA.missingSide(noAck) === 'الطرفين', 'الناقص: الطرفين');
const clientOnly = Object.assign({}, noAck, { custody_client_ack: JSON.stringify({ at: '2026-12-19T10:00:00Z', by: 'client1' }) });
ok(CA.bothOk(clientOnly) === false && CA.missingSide(clientOnly) === 'السواق', 'العميل أقر لوحده: لسه مقفول والناقص السواق');
const both = Object.assign({}, clientOnly, { custody_driver_ack: JSON.stringify({ at: '2026-12-19T10:05:00Z', by: 'drv1' }) });
ok(CA.bothOk(both) === true && CA.missingSide(both) === '', 'الإقرارين اكتملوا: التحرك مفتوح');
const noCustody = { code: 'OP-CU-4', has_custody: 'لا' };
ok(CA.bothOk(noCustody) === true && CA.state(noCustody).required === false, 'مفيش عهدة على النقلة: مفيش قفل');
ok(CA.state(clientOnly).client.at !== CA.state(both).driver.at, 'لكل إقرار وقته المستقل');

// ---- ٣) التفويض ----
const withDel = Object.assign({}, noAck, { custody_delegations: JSON.stringify([{ side: 'client', name: 'منى من المالية', user: 'mona', at: '2026-12-19T09:30:00Z', active: true }]) });
ok(CA.state(withDel).delegations.length === 1, 'التفويض بيتقرأ من النقلة');
ok(CA.state(withDel).delegations[0].name === 'منى من المالية', 'التفويض بالاسم');

// ---- ٤) القفل على مرحلة «في الطريق» ----
ok(/custodyack'\)\.bothOk/.test(DRV), 'بوابة السواق بتقرأ الإقرارين مع بعض (bothOk)');
// ٢٨ ديسمبر ٢٠٢٦ (محمد، ٧:٤٧م): «إقرار العميل والسواق قبل التحرك يمنع التحرك (مش تحذير)» —
// ده بيقلب أمر-١٩٣/١ (٢٣ ديسمبر) اللي كان warn. الشرط باقي، والناقص بيتسمّى في الرسالة واللوج.
ok(/missingSide\(_caRow\)/.test(DRV), 'الناقص بيتحدد بالطرف (missingSide)');
ok(/policy: 'block'/.test(DRV), 'العهدة الناقصة بتمنع التحرك — block (قرار محمد ٢٨ ديسمبر)');
ok(/custody_ack_block_move/.test(DRV), 'المنع بيتسجل في التدقيق باسم custody_ack_block_move');
ok(/custodyack'\)\.driverAck/.test(DRV), 'تأكيد السواق بقى إقرار استلام واحد');
ok(/require\('\.\/custodyack'\)\.route/.test(SRV), 'مسارات العهدة متوصلة في السيرفر');
const SRC = R('custodyack.js');
ok(/custody_client_ack/.test(SRC) && /custody_driver_ack/.test(SRC) && /custody_delegations/.test(SRC), 'أعمدة الإقرارين والتفويض موجودة');
ok(/portal\/ops/.test(SRC) && /driver\/ops/.test(SRC), 'مسار العميل ومسار السواق للعهدة');
ok(/photo_id/.test(SRC), 'التفويض/الإقرار بيقبل صورة اختيارية');
ok(/OPS_FIN_ROLES/.test(SRC) && /تفويض العميل لازم يكون لحد من إدارة التشغيل أو المالية/.test(SRC), 'تفويض العميل مقصور على التشغيل أو المالية');
ok(/delegate_user/.test(SRC) && /delegate_role/.test(SRC), 'التفويض بيسجل حساب المفوَّض ودوره');
// ٥) التفويض محتاج قبول المفوَّض نفسه (قرار محمد)
ok(/status: 'pending'/.test(SRC), 'التفويض بيتسجل «بانتظار القبول»');
ok(/x\.status === 'accepted'/.test(SRC), 'الإقرار بالتفويض ماينفعش غير بعد القبول');
ok(/custody-delegate-answer/.test(SRC) && /accepted_at = now\(\)/.test(SRC), 'قبول/رفض المفوَّض بيتسجل بوقته');
ok(/لسه بانتظار قبولك/.test(SRC), 'رسالة واضحة للمفوَّض قبل ما يقبل');
ok(/reject_note/.test(SRC), 'الرفض بيتسجل بسببه (اختياري) عشان العميل يختار غيره');
ok(/تفويض عهدة بانتظار قبولك/.test(SRC), 'المفوَّض بيوصله إشعار إن فيه تفويض مستني قبوله');
ok(/المفوَّض رفض التفويض/.test(SRC), 'صاحب النقلة بيوصله إشعار بالقبول أو الرفض');

console.log(fails ? `\nFAILED (${fails})` : '\nALL OK');
process.exit(fails ? 1 : 0);
