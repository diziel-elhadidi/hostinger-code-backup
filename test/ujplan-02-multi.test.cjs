// ITEM: UJ-PLAN-2
'use strict';
// UJ-PLAN-2 — أكثر من خطة واختيار خطة عند الطلب
// ٣١ ديسمبر ٢٠٢٦ (وكيل فحص P01): عزل بوابة أوراق العميل — الفحص عن تعدد الخطط مش عن مستندات العميل.
{ const _p = require.resolve('../reqquote'); require.cache[_p] = { id: _p, filename: _p, loaded: true, exports: { assertClientDocs() { }, assertClientDocsApproved() { }, clientDocs: () => ({ ok: true, kind: 'شركة', need: [], missing: [], unapproved: [] }), clientClass: () => ({ kind: 'company' }) } }; }
const { boot, ok, finish, PLAN } = require('./ujplan-harness.cjs');
const { p, offers } = boot();

const a = p.create('CL01', PLAN, 'client1');
const b = p.create('CL01', Object.assign({}, PLAN, { to_place: 'طنطا', tons: 10, name: 'خط طنطا' }), 'client1');
const c = p.create('CL01', Object.assign({}, PLAN, { to_place: 'أسيوط', tons: 30 }), 'client1');
ok(p.list('CL01').length === 3, 'تلات خطط في نفس الحساب', String(p.list('CL01').length));
ok(new Set(p.list('CL01').map(x => x.id)).size === 3, 'كل خطة ليها رقم مستقل');

const res = p.order('CL01', b.id, {}, 'client1');
ok(res.ok && res.offer === 'OF1', 'الطلب اتعمل من الخطة المختارة');
ok(offers[0].to_place === 'طنطا' && offers[0].tons === 10, 'الطلب واخد بيانات الخطة المختارة مش غيرها');
ok(p.get('CL01', a.id).locked === false && p.get('CL01', c.id).locked === false, 'باقي الخطط فضلت مفتوحة');
ok(p.order('CL01', c.id, {}, 'client1').ok, 'ينفع يطلب من خطة تانية بعدها');
finish();
