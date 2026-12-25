'use strict';
// ============================================================================
// UJ-LOAD-29 — إثبات بديل للتسليم: كود ٤ أرقام (podpolicy.js).
//   الكود بيتولد في التشغيل، بيتقال للعميل، والسواق بيكتبه في مكان صورة التسليم.
//   node test/uj-load-29-alt-code.test.js
// ============================================================================
const H = require('./_evharness').boot('load29');
const D = H.D, ins = H.ins, now = D.now();
const PP = require('../podpolicy');

const op = (code, status) => ins('operations', { code, offer: 'OF-29', status, start_date: '2026-12-20', truck: 'TR-29', tons: 10, c_rate: 1000, calc: 'بالنقلة (مبلغ مقطوع)', created_at: now, approval: 'معتمد', is_test: 0 });
const u = { username: 'ops29', role: 'ops', name: 'تشغيل' };

(async () => {
  try { require('../itperms').grant('owner-x', 'ops29', 'settings', 5); } catch (e) { }
  ins('parties', { code: 'CL-29', type: 'عميل مباشر', name: 'عميل الكود', status: 'نشط', approval: 'معتمد', created_at: now, is_test: 0 });
  ins('offers', { code: 'OF-29', date: '2026-12-19', client: 'CL-29', from_place: 'القاهرة', to_place: 'أسيوط', status: 'تم الاتفاق', price: 1000, tons: 10, approval: 'معتمد', created_at: now, is_test: 0 });
  op('OP-29A', 'تم التحميل');
  try { D.bump(); } catch (e) { }

  // ١) توليد الكود: ٤ أرقام، ومش مخزّن صريح
  const r = PP.issueCode(u, 'OP-29A');
  H.ok(r && /^\d{4}$/.test(String(r.code)), 'UJ-LOAD-29: التشغيل بيولّد كود ٤ أرقام', JSON.stringify(r && r.code));
  const row = D.db.prepare('SELECT * FROM pod_codes WHERE op_code=?').get('OP-29A');
  H.ok(row && row.hash && row.hash !== String(r.code) && String(row.hash).length >= 32, 'UJ-LOAD-29: الكود متخزّن مشفّر (hash) مش نص صريح', row && String(row.hash).slice(0, 12));
  H.ok(row && new Date(row.expires_at).getTime() > Date.now(), 'UJ-LOAD-29: الكود له صلاحية (٢٤ ساعة)', row && row.expires_at);

  // ٢) كود غلط: بيترفض وبيتخصم من المحاولات
  let err = null; try { PP.verifyCode(u, 'OP-29A', '0000'); } catch (e) { err = e; }
  H.ok(err && /غير صحيح/.test(err.message), 'UJ-LOAD-29: كود غلط بيترفض برسالة مفهومة', err && err.message);
  const after = D.db.prepare('SELECT attempts FROM pod_codes WHERE op_code=?').get('OP-29A');
  H.ok(Number(after.attempts) === 1, 'UJ-LOAD-29: المحاولة الغلط بتتسجل على الكود', String(after.attempts));

  // ٣) كود صح: بيتسجل كإثبات بديل والكود بيتحرق
  const okv = PP.verifyCode(u, 'OP-29A', r.code);
  H.ok(okv && okv.ok === true && okv.kind === 'code' && okv.alt === true, 'UJ-LOAD-29: الكود الصح بيتسجل كإثبات بديل', JSON.stringify(okv));
  const att = D.db.prepare("SELECT kind FROM attachments WHERE entity='operations' AND ref_code='OP-29A' AND kind=?").get(PP.ALT_CODE);
  H.ok(!!att, 'UJ-LOAD-29: الإثبات متسجل في مستندات النقلة بنوع «كود عميل (بديل)»', JSON.stringify(att));
  const used = D.db.prepare('SELECT used_at FROM pod_codes WHERE op_code=?').get('OP-29A');
  H.ok(!!used.used_at, 'UJ-LOAD-29: الكود اتعلّم «استُخدم» بعد التحقق', used && used.used_at);
  err = null; try { PP.verifyCode(u, 'OP-29A', r.code); } catch (e) { err = e; }
  H.ok(err && /استُخدم/.test(err.message), 'UJ-LOAD-29: نفس الكود مش بيتقبل مرتين', err && err.message);

  // ٤) الكود مش بيتولد لنقلة عليها إثبات بالفعل
  err = null; try { PP.issueCode(u, 'OP-29A'); } catch (e) { err = e; }
  H.ok(err && /عليها إثبات/.test(err.message), 'UJ-LOAD-29: نقلة عليها إثبات مش محتاجة كود', err && err.message);

  // ٥) حد المحاولات: ٥ محاولات وبعدها قفل
  op('OP-29B', 'تم التحميل'); try { D.bump(); } catch (e) { }
  const r2 = PP.issueCode(u, 'OP-29B');
  for (let i = 0; i < 5; i++) { try { PP.verifyCode(u, 'OP-29B', '9999'); } catch (e) { } }
  err = null; try { PP.verifyCode(u, 'OP-29B', r2.code); } catch (e) { err = e; }
  H.ok(err && /محاولات كثيرة/.test(err.message), 'UJ-LOAD-29: بعد ٥ محاولات الكود بيتقفل حتى لو الكود صح', err && err.message);

  // ٦) الكود اليدوي (addAlt) بيرفض أي حاجة مش ٤ أرقام
  op('OP-29C', 'في الطريق'); try { D.bump(); } catch (e) { }
  err = null; try { PP.addAlt(u, 'OP-29C', 'code', '12'); } catch (e) { err = e; }
  H.ok(err && /٤ أرقام/.test(err.message), 'UJ-LOAD-29: كود أقل من ٤ أرقام مرفوض', err && err.message);
  const alt = PP.addAlt(u, 'OP-29C', 'code', '4321');
  H.ok(alt && alt.ok === true, 'UJ-LOAD-29: تسجيل كود ٤ أرقام يدوي مقبول', JSON.stringify(alt));

  // ٧) الكود مش بيتولد قبل التحميل
  op('OP-29D', 'تم التسعير'); try { D.bump(); } catch (e) { }
  err = null; try { PP.issueCode(u, 'OP-29D'); } catch (e) { err = e; }
  H.ok(err && /بعد التحميل/.test(err.message), 'UJ-LOAD-29: مفيش كود قبل التحميل', err && err.message);

  H.done('إثبات بديل بكود ٤ أرقام — توليد · تحقق · محاولات · استخدام واحد · مشفّر');
})().catch((e) => { console.error(e); process.exit(1); });
