'use strict';
// WP-13 — مصاريف الطريق (كارتة · بوابات · موازين · نثريات) + مين يتحمل البند + كشف مصاريف النقلة.
//   الفحص بينادي expbearer.js الحقيقي: افتراضي كل بند، تحويل تحمّل بموافقة، وكشف النقلة.
//   node test/wp-13-road-expenses.test.cjs
const N = require('./_named')('WP-13');
const H = require('./_evharness').boot('wp13');
const EB = require('../expbearer');
const D = H.D;
try { EB.ensure ? EB.ensure() : null; } catch (e) { }
H.ins('parties', { code: 'CL-WP13', name: 'عميل', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', is_test: 0 });
H.ins('offers', { code: 'OF-WP13', client: 'CL-WP13', status: 'تم الاتفاق', approval: 'معتمد', from_place: 'القاهرة', to_place: 'أسيوط', is_test: 0 });
H.ins('operations', { code: 'OP-WP13', offer: 'OF-WP13', client: 'CL-WP13', status: 'في الطريق', from_place: 'القاهرة', to_place: 'أسيوط', approval: 'معتمد', is_test: 0, start_date: D.now().slice(0, 10) });
D.bump && D.bump();

// (١) بنود الطريق ليها افتراضي «مين يتحمل»
const cats = ['كارتة الطريق', 'بوابات', 'موازين', 'نثريات'];
const got = cats.map((c) => ({ c: c, b: EB.defaultFor(c) }));
N.ok(got.every((x) => EB.BEARERS.includes(x.b)), 'كل بنود الطريق ليها تحمّل افتراضي معروف', JSON.stringify(got));
const d = EB.defaults() || [];
N.ok(Array.isArray(d) && d.length >= 3 && cats.slice(0, 3).every((c) => d.some((x) => String(x.category) === c)), 'شاشة الافتراضات بترجع بنود الطريق', JSON.stringify((d || []).map((x) => x.category)));

// (٢) مصاريف على النقلة + كشف التحمّل
H.ins('expenses', { code: 'EX-WP1', operation: 'OP-WP13', category: 'كارتة الطريق', amount: 500, date: D.now().slice(0, 10), status: 'معتمد', bearer: EB.defaultFor('كارتة الطريق'), is_test: 0 });
H.ins('expenses', { code: 'EX-WP2', operation: 'OP-WP13', category: 'بوابات', amount: 300, date: D.now().slice(0, 10), status: 'معتمد', bearer: EB.defaultFor('بوابات'), is_test: 0 });
D.bump && D.bump();
const b = EB.burden('OP-WP13') || {};
const totals = b.totals || {};
const sum = Object.values(totals).reduce((a, x) => a + (Number(x.total) || 0), 0);
N.ok(sum === 800, 'كشف النقلة بيجمع مصاريف الطريق (٨٠٠)', JSON.stringify(totals).slice(0, 180));
N.ok(Array.isArray(b.rows) && b.rows.length === 2, 'كل بند ظاهر في الكشف', (b.rows || []).length);

// (٣) تحويل تحمّل بند لطرف تاني — بموافقة، وصفر صرف تلقائي
const u = { id: 1, username: 'ops_wp', role: 'operations' };
const before = D.db.prepare('SELECT COUNT(*) c FROM ledger').get().c;
const req = EB.request(u, 'EX-WP1', EB.BEARERS.find((x) => x !== EB.defaultFor('كارتة الطريق')) || EB.BEARERS[0], 'العميل وافق يتحمل الكارتة', 'OP-WP13') || {};
const trs = EB.transfersOf('EX-WP1') || [];
N.ok(trs.length >= 1, 'طلب تحويل التحمّل اتسجل', JSON.stringify(trs).slice(0, 160));
N.ok(trs.length >= 1 && String(trs[trs.length - 1].status || '').length > 0, 'الطلب ظاهر على المصروف بحالته', JSON.stringify(trs).slice(0, 160));
const after = D.db.prepare('SELECT COUNT(*) c FROM ledger').get().c;
N.ok(after === before, 'صفر صرف تلقائي: مفيش قيد فلوس اتولد من التحويل', before + ' → ' + after);
N.done(null, { pass: 7 });
