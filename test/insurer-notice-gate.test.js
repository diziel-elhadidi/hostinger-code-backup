'use strict';
// test/insurer-notice-gate.test.js — DEF-044 · INSURER-NOTICE-GATE (٣١ ديسمبر ٢٠٢٦)
// البند: مفيش بوابة إخطار شركة التأمين — شحنة عليها تأمين بتطلع بوليصة من غير ما الشركة تعرف.
// اللي بنثبته: (١) الشحنة المؤمّنة من غير إخطار = مرفوضة بسبب واضح، (٢) بعد الإخطار = تعدي،
// (٣) شحنة من غير تأمين = مفيش شرط، (٤) الإخطار ناقص البيانات = مرفوض، (٥) الإخطار بيسجل تدقيق.
const H = require('./_evharness').boot('insnotice');
const D = H.D;
const IN = require('../insnotice');
let pass = 0, fail = 0;
const t = (l, f) => { try { f(); console.log('✓ ' + l); pass++; } catch (e) { console.log('✗ ' + l + ' — ' + e.message); fail++; } };
IN.ensure();
D.setSetting('insurance_premium', 'on', 'test');   // وحدة التأمين مفعّلة — البوابة مالهاش موضوع وهي مطفية
H.ins('operations', { code: 'OP-INS1', status: 'جاري التنفيذ', ins_price: 500, ins_company: 'شركة تأمين تجريبية', cargo_value: 100000, c_cur: 'EGP', created_at: D.now() });
H.ins('operations', { code: 'OP-INS3', status: 'جاري التنفيذ', ins_price: 700, ins_company: 'شركة تأمين تجريبية', cargo_value: null, c_cur: 'EGP', created_at: D.now() });
H.ins('operations', { code: 'OP-INS2', status: 'جاري التنفيذ', ins_price: 0, created_at: D.now() });

t('شحنة مؤمّنة من غير إخطار = مرفوضة بسبب واضح', () => {
  const r = IN.check('OP-INS1');
  if (r.ok !== false || r.code !== 'INSURER_NOTICE_REQUIRED') throw new Error(JSON.stringify(r));
  if (!/تأمين/.test(r.why)) throw new Error('الرسالة مش بتشرح السبب: ' + r.why);
});
t('شحنة من غير تأمين = مفيش شرط', () => { const r = IN.check('OP-INS2'); if (!r.ok || r.skipped !== 'no_insurance') throw new Error(JSON.stringify(r)); });
t('DEF-266: شحنة مؤمّنة بقيمة بضاعة ناقصة = مرفوضة برسالة واضحة', () => {
  const r = IN.check('OP-INS3');
  if (r.ok !== false || r.code !== 'CARGO_VALUE_REQUIRED') throw new Error(JSON.stringify(r));
  if (!/قيمة البضاعة/.test(r.why)) throw new Error('الرسالة مش بتشرح السبب: ' + r.why);
});
t('DEF-266: قايمة التأمينات بتوري الناقص والمعلن', () => {
  const rows = IN.declaredList(0);
  const a = rows.find((x) => x.code === 'OP-INS1'), b = rows.find((x) => x.code === 'OP-INS3');
  if (!a || !b) throw new Error('القايمة ناقصة صفوف: ' + JSON.stringify(rows.map((x) => x.code)));
  if (!a.declared || a.missing) throw new Error('OP-INS1 المفروض معلنة: ' + JSON.stringify(a));
  if (b.declared || !b.missing) throw new Error('OP-INS3 المفروض ناقصة: ' + JSON.stringify(b));
});
t('إخطار بدون رقم وثيقة = مرفوض', () => { try { IN.notice('OP-INS1', { username: 'ops1' }, { insurer: 'شركة تأمين تجريبية', note: 'إخطار رحلة' }); throw new Error('عدّى'); } catch (e) { if (!/وثيقة/.test(e.message)) throw e; } });
t('إخطار بدون ملاحظة = مرفوض', () => { try { IN.notice('OP-INS1', { username: 'ops1' }, { policy_no: 'POL-1', note: 'خ' }); throw new Error('عدّى'); } catch (e) { if (!/ملاحظة/.test(e.message)) throw e; } });
t('إخطار كامل = يتسجل وبوابة الإصدار تفتح', () => {
  const n = IN.notice('OP-INS1', { username: 'ops1' }, { policy_no: 'POL-1', note: 'إخطار رحلة OP-INS1' });
  if (!n.ok || n.status !== 'مُخطَر') throw new Error(JSON.stringify(n));
  const r = IN.check('OP-INS1'); if (!r.ok) throw new Error(JSON.stringify(r));
});
t('الإخطار بيسجل تدقيق بمين وامتى', () => {
  const a = D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='insurer_notice' AND code=?").get('OP-INS1');
  if (!(a && +a.c > 0)) throw new Error('مفيش سطر تدقيق');
});
t('الإخطار محفوظ ببياناته (شركة · وثيقة · ملاحظة)', () => {
  const r = IN.latest('OP-INS1');
  if (!r || r.policy_no !== 'POL-1' || r.insurer !== 'شركة تأمين تجريبية') throw new Error(JSON.stringify(r));
});
t('وحدة التأمين مطفية = مفيش شرط حتى لو فيه ins_price محسوب', () => {
  D.setSetting('insurance_premium', 'off', 'test');
  const r = IN.check('OP-INS1');
  if (!r.ok || r.skipped !== 'no_insurance') throw new Error('البوابة لسه شغالة والوحدة مطفية: ' + JSON.stringify(r));
  D.setSetting('insurance_premium', 'on', 'test');
  if (!IN.check('OP-INS1').ok) throw new Error('البوابة مفتحتش تاني بعد ما الوحدة رجعت on');
});
console.log('\nالنتيجة: نجح ' + pass + ' · فشل ' + fail);
process.exit(fail ? 1 : 0);
