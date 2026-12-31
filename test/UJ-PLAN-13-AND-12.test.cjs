'use strict';
// DEF-033 (UJ-PLAN-13) + DEF-034 (UJ-PLAN-12): خطة استُخدمت في طلب ما تتمسحش وما تتعدلش
// من بوابة العميل — الرد لازم ٤٠٩ برسالة، مش ٢٠٠.
const DIR = require('./_drill').mk('plan1312-');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
const H = require('./_evharness').boot('plan1312');
let n = 0, bad = 0;
const ok = (c, m, x) => { n++; if (!c) { bad++; console.log('✗ ' + m + (x !== undefined ? ' :: ' + String(x).slice(0, 220) : '')); } else console.log('✓ ' + m); };

(async () => {
  try {
    H.ins('parties', { code: 'CL-P13', name: 'عميل خطط', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'شركة' });
    // بوابة أوراق العميل (السجل التجاري + البطاقة الضريبية) لازم تعدّي عشان نوصل لحارس الخطة نفسه
    for (const k of ['السجل التجاري', 'البطاقة الضريبية', 'البطاقة الضريبية ', 'سجل تجاري', 'بطاقة الرقم القومي']) {
      try { H.ins('attachments', { entity: 'parties', ref_code: 'CL-P13', kind: k, name: k + '.pdf', stored: 'test/' + k + '.pdf', mime: 'application/pdf', size: 1024, review: 'معتمد' }); } catch (e) { }
    }
    const uid = H.user('plan13-client', 'portal', { party: 'CL-P13' });
    const ck = H.sess(uid);
    // الهارنس مابيبعتش content-length، وportal.js بيقرا الجسم على أساس الهيدر ده — بنبعته زي المتصفح.
    const call = (m, url, body) => {
      const raw = body === undefined ? '' : JSON.stringify(body);
      const headers = raw ? { 'content-length': String(Buffer.byteLength(raw)) } : {};
      return H.call(m, url, { cookie: ck, headers, body });
    };

    const c = await call('POST', '/api/portal/plans', { name: 'خطة أ', from_place: 'القاهرة', to_place: 'أسيوط', tons: 20, frequency: 'مرة واحدة' });
    ok(c.status === 200 && c.json && c.json.id, '١) الخطة اتعملت من البوابة', c.status + ' ' + JSON.stringify(c.json).slice(0, 140));
    const id = c.json && c.json.id;

    const u0 = await call('PUT', '/api/portal/plans/' + id, { name: 'خطة أ (معدلة)', from_place: 'القاهرة', to_place: 'أسيوط', tons: 20, frequency: 'مرة واحدة' });
    ok(u0.status === 200, '٢) خطة مش مستخدمة: التعديل مسموح', u0.status + ' ' + JSON.stringify(u0.json).slice(0, 120));

    const o = await call('POST', '/api/portal/plans/' + id + '/order', {});
    ok(o.status === 200, '٣) الخطة اتحوّلت لطلب', o.status + ' ' + JSON.stringify(o.json).slice(0, 160));
    const uses = H.D.db.prepare('SELECT count(*) c FROM transport_plan_uses WHERE plan_id=?').get(id).c;
    ok(uses >= 1, '٤) الاستخدام متسجّل في transport_plan_uses', uses);

    const u1 = await call('PUT', '/api/portal/plans/' + id, { name: 'تعديل بعد الاستخدام', from_place: 'القاهرة', to_place: 'أسيوط', tons: 20, frequency: 'مرة واحدة' });
    ok(u1.status === 409, '٥) DEF-034: تعديل خطة مستخدمة ⇒ ٤٠٩', u1.status + ' ' + JSON.stringify(u1.json).slice(0, 160));

    const d1 = await call('DELETE', '/api/portal/plans/' + id);
    ok(d1.status === 409, '٦) DEF-033: حذف خطة مستخدمة ⇒ ٤٠٩', d1.status + ' ' + JSON.stringify(d1.json).slice(0, 160));
    ok(H.D.db.prepare('SELECT count(*) c FROM transport_plans WHERE id=?').get(id).c === 1, '٧) الخطة ما اتمسحتش', 1);

    const c2 = await call('POST', '/api/portal/plans', { name: 'خطة ب', from_place: 'القاهرة', to_place: 'طنطا', tons: 10, frequency: 'مرة واحدة' });
    const id2 = c2.json && c2.json.id;
    const d2 = await call('DELETE', '/api/portal/plans/' + id2);
    ok(d2.status === 200, '٨) خطة مش مستخدمة: الحذف مسموح', d2.status + ' ' + JSON.stringify(d2.json).slice(0, 120));
  } catch (e) { bad++; n++; console.log('✗ استثناء: ' + (e && e.message)); }
  try { H.done(null, { pass: n - bad, fail: bad }); } catch (x) { }
  if (bad) process.exitCode = 1;
})();
