'use strict';
// PAYGATE-INDIVIDUAL-ONLY (2701) / BR02-DEPOSIT-INDIVIDUAL-ONLY (2877) — قرار main ١ يناير ٢٠٢٧:
//   الفردي بس بيقف على العربون. الشركة والوكيل بيعدّوا بقبول صريح لشروط الدفع مسجّل باسم اللي قبله ووقته.
//   الافتراضي مقفول: شركة بلا قبول = مفيش تحميل، حتى لو التوثيق ١٠٠٪.
const N = require('./_named')('PAYGATE-INDIVIDUAL-ONLY');
N.boot();
const PG = N.req('paygate');
const ACC = N.req('paytermsaccept');
const D = N.req('db');
// الفئة بتتقرا من ملف الطرف (parties.client_class) — مش من c_class المحسوبة
try { D.db.prepare("INSERT OR REPLACE INTO parties (code, name, type, client_class, status) VALUES ('CL-ORG','شركة نقل','عميل مباشر','شركة','نشط')").run(); } catch (e) {}
try { D.db.prepare("INSERT OR REPLACE INTO parties (code, name, type, client_class, status) VALUES ('CL-IND','عميل فردي','عميل مباشر','فرد','نشط')").run(); } catch (e) {}
const compOf = (party, price) => ({ maps: { ops: new Map([['OP-P', { code: 'OP-P', status: 'تحت التشغيل', client: party, client_price: price || 1000, c_cur: 'EGP' }]]) }, R: { ledger: [] } });
// ١) شركة بلا قبول ⇒ مقفول
let r = PG.checkMove('OP-P', compOf('CL-ORG'));
N.ok(r.ok === false && r.why === 'PAYTERMS_ACCEPT_MISSING', 'شركة بلا قبول شروط دفع ⇒ البوابة مقفولة', JSON.stringify(r).slice(0, 160));
// ٢) فردي بلا قبول ⇒ برضه مقفول (بيقف على العربون)
r = PG.checkMove('OP-P', compOf('CL-IND'));
N.ok(r.ok === false && r.why !== 'PAYTERMS_ACCEPT_MISSING', 'فردي ⇒ بيقف على العربون (مش على قبول الشروط)', JSON.stringify(r).slice(0, 160));
// ٣) تسجيل القبول ⇒ الشركة بتعدّي، والقبول فيه الاسم والوقت
ACC.accept('OP-P', { username: 'j5_ops' }, { accepted_by: 'مالك العربية', note: 'قبل شروط الدفع' });
const row = ACC.get('OP-P');
N.ok(!!row && row.accepted_by === 'مالك العربية', 'القبول متسجل باسم اللي قبله', JSON.stringify(row));
N.ok(!!row && String(row.accepted_at || '').length >= 10, 'القبول فيه وقت التسجيل', row && row.accepted_at);
N.ok(!!row && row.recorded_by === 'j5_ops', 'القبول فيه مين سجّله', row && row.recorded_by);
r = PG.checkMove('OP-P', compOf('CL-ORG'));
N.ok(r.ok === true && r.why === 'PAYTERMS_ACCEPTED', 'شركة بعد القبول ⇒ بتعدّي من غير عربون', JSON.stringify(r).slice(0, 160));
// ٤) القبول بلا اسم = مرفوض (الافتراضي مقفول)
let e = null; try { ACC.accept('OP-P', { username: 'j5_ops' }, { note: 'بدون اسم' }); } catch (x) { e = x; }
N.ok(!!e && Number(e.status) === 400, 'قبول بلا اسم ⇒ ٤٠٠ (مفيش قبول مجهول)', e && (e.status + ' ' + e.code));
N.done();
