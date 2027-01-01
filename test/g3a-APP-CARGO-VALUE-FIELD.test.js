'use strict';
// APP-CARGO-VALUE-FIELD — خانة قيمة الشحنة إجبارية في طلب العميل، ومش جوه شرط التأمين.
// يعني: القيمة بتتسجل حتى لو الطلب «غير مؤمن»، والطلب من غيرها بيترفض برسالة واضحة.
const N = require('./_named')('APP-CARGO-VALUE-FIELD');
const H = require('./_evharness').boot('g3a-cargo');
const day = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
(async () => {
  H.ins('parties', { code: 'CD-CV', name: 'عميل القيمة', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', credit_limit: 1000000, client_class: 'شركة' });
  for (const kind of ['السجل التجاري', 'البطاقة الضريبية', 'بطاقة الرقم القومي']) H.ins('attachments', { entity: 'parties', ref_code: 'CD-CV', kind, name: 'a.jpg', mime: 'image/jpeg', size: 10, stored: 'x', created_at: H.D.now(), created_by: 'test', status: 'معتمد' });
  H.D.bump && H.D.bump();
  const ck = H.sess(H.user('cv_client', 'portal', { party: 'CD-CV', perms: JSON.stringify({ owner: true }) }));
  const base = { price_accepted: true, from_place: 'القاهرة', to_place: 'أسيوط', tons: 20, truck_type: 'تريلا', from_lat: 30.04, from_lng: 31.23, to_lat: 27.18, to_lng: 31.18, cargo: 'حديد', ins_type: 'uninsured', deliver_by: day(10), calc: 'بالوزن (طن)', unload_papers: 'توقيع إلكتروني مجاني', unit: 'طن' };
  const post = (extra) => H.call('POST', '/api/portal/requests', { cookie: ck, body: Object.assign({}, base, extra) });
  const withValue = await post({ cargo_value: 850000 });
  N.ok(withValue.status === 200, 'طلب غير مؤمن بقيمة شحنة معلنة: الطلب بيتقبل', withValue.status + ' ' + withValue.body.slice(0, 200));
  const code = withValue.json && withValue.json.code;
  N.ok(!!code, 'الطلب رجع بكود', withValue.body.slice(0, 120));
  // قراءة الصف بعد الإنشاء مش متاحة في هارنس الدريل (اتصال قاعدة مختلف عن اتصال السيرفر — نفس الملاحظة في
  // PORTAL-REQUEST-ROUTE). فبنقيس القاعدة نفسها في الكود + السلوكين فوق: القيمة مابتتمسحش ومابتتحولش لشرط تأمين.
  const SRCP = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'portal.js'), 'utf8');
  N.ok(!/else\s+delete b\.cargo_value\s*;/.test(SRCP), 'مفيش مسح لقيمة الشحنة على الطلب غير المؤمن', 'لسه فيه delete b.cargo_value');
  N.ok(/اكتب القيمة المعلنة للبضاعة — إجبارية على كل طلب/.test(SRCP), 'التحقق من القيمة بره شرط التأمين', 'التحقق لسه جوه فرع insured');
  const noValue = await post({ cargo_value: null, from_place: 'الجيزة' });
  N.ok(noValue.status === 400 && /قيمة/.test(noValue.body), 'طلب من غير قيمة شحنة: يترفض برسالة عن القيمة', noValue.status + ' ' + noValue.body.slice(0, 200));
  N.done();
})();
