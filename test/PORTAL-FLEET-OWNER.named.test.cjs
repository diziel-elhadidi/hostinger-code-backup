'use strict';
// test/PORTAL-FLEET-OWNER.named.test.cjs — مالك العربية يشوف عربياته من البورتال
//   العيب: /api/portal/fleet كان بيرفضه بـ٤٠٣ «الشاشة لحسابات العملاء».
//   التيست بينادي الراوتر الحقيقي بحساب مالك وحساب عميل وحساب غريب.
const H = require('./_evharness').boot('fleetowner');
const D = require('../db');
const F = require('../fleet');

const call = async (u, path) => {
  const p = String(path).replace(/^\/api\//, '').split('?')[0].split('/');
  const res = {}; let out = null;
  const send = (r, c, o) => { res.code = c; out = o; };
  const mk = (st, m) => Object.assign(new Error(m), { status: st });
  const qs = String(path).includes('?') ? new URLSearchParams(String(path).split('?')[1]) : new URLSearchParams();
  const url = { searchParams: qs };
  try { await F.route({ req: {}, res, url, p, method: 'GET', u, send, readBody: async () => ({}), bad: (x) => mk(400, x), forbid: (x) => mk(403, x), nf: (x) => mk(404, x) }); }
  catch (e) { return { code: e.status || 500, msg: e.message }; }
  return { code: res.code || 200, out };
};

H.ins('parties', { code: 'OW-FL', name: 'مالك العربية', type: 'مالك', status: 'نشط', approval: 'معتمد', phone: '01000000555' });
H.ins('parties', { code: 'CL-FL', name: 'عميل', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', phone: '01000000556' });
H.ins('parties', { code: 'XX-FL', name: 'طرف تاني', type: 'مورد', status: 'نشط', approval: 'معتمد', phone: '01000000557' });
H.ins('trucks', { code: 'TR-FL', head_plate: 'س ص ٥٥٥', status: 'متاحة', approval: 'معتمد', supplier: 'OW-FL' });
H.ins('operations', { code: 'OP-FL', status: 'جاري التنفيذ', start_date: '2026-12-20', truck: 'TR-FL', client: 'CL-FL' });

(async () => {
  const owner = await call({ username: 'ownfl', role: 'portal', party: 'OW-FL' }, '/api/portal/fleet');
  H.ok('PORTAL-FLEET · المالك بيدخل الشاشة', owner.code === 200, owner);
  const trucks = (owner.out && owner.out.trucks) || [];
  const codeOf = (t) => String((t && t.truck && (t.truck.code || t.truck)) || (t && t.code) || '');
  H.ok('PORTAL-FLEET · المالك شايف عربيته', trucks.some((t) => codeOf(t) === 'TR-FL'), trucks.map(codeOf));

  const client = await call({ username: 'clfl', role: 'portal', party: 'CL-FL' }, '/api/portal/fleet');
  H.ok('PORTAL-FLEET · العميل لسه بيدخل على نقلاته', client.code === 200, client);

  const stranger = await call({ username: 'xxfl', role: 'portal', party: 'XX-FL' }, '/api/portal/fleet');
  H.ok('PORTAL-FLEET · طرف مالوش عربيات ولا نقلات ⇒ ٤٠٣', stranger.code === 403, stranger);

  H.done();
})();
