'use strict';
// test/UNLOAD-PERMIT.named.test.cjs — إذن التفريغ مستند مربوط بالنقلة بصلاحيات
//   المطلوب من البند: مستند بالنقلة + مين فتحه · مين وقّعه · امتى.
//   التيست بيمشي على db.js الحقيقي، وبينادي الموديول زي ما الراوتر بينادي.
const H = require('./_evharness').boot('unloadp');
const D = require('../db');
const UP = require('../unloadpermits');
UP.ensure();

const op = 'UP-TRIP-1';
H.ins('operations', { code: op, status: 'جاري التنفيذ', start_date: '2026-12-20', truck: 'TR-UP', driver: 'DR-UP' });

// ١) إذن بلا نقلة ⇒ مرفوض
let e1 = null; try { UP.open('', { by: 'ops1', role: 'operations' }); } catch (e) { e1 = e; }
H.ok('UNLOAD-PERMIT · إذن بلا نقلة ⇒ خطأ', e1 && e1.status === 400, e1 && e1.message);

// ٢) إذن على نقلة مش موجودة ⇒ ٤٠٤
let e2 = null; try { UP.open('NO-SUCH-OP', { by: 'ops1', role: 'operations' }); } catch (e) { e2 = e; }
H.ok('UNLOAD-PERMIT · نقلة مش موجودة ⇒ ٤٠٤', e2 && e2.status === 404, e2 && e2.message);

// ٣) فتح الإذن: مين فتحه وامتى متسجلين
const r3 = UP.open(op, { site_name: 'مخزن المستلم', consignee: 'شركة المستلم', by: 'ops1', role: 'operations' });
const v3 = r3.permit;
H.ok('UNLOAD-PERMIT · الإذن اتفتح ومربوط بالنقلة', v3 && v3.op_code === op && v3.status === 'open', v3 && { code: v3.code, st: v3.status });
H.ok('UNLOAD-PERMIT · مين فتحه وامتى متسجلين', v3.opened_by === 'ops1' && !!v3.opened_at && v3.opened_role === 'operations', v3.trail && v3.trail.opened);
H.ok('UNLOAD-PERMIT · العربية والسواق من النقلة', v3.truck === 'TR-UP' && v3.driver === 'DR-UP', { t: v3.truck, d: v3.driver });

// ٤) فتح تاني على نفس النقلة مايعملش إذن جديد
const r4 = UP.open(op, { by: 'ops1', role: 'operations' });
H.ok('UNLOAD-PERMIT · فتح تاني بيرجع نفس الإذن', r4.existing === true && r4.permit.code === v3.code, r4.permit && r4.permit.code);

// ٥) توقيع بلا اسم ⇒ مرفوض
let e5 = null; try { UP.sign(v3.code, { by: 'ops1' }); } catch (e) { e5 = e; }
H.ok('UNLOAD-PERMIT · توقيع بلا اسم مستلم ⇒ ٤٠٠', e5 && e5.status === 400, e5 && e5.message);

// ٦) التوقيع: مين وقّع وامتى واسم المستلم
const r6 = UP.sign(v3.code, { signer_name: 'أحمد المستلم', signer_phone: '01000000000', by: 'ops1', method: 'في الموقع' });
const v6 = r6.permit;
H.ok('UNLOAD-PERMIT · الإذن اتوقّع', v6.status === 'signed' && v6.signer_name === 'أحمد المستلم', { st: v6.status, n: v6.signer_name });
H.ok('UNLOAD-PERMIT · مين وقّعه وامتى متسجلين', v6.signed_by === 'ops1' && !!v6.signed_at && v6.trail.signed && v6.trail.signed.at, v6.trail && v6.trail.signed);

// ٧) التوقيع مرة واحدة — الموقّع مايتعدّلش
let e7 = null; try { UP.sign(v3.code, { signer_name: 'حد تاني', by: 'ops1' }); } catch (e) { e7 = e; }
H.ok('UNLOAD-PERMIT · توقيع تاني ⇒ ٤٠٩', e7 && e7.status === 409 && e7.code === 'UP_ALREADY_SIGNED', e7 && e7.message);

