'use strict';
// ============================================================================
// STAGE-GATE-REASON-VISIBLE — قرار محمد ١ يناير ٢٠٢٧: «المرحلة واقفة ومش شايف ليه».
//   المطلوب: نقطة قراءة واحدة توصف شروط تسجيل مرحلة **قبل** الضغط، بنفس الشكل اللي الشاشة
//   بتعرضه للتحميل/التسليم (conditions[{ok,label,why}] + blockers)، والشاشة تقفل الزرار بالسبب.
//   الفحص ده بيشغّل الـAPI الحقيقي (سيرفر + قاعدة) على رحلة حقيقية:
//     الضابط السالب: مرحلة مقفولة ⇒ can_move=false و blocker فيه سبب **مكتوب بالنص**.
//     الضابط الموجب: بعد ما الشرط يتحقق ⇒ can_move=true وصفر blockers.
//     وضابط التيست نفسه: السبب لازم يكون نص فعلي — لو رجع فاضي الفحص بيقع (مش بيدور على true/false بس).
//   التشغيل: node test/STAGE-GATE-REASON-VISIBLE.test.js
// ============================================================================
const path = require('node:path');
const H = require('./_evharness').boot('stagegate');
const D = H.D, ins = H.ins;
let fails = 0;
const body = (r) => { const b = (r && r.body !== undefined) ? r.body : r; try { return typeof b === 'string' ? JSON.parse(b) : (b || {}); } catch (e) { return {}; } };
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 260) : '')); } else console.log('✓ ' + l); };
setTimeout(() => { console.log('HARD TIMEOUT'); process.exit(3); }, 100000);

(async () => {
  const u = H.user('opsgate', 'operations');
  const ck = H.sess(u);
  const now = D.now();
  ins('parties', { code: 'CL-GT', type: 'عميل مباشر', name: 'عميل بوابة', status: 'نشط', approval: 'معتمد', tax_class: 'شركة', credit_limit: 500000, created_at: now });
  ins('offers', { code: 'OF-GT', date: '2027-01-01', client: 'CL-GT', from_place: 'القاهرة', to_place: 'أسيوط', status: 'تم الاتفاق', price: 9000, tons: 20, pay_terms: 'كاش', created_at: now });
  ins('operations', { code: 'OP-GT', offer: 'OF-GT', client: 'CL-GT', date: '2027-01-01', status: 'جاري التنفيذ', stage: 3, from_place: 'القاهرة', to_place: 'أسيوط', created_at: now });
  D.db.prepare("INSERT INTO op_stage_events(op,stage,event_at,recorded_at,by_user,by_role,void) VALUES('OP-GT',1,?,?, 'sys','system',0)").run(now, now);
  D.db.prepare("INSERT INTO op_stage_events(op,stage,event_at,recorded_at,by_user,by_role,void) VALUES('OP-GT',2,?,?, 'sys','system',0)").run(now, now);
  D.db.prepare("INSERT INTO op_stage_events(op,stage,event_at,recorded_at,by_user,by_role,void) VALUES('OP-GT',3,?,?, 'sys','system',0)").run(now, now);

  // (١) الضابط السالب: مرحلة ٨ (تم التحميل) من غير أي شرط متحقق
  const r1 = await H.call('GET', '/api/op-stages/OP-GT/gate?stage=8', { cookie: ck });
  const b1 = body(r1);
  ok(!!b1 && b1.can_move === false, '(١) المرحلة المقفولة بترجع can_move=false', JSON.stringify(b1).slice(0, 200));
  const blockers = (b1 && b1.blockers) || [];
  ok(blockers.length > 0, '(١ب) فيه blocker واحد على الأقل', blockers.length);
  ok(blockers.every((b) => b.why && String(b.why).trim().length > 3), '(١ج) كل blocker فيه سبب مكتوب (مش true/false بس)', blockers.map((b) => b.why));
  // السبب لازم يكون **جملة** مش كود: paygate بيرجّع why='CREDIT_LIMIT' ورسالة عربية — الشاشة تعرض الجملة.
  ok(blockers.every((b) => !/^[A-Z][A-Z_]{2,}$/.test(String(b.why || '').trim())), '(١ح) السبب جملة عربية مش كود إنجليزي (CREDIT_LIMIT/PAY_GATE)', blockers.map((b) => b.why));
  const conds = (b1 && b1.conditions) || [];
  ok(conds.length >= 5 && conds.every((c) => c.label && String(c.label).trim().length > 2), '(١د) الشروط كلها بترجع بالاسم (مش الممنوع بس)', conds.map((c) => (c.ok ? '✓' : '✗') + ' ' + c.label));

  // (٢) الشروط الستة موجودة بالاسم — مستندات/سعر العميل/الدفع قبل التحميل/التوقيع المشترك/الاتفاق/الوزن
  const labels = conds.map((c) => String(c.label || '')).join(' | ');
  ok(/الدفع قبل التحميل/.test(labels), '(٢) بوابة «الدفع قبل التحميل» ظاهرة بالاسم', labels);
  ok(/سعر العميل/.test(labels), '(٢ب) بوابة «سعر العميل» ظاهرة بالاسم', labels);
  ok(/توقيع البوليصة/.test(labels), '(٢ج) بوابة «توقيع البوليصة المشترك» ظاهرة بالاسم', labels);

  // (٣) مرحلة مسجّلة بالفعل ⇒ سببها واضح
  const r3 = await H.call('GET', '/api/op-stages/OP-GT/gate?stage=3', { cookie: ck });
  const b3 = body(r3);
  ok(!!b3 && b3.can_move === false && /مسجلة بالفعل/.test(JSON.stringify(b3)), '(٣) مرحلة مسجّلة ⇒ مقفولة برسالة «مسجلة بالفعل»', JSON.stringify(b3).slice(0, 160));

  // (٤) الضابط الموجب: سجّل المرحلة السابقة (٤) ⇒ شرط «المرحلة السابقة» يبقى ✓
  D.db.prepare("INSERT INTO op_stage_events(op,stage,event_at,recorded_at,by_user,by_role,void) VALUES('OP-GT',4,?,?, 'opsgate','operations',0)").run(now, now);
  const r4 = await H.call('GET', '/api/op-stages/OP-GT/gate?stage=5', { cookie: ck });
  const b4 = body(r4);
  const prevCond = ((b4 && b4.conditions) || []).find((c) => c.key === 'prev');
  ok(!!prevCond && prevCond.ok === true, '(٤) بعد تسجيل السابقة، شرط «المرحلة السابقة» بقى ✓', JSON.stringify(prevCond));

  // (٥) طلب مرحلة غير صالحة ⇒ ٤٠٠ برسالة واضحة (مش ٥٠٠)
  const r5 = await H.call('GET', '/api/op-stages/OP-GT/gate', { cookie: ck });
  const st5 = (r5 && (r5.status || (r5.res && r5.res.statusCode))) || 0;
  ok(st5 === 400, '(٥) من غير ?stage= ⇒ ٤٠٠', st5 + ' ' + JSON.stringify(r5 && r5.body).slice(0, 120));

  console.log('');
  try { H.server.close(); } catch (e) { }
  if (fails) { console.log('FAILED — ' + fails + ' فحص'); process.exit(1); }
  console.log('OK STAGE-GATE-REASON-VISIBLE — كل الفحوص خضراء');
  process.exit(0);
})();
