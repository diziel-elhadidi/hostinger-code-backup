'use strict';
// test/custodyack-swallowed-audit.test.js — CUSTODYACK-SWALLOWED-AUDIT
//
// البند: «إقرار الحيازة بيتبلع من الأوديت».
// العيب: custodyack.js — save() بيكتب التدقيق جوه `try { D.audit(...) } catch (e) {}`،
// فلو الكتابة في سجل التدقيق فشلت، الإقرار بيترجع ٢٠٠ عادي **من غير أي أثر في الأوديت**.
// إقرار عهدة/دفع من غير أثر في السجل = الإقرار مش قابل للإثبات.
//
// الإصلاح: التحديث والتدقيق في معاملة واحدة (D.tx) — لو التدقيق وقع، التحديث بيترجع
// والخطأ بيطلع للمستخدم، فمافيش إقرار بلا سجل.
//
// بيفشل على الكود القديم (بينجح بـ٢٠٠ والصف بيتكتب) وبينجح بعد الإصلاح.
const H = require('./_evharness').boot('custaudit');

// compute مزيّف عشان clientOwns تعرف صاحب النقلة من غير ما نبني دفتر كامل
const compPath = require.resolve('../compute.js');
require.cache[compPath] = { id: compPath, filename: compPath, loaded: true, exports: { computeAll: () => ({ maps: { ops: new Map([['OP-AUD-1', { client: 'CL-AUD' }]]), par: new Map() } }) } };

const D = require('../db');
const CA = require('../custodyack');

H.ins('operations', { code: 'OP-AUD-1', status: 'جاري التنفيذ', has_custody: 'نعم', load_arrived_at: '2026-12-25T08:00:00Z' });

const u = { username: 'cl-aud', name: 'عميل', role: 'portal', party: 'CL-AUD' };

// ١) الوضع الطبيعي: الإقرار بيتسجل في التدقيق
const ok1 = CA.clientAck({ op: 'OP-AUD-1', user: u, ip: '127.0.0.1' });
const row1 = H.db.prepare("SELECT custody_client_ack FROM operations WHERE code='OP-AUD-1'").get() || {};
const aud1 = H.db.prepare("SELECT count(*) n FROM audit WHERE action='custody_client_ack'").get() || { n: 0 };
H.ok(!!ok1 && !!row1.custody_client_ack, '١) الإقرار بيتسجل على النقلة', String(row1.custody_client_ack).slice(0, 60));
H.ok(Number(aud1.n) > 0, '٢) الإقرار له أثر في سجل التدقيق', aud1.n);

// ٢) الوضع اللي البند بيقوله: التدقيق بيقع — الإقرار مايتسجلش خالص
H.db.prepare("UPDATE operations SET custody_client_ack=NULL WHERE code='OP-AUD-1'").run();
const realAudit = D.audit;
D.audit = () => { throw new Error('audit table unavailable'); };
let threw = null;
try { CA.clientAck({ op: 'OP-AUD-1', user: u, ip: '127.0.0.1' }); } catch (e) { threw = e; }
D.audit = realAudit;
const row2 = H.db.prepare("SELECT custody_client_ack FROM operations WHERE code='OP-AUD-1'").get() || {};

H.ok(!!threw, '٣) لو التدقيق وقع، الإقرار مابينجحش بصمت', threw && threw.message);
H.ok(!row2.custody_client_ack, '٤) ومابيتكتبش إقرار من غير سجل تدقيق', String(row2.custody_client_ack).slice(0, 60));

H.done();
