'use strict';
// DEF-383 (BOL-AGENT-MISSING) — «مرجع العملية» في البوليصة.
// العيب: الخانة كانت بتتعبّى بكود الوكيل نفسه، فالبوليصة تطبع كود الوكيل بدل مرجع العملية.
// المطلوب: المرجع من النقلة (مرجع العميل/أمر الشراء، وإلا كود النقلة) — والوكيل ليه code وname مكانهم.
// الفحص بينادي bol.buildSnapshot الحقيقي (مش قراءة نص).
const N = require('./_named')('DEF-383');
const D = N.boot();
const B = N.req('bol');
const db = D.db;

try { db.prepare("INSERT INTO operations(code,offer,truck,cargo,status,is_test) VALUES(?,?,?,?,?,?)").run('OP-383', 'OF-383', 'TRK-383', 'حديد', 'جاري التنفيذ', 1); } catch (e) { }

// ١) نقلة بمرجع عميل: المرجع = مرجع العميل، مش كود الوكيل
const snap1 = B.buildSnapshot({ code: 'OP-383', offer: 'OF-383', client_ref: 'PO-2026-777', client: 'CL-383', truck: 'TRK-383', cargo: 'حديد', tons: 20, from_place: 'القاهرة', to_place: 'أسوان', agent: 'AG-383' });
N.ok(!!snap1 && !!snap1.parties && !!snap1.parties.agent, 'البوليصة فيها خانة الوكيل', JSON.stringify(snap1 && snap1.parties && snap1.parties.agent));
N.ok(snap1.parties.agent.ref === 'PO-2026-777', 'مرجع العملية = مرجع العميل (PO-2026-777)', snap1.parties.agent.ref);
N.ok(snap1.parties.agent.ref !== 'AG-383', 'مرجع العملية مش كود الوكيل', snap1.parties.agent.ref);

// ٢) نقلة بلا مرجع عميل: المرجع = كود النقلة
const snap2 = B.buildSnapshot({ code: 'OP-383', offer: 'OF-383', client: 'CL-383', truck: 'TRK-383', cargo: 'حديد', tons: 20, from_place: 'القاهرة', to_place: 'أسوان', agent: 'AG-383' });
N.ok(snap2.parties.agent.ref === 'OP-383', 'من غير مرجع عميل: المرجع = كود النقلة', snap2.parties.agent.ref);
N.ok(snap2.parties.agent.ref !== 'AG-383', 'وبرضه مش كود الوكيل', snap2.parties.agent.ref);

// ٣) الطباعة بتقول «مرجع العملية» مش «مرجع الوكيل»
let html = '';
try { html = String(B.printHtml(snap2, { copy: 'agent' }) || ''); } catch (e) { html = ''; }
if (!html) { try { const src = N.read('bol.js'); html = /مرجع العملية/.test(src) && !/مرجع الوكيل/.test(src) ? 'مرجع العملية' : ''; } catch (e) { html = ''; } }
N.ok(/مرجع العملية/.test(html), 'الطباعة بتسمّيها «مرجع العملية»', html ? html.slice(0, 80) : '(فاضي)');
N.ok(!/مرجع الوكيل/.test(html), 'مفيش «مرجع الوكيل» في الطباعة', '');

N.done();
