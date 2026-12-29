'use strict';
// AXLELOAD-BLOCK (٣٠ ديسمبر ٢٠٢٦ — قرار محمد: «حمولة زايدة مخالفة مرورية — البوابة تمنع»):
//   وضع block لازم يمنع فعلاً. قبل كده العربية اللي من غير تكوين محاور كان حدها افتراضي/مشتق،
//   والكود كان بيحوّل المنع لـ«تحذير» ويسيب الحمولة تتحفظ — ٤٥ طن تدخل بـ٢٠٠ من غير أي صف تحذير.
const N = require('./_named')('AXLELOAD-BLOCK');
const D = N.boot();
const AX = N.req('axleload');
const WG = N.req('warngate');

const setMode = (m) => { D.db.prepare("INSERT INTO settings(k,v) VALUES('axleload_gate_mode',?) ON CONFLICT(k) DO UPDATE SET v=excluded.v").run(m); try { D.bump(); } catch (e) {} };
const setSetting = (k, v) => { D.db.prepare("INSERT INTO settings(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v").run(k, String(v)); try { D.bump(); } catch (e) {} };
const warnRows = () => { try { return D.db.prepare('SELECT count(*) c FROM dz_axleload_warn').get().c; } catch (e) { return 0; } };
const bad = (m) => Object.assign(new Error(m), { status: 400 });

// عربية من غير تكوين محاور (حد افتراضي) + عربية ٢ محور (حد مشتق)
D.db.prepare("INSERT INTO trucks(code,head_plate,is_test) VALUES('T-NOCFG','ط ن ١','0')").run();
D.db.prepare("INSERT INTO trucks(code,head_plate,is_test,axles,empty_kg,gross_kg) VALUES('T-2AX','ط ن ٢','0',2,8000,20000)").run();
setSetting('axle_default_limit_ton', 40);

// ١) block + عربية بحد افتراضي + ٤٥ طن → منع (كانت بتتحفظ)
setMode('block');
let err = null;
try { AX.gateOp({ code: 'OP-45', truck: 'T-NOCFG', tons: 45 }, { username: 'qa' }, bad, {}); } catch (e) { err = e; }
N.ok(!!err && err.status === 400, '١) وضع block: ٤٥ طن على عربية بحد افتراضي = منع (مش ٢٠٠)', err ? err.message.slice(0, 60) : 'عدّت!');
N.ok(!!err && /الحد/.test(err.message) && /طن/.test(err.message), '٢) رسالة المنع بتقول الوزن والحد (المستخدم يفهم ليه اترفض)', err && err.message.slice(0, 50));

// ٣) نفس الحمولة في وضع warn → بتتحفظ بس بيتسجل صف في dz_axleload_warn
setMode('warn');
const before = warnRows();
let err2 = null, res2 = null;
try { res2 = AX.gateOp({ code: 'OP-45', truck: 'T-NOCFG', tons: 45 }, { username: 'qa' }, bad, { warn: true }); } catch (e) { err2 = e; }
N.ok(!err2 && res2 && res2.would_block === true, '٣) وضع warn: بتعدي ومعلّمة would_block', err2 ? err2.message.slice(0, 40) : JSON.stringify(res2 && res2.would_block));
N.ok(warnRows() > before, '٤) وضع warn: الصف اتسجل في dz_axleload_warn', warnRows() - before);

// ٥) وضع off → مفيش منع (البوابة مش شغالة)
setMode('off');
let err3 = null;
try { AX.gateOp({ code: 'OP-45', truck: 'T-NOCFG', tons: 45 }, { username: 'qa' }, bad, {}); } catch (e) { err3 = e; }
N.ok(!err3, '٥) وضع off: مفيش منع', err3 ? err3.message.slice(0, 40) : 'ok');

// ٦) عربية بتكوين محاور + ٤٥ طن في block → منع برضه
setMode('block');
let err4 = null;
try { AX.gateOp({ code: 'OP-45', truck: 'T-2AX', tons: 45 }, { username: 'qa' }, bad, {}); } catch (e) { err4 = e; }
N.ok(!!err4, '٦) عربية بحد مشتق (٢ محور) + ٤٥ طن في block = منع', err4 ? 'منع' : 'عدّت!');

// ٧) الحمولة القانونية بتعدي عادي (البوابة مش بتوقف كل حاجة)
setMode('block');
let err5 = null, res5 = null;
try { res5 = AX.gateOp({ code: 'OP-OK', truck: 'T-2AX', tons: 12 }, { username: 'qa' }, bad, {}); } catch (e) { err5 = e; }
N.ok(!err5 && res5 && res5.band !== 'block', '٧) حمولة قانونية (١٢ طن) بتعدي', err5 ? err5.message.slice(0, 40) : (res5 && res5.band));

N.done();
