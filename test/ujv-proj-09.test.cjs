// ITEM: UJ-PROJ-09
'use strict';
// UJ-PROJ-09 — متابعة مشروع العميل من ديزل: ملخص كل المشاريع مع التقدم والفلوس والمهام
const { named } = require('./ujv-harness.cjs');
const N = named('UJ-PROJ-09');
const D = N.bootDb();
const PA = N.req('projagg');
const K = N.req('compute');
N.ins(D, 'parties', { code: 'CL-P9', name: 'عميل متابعة', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' });
N.ins(D, 'projects', { code: 'PJ-P9A', name: 'مشروع أ', client: 'CL-P9', status: 'نشط' });
N.ins(D, 'projects', { code: 'PJ-P9B', name: 'مشروع ب', client: 'CL-P9', status: 'متوقف' });
N.ins(D, 'projects', { code: 'PJ-P9I', name: 'مشروع داخلي', client: 'CL-P9', status: 'نشط', internal: 'نعم' });
N.ins(D, 'offers', { code: 'OF-P9', client: 'CL-P9', status: 'تم الاتفاق', approval: 'معتمد', project: 'PJ-P9A', date: '2026-12-20', from_place: 'القاهرة', to_place: 'أسيوط', tons: 20, price: 3000, trucks_needed: 1, currency: 'EGP', is_test: 0 });
N.ins(D, 'operations', { code: 'OP-P9', offer: 'OF-P9', client: 'CL-P9', status: 'جاري التنفيذ', c_rate: 3000, qty: 1, calc: 'مقطوع', is_test: 0 });
N.ins(D, 'tasks', { code: 'TK-P9', title: 'مهمة مشروع', project: 'PJ-P9A', status: 'مكتملة' });
const c = K.computeAll();
const all = PA.all(c, { client: 'CL-P9' });
N.ok(all.length === 2, 'المشروع الداخلي مستثنى: ٢ مشاريع للعميل', all.map((x) => x.code));
const a = all.find((x) => x.code === 'PJ-P9A');
N.ok(!!a && a.trips.total === 1 && a.status === 'نشط', 'مشروع أ: نقلة واحدة وحالة نشط', a && a.trips);
N.ok(a.tasks && a.tasks.total === 1 && a.tasks.done === 1 && a.tasks.pct === 100, 'مهام المشروع: ١ مكتملة ١٠٠٪', a.tasks);
const b = all.find((x) => x.code === 'PJ-P9B');
N.ok(!!b && b.trips.total === 0 && b.status === 'متوقف', 'مشروع ب من غير نقلات وحالته متوقف', b && b.status);
const only = PA.all(c, { client: 'CL-P9', only: ['PJ-P9B'] });
N.ok(only.length === 1 && only[0].code === 'PJ-P9B', 'النطاق (only) بيقفل على مشروع واحد', only.map((x) => x.code));
N.done();
