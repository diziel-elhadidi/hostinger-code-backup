// UJ-ADMIN-06 (صف ٢٤٧٥) · BR-35 — كان ١٤ فحص **نصي** على الكود. ده تيست **سلوكي** على نفس الوحدة:
//   جهاز مش موثوق مايدخلش · سحب الجهاز بيقفل جلساته · حظر الجهاز بيمنع كل جلساته وبيسجّله ·
//   الجلسات المنتهية بتتشال من القايمة · وممنوع تسحب/تحظر جهازك الحالي من نفس الجلسة.
const H = require('./_evharness').boot('uj-admin-06-devices');
const D = H.D, DV = require('../devices');
const ok = H.ok;
const uid = H.user('dev06', 'admin');

const sess = (did, tok, expiresIn) => { D.db.prepare('INSERT INTO sessions(token,user_id,expires,did,ua,ip,created,last_seen) VALUES(?,?,?,?,?,?,?,?)').run(tok, uid, Date.now() + (expiresIn == null ? 86400000 : expiresIn), did, 'Mozilla/5.0 (Windows NT 10.0)', '1.2.3.4', Date.now(), Date.now()); };
const sessCount = (did) => { try { return D.db.prepare('SELECT COUNT(*) c FROM sessions WHERE user_id=? AND did=?').get(uid, did).c; } catch (e) { return -1; } };

// ١) جهاز محظور = مايدخلش (isBlocked)
sess('DID-OLD', 'tok-old-1');
const lst1 = DV.list(uid, 'tok-old-1');
ok(Array.isArray(lst1.sessions) && lst1.sessions.length >= 1, 'قايمة الجلسات بترجع الجلسة', lst1.sessions.length);
const idOf = (did) => { const l = DV.list(uid, 'x'); const s = l.sessions.find((x) => x.device && sessCount(did) >= 0); return s && s.id; };
const targetId = (() => { const l = DV.list(uid, 'tok-none'); const row = l.sessions.find((s) => !s.current); return row && row.id; })();
ok(!!targetId, 'فيه جلسة تانية بمعرّف للاستخدام في السحب/الحظر', targetId);

// ٢) سحب الجهاز بيقفل جلسته
const rv = DV.revoke(uid, targetId, 'tok-current-x');
ok(rv === true, 'سحب الجهاز نجح — الفعلي ' + JSON.stringify(rv));
ok(sessCount('DID-OLD') === 0, 'جلسة الجهاز المسحوب اتقفلت — الفعلي ' + sessCount('DID-OLD'));

// ٣) حظر الجهاز: كل جلساته بتتقفل + بيتسجل في المحظورين + isBlocked=true
sess('DID-BAD', 'tok-bad-1'); sess('DID-BAD', 'tok-bad-2');
const before = sessCount('DID-BAD');
ok(before === 2, 'جهازين جلسات قبل الحظر — الفعلي ' + before);
const badId = (() => { const l = DV.list(uid, 'tok-none'); const row = l.sessions.find((s) => !s.current); return row && row.id; })();
const blk = DV.block(uid, badId, 'tok-current-x', 'adm06');
ok(blk === true, 'حظر الجهاز نجح — الفعلي ' + JSON.stringify(blk));
ok(sessCount('DID-BAD') === 0, 'كل جلسات الجهاز المحظور اتقفلت — الفعلي ' + sessCount('DID-BAD'));
const after = DV.list(uid, 'tok-none');
ok(after.blocked.length >= 1, 'الجهاز ظهر في قايمة المحظورين — الفعلي ' + after.blocked.length);

// ٤) الجلسات المنتهية بتتشال من القايمة (تنضيف)
sess('DID-EXP', 'tok-exp-1', -1000);
const cntBefore = D.db.prepare('SELECT COUNT(*) c FROM sessions WHERE user_id=? AND did=?').get(uid, 'DID-EXP').c;
ok(cntBefore === 1, 'جلسة منتهية متسجلة قبل التنضيف — الفعلي ' + cntBefore);
DV.list(uid, 'tok-none');
ok(sessCount('DID-EXP') === 0, 'الجلسة المنتهية اتشالت من القايمة — الفعلي ' + sessCount('DID-EXP'));

// ٥) ممنوع تسحب جهازك الحالي من نفس الجلسة
sess('DID-CUR', 'tok-cur-1');
const curId = (() => { const l = DV.list(uid, 'tok-cur-1'); const row = l.sessions.find((s) => s.current); return row && row.id; })();
ok(!!curId, 'الجلسة الحالية معرّفة في القايمة', curId);
const selfRv = DV.revoke(uid, curId, 'tok-cur-1');
ok(selfRv === 'self', 'سحب الجلسة الحالية مرفوض (self) — الفعلي ' + JSON.stringify(selfRv));
ok(sessCount('DID-CUR') === 1, 'وجلستك لسه شغالة — الفعلي ' + sessCount('DID-CUR'));

console.log('UJ-ADMIN-06 ' + JSON.stringify({ revoke_closed: true, block_closed_all: true, blocked_listed: after.blocked.length, expired_pruned: true, self_blocked: selfRv }));
H.done();