// ٨) الإلغاء بسبب مكتوب، والصف بيفضل
const r8 = UP.cancel(v3.code, { reason: 'استلم شخص تاني في الموقع', by: 'ops_mgr1' });
H.ok('UNLOAD-PERMIT · الإلغاء بسبب مكتوب', r8.permit.status === 'cancelled' && /شخص تاني/.test(r8.permit.cancel_reason), r8.permit && r8.permit.cancel_reason);
H.ok('UNLOAD-PERMIT · الإذن الملغي بيفضل في السجل', UP.ofOp(op).length === 1 && UP.ofOp(op)[0].code === v3.code, UP.ofOp(op).length);
H.ins('operations', { code: 'UP-TRIP-2', status: 'جاري التنفيذ', start_date: '2026-12-21', truck: 'TR-UP2', driver: 'DR-UP2' });
const p2 = UP.open('UP-TRIP-2', { by: 'ops1', role: 'operations' }).permit;
let e8 = null; try { UP.cancel(p2.code, { reason: 'قصير' }); } catch (e) { e8 = e; }
H.ok('UNLOAD-PERMIT · إلغاء من غير سبب حقيقي ⇒ ٤٠٠', e8 && e8.status === 400, e8 && e8.message);

// ٩) الأثر في سجل التدقيق: فتح · توقيع · إلغاء
const logs = D.db.prepare("SELECT action, username FROM action_log WHERE action LIKE 'unload_permit_%' ORDER BY id").all();
const kinds = new Set(logs.map((x) => x.action));
H.ok('UNLOAD-PERMIT · الأثر في التدقيق (فتح/توقيع/إلغاء)', kinds.has('unload_permit_open') && kinds.has('unload_permit_sign') && kinds.has('unload_permit_cancel'), Array.from(kinds));

// ١٠) الطباعة: A4، صفحة واحدة، وفيها مربع توقيع المستلم وأثر الفتح
const html = UP.printHtml(v3.code) || '';
H.ok('UNLOAD-PERMIT · الطباعة A4 وفيها رقم الإذن', /@page\s*\{\s*size:\s*A4/.test(html) && html.indexOf(v3.code) !== -1);
H.ok('UNLOAD-PERMIT · الطباعة فيها مربع توقيع المستلم', /توقيع المستلم/.test(html) && /فتح الإذن/.test(html));
H.ok('UNLOAD-PERMIT · الطباعة بتورّي إن الإذن ملغي وسببه', /ملغي/.test(html) && /شخص تاني/.test(html));
H.ok('UNLOAD-PERMIT · إذن مش موجود مفيش له طباعة', UP.printHtml('NO-SUCH') === null);

// ١١) الشاشة والراوت موصولين في الواجهة
const fs = require('fs'), path = require('path');
const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
H.ok('UNLOAD-PERMIT · فيه شاشة وموصولة بالراوت', /async function pageUnloadPermits\(main\)/.test(app) && /k === 'unload-permits'\).*pageUnloadPermits/.test(app));
H.ok('UNLOAD-PERMIT · الشاشة في القايمة الجانبية', /\['unload-permits', 'أذون التفريغ'\]/.test(app));
H.ok('UNLOAD-PERMIT · الشاشة بتفتح وبتوقّع وبتطبع من الـAPI', /api\('unload-permits'/.test(app) && /\/sign'/.test(app) && /\/print'/.test(app));

// ١٢) الطباعة بتكتب اسم الشخص مش اسم المستخدم
D.db.prepare("INSERT OR REPLACE INTO users(username,name,role,active,salt,hash,email) VALUES('ops_named','محمود التشغيل','operations',1,'x','y','opn@example.test')").run();
H.ins('operations', { code: 'UP-TRIP-3', status: 'جاري التنفيذ', start_date: '2026-12-22', truck: 'TR-3', driver: 'DR-3' });
const p3 = UP.open('UP-TRIP-3', { by: 'ops_named', role: 'operations' }).permit;
const html3 = UP.printHtml(p3.code) || '';
H.ok('UNLOAD-PERMIT · الطباعة بتكتب اسم الشخص مش اسم المستخدم', html3.indexOf('محمود التشغيل') !== -1 && html3.indexOf('ops_named') === -1, { name: html3.indexOf('محمود التشغيل') !== -1, user: html3.indexOf('ops_named') !== -1 });

// ١٣) زرار الإذن جوه صفحة النقلة
H.ok('UNLOAD-PERMIT · فيه زرار إذن تفريغ جوه صفحة النقلة', /opUnloadPermitBox\(main, openCode\)/.test(app) && /async function opUnloadPermitBox/.test(app));
H.ok('UNLOAD-PERMIT · الزرار بيفتح ويوقّع ويطبع من نفس المكان', /افتح إذن تفريغ/.test(app) && /توقيع المستلم/.test(app));

H.done();
