'use strict';
// TEST-EDIT-CITES-DECISION: 182 — التيست ده كان بيثبّت رقم «٧» تاريخي (٢٠٢٦-١٢-٢١)، والستة بقى لهم معالج حفظ فعلي:
//   discount_cap · maint_intervals · equip_kinds · equip_check_days · dead_email_domains في f46e985، و lists في c2050f2،
//   و account_password خرج من KNOWN في 5af6883 (مفتاح إعادة تحقق مش إعداد).
//   القاعدة اللي بيمنعها التيست ما اتغيّرتش: أي مفتاح في SETTINGS_NOT_SAVED ⇒ مالوش معالج حفظ. الرقم بقى مش شرط.
// test/uj-set-01.test.cjs — بند UJ-SET-01: مفاتيح معروفة في KNOWN ومش بتتحفظ.
// العيب: PUT /api/settings كان بيرجّع 200 {"ok":true,"changed":false} على مفتاح بلا معالج —
// المستخدم يفتكر إنه اتحفظ. الصح: رفض صريح 400 + صف تدقيق، والمفتاح يتشال من القايمة لما يتعمل له معالج.
const fs = require('node:fs'); const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };
const src = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');

const m = src.match(/const SETTINGS_NOT_SAVED = \[([\s\S]*?)\];/);
ok(!!m, 'قايمة SETTINGS_NOT_SAVED موجودة في server.js');
const keys = m ? (m[1].match(/'([^']+)'/g) || []).map((s) => s.slice(1, -1)) : [];
// القاعدة مش الرقم: القايمة فاضية دلوقتي لأن كل المفاتيح المعروفة بقى لها معالج حفظ.
const HISTORIC = ['discount_cap', 'maint_intervals', 'equip_kinds', 'equip_check_days', 'account_password', 'dead_email_domains', 'lists'];
ok(keys.length === 0, 'قايمة الرفض فاضية — كل المفاتيح التاريخية بقى لها معالج', keys.join(' · '));
ok(!HISTORIC.some((k) => keys.includes(k)), 'مفيش مفتاح تاريخي رجع لقايمة الرفض', keys.join(' · '));

// الرفض قبل أي كتابة: بوابة SETTINGS_NOT_SAVED لازم تكون قبل أول setSetting في نفس المسار
const routeAt = src.indexOf('const SETTINGS_NOT_SAVED');
const guardAt = src.indexOf('settings_not_saved', routeAt);
const writeAt = src.indexOf('setSetting', routeAt) >= 0 ? src.indexOf('setSetting', routeAt) : src.indexOf('INSERT OR REPLACE INTO settings', routeAt);
ok(guardAt > routeAt, 'في بوابة بترفض المفاتيح دي');
ok(writeAt > guardAt, 'البوابة بترفض قبل أي كتابة (مفيش نص حفظ ثم رفض)', `guard=${guardAt} write=${writeAt}`);

// الرفض صريح: 400 + رسالة عربية بتقول «مش بيتحفظ» + صف تدقيق
const g = src.slice(guardAt - 600, guardAt + 400);
ok(/bad\(/.test(g) && /مش بيتحفظ/.test(g), 'الرفض برسالة صريحة «الإعداد ده مش بيتحفظ لسه»', '');
// TEST-EDIT-CITES-DECISION: 182 + الكوميت 0eabf39 (2026-12-22) اللي ضاف بوابة «مفتاح إعداد غير معروف» في نفس المسار
//   وزحزحت نداء التدقيق. النافذة كانت ٤٠٠٠ حرف؛
//   نداء التدقيق لمسافة ٤٨١٣. النداء موجود زي ما هو — وسّعنا النافذة بدل ما نغيّر الشرط.
ok(/audit\([^)]*settings_not_saved/.test(src.slice(routeAt, routeAt + 12000)), 'كل رفض بيتسجل في التدقيق (settings_not_saved)', '');

// المفاتيح اللي اتصلحت (١٣) لازم يكون لها معالج فعلي — مش في قايمة الرفض
function hasHandler(k) {
  if (src.includes("'" + k + "' in b") || src.includes('"' + k + '" in b')) return true;
  const re = /for \(const (k|_k) of \[([^\]]*)\]\)/g; let mm;
  while ((mm = re.exec(src))) { const v = mm[1]; if (mm[2].includes("'" + k + "'") && src.slice(mm.index, mm.index + 400).includes(v + ' in b')) return true; }
  return false;
}
const FIXED = ['docs_gate_enforce', 'price_confirm_enforce', 'data_confirm_enforce', 'sos_escalate1_seconds', 'sos_escalate2_seconds', 'custody_client_ack_mode', 'custody_client_ack_signer', 'custody_client_ack_gate', 'custody_client_ack_decided', 'insure_policy_gate', 'pi_insurer', 'pi_policy_no', 'pi_exp'];
const missing = FIXED.filter((k) => !hasHandler(k));
ok(missing.length === 0, 'الـ١٣ مفتاح اللي اتعمل لهم معالج فعلاً ليهم معالج', missing.join(' · '));
ok(FIXED.every((k) => !keys.includes(k)), 'مفيش مفتاح منهم لسه في قايمة الرفض', '');

// ومفيش مفتاح في KNOWN بيرجع «نجاح» من غير حفظ: التيست اللي بيحرس ده موجود وبيتشغّل
ok(fs.existsSync(path.join(__dirname, 'settings-handlers.test.js')), 'تيست settings-handlers.test.js موجود (بيتشغّل في CI)');

console.log('\n' + pass + ' pass · ' + fail + ' fail');
process.exit(fail ? 1 : 0);
