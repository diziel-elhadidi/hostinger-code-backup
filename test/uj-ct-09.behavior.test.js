'use strict';
// ============================================================================
// test/uj-ct-09.behavior.test.js — UJ-CT-09
//   «حجز الإشعار بمفتاح UNIQUE قبل الإرسال — مستحيل يتبعت مرتين».
//   الإصلاح `ce2c06ce`: contractexpiry بيحجز صف الإشعار (INSERT OR IGNORE على
//   UNIQUE(kind,ref,due_date)) **قبل** ما يبعت. قبل الإصلاح: بيقرا «هل موجود؟» وبعدين
//   يبعت وبعدين يسجّل ⇒ دورتين في نفس اللحظة بيبعتوا مرتين لنفس العقد.
//   الفحص: نعدّ الإشعارات اللي اتبعتت لما دورة تانية تشتغل **جوه** الإرسال الأول.
// ============================================================================
const H = require('./_evharness').boot('ct09');
const D = H.D;
const CE = require('../contractexpiry');
const NT = require('../notify');

const soon = new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10);
H.ins('parties', { code: 'CL-CT', type: 'عميل مباشر', name: 'عميل عقود', status: 'نشط', approval: 'معتمد', created_at: D.now() });
H.ins('open_contracts', { code: 'OC-1', client: 'CL-CT', start_date: '2026-01-01', end_date: soon, notice_days: 30, status: 'active', created_at: D.now() });
D.bump();
H.user('ct_sales', 'sales'); H.user('ct_admin', 'admin');

let sent = 0, nested = false, nestedOut = null;
const origNotify = NT.notify;
NT.notify = function (ids, n) {
  sent++;
  if (!nested) { nested = true; try { nestedOut = CE.sweep(); } catch (e) { nestedOut = { error: String(e.message) }; } }
  return Array.isArray(ids) ? ids.length : 1;
};

const out = CE.sweep();
NT.notify = origNotify;

const rows = D.db.prepare('SELECT * FROM contract_expiry_notices').all();
H.ok(!!out, '١) الدورة اشتغلت', JSON.stringify(out).slice(0, 80));
H.ok(sent === 1, '٢) ★ الإشعار اتبعت مرة واحدة بس رغم إن دورة تانية اشتغلت في نفس اللحظة', sent);
H.ok(rows.length === 1, '٣) ★ صف إشعار واحد في القاعدة (مفيش تكرار)', rows.length);
H.ok(rows.filter((r) => r.notified_at).length === 1, '٤) الإشعار مسجّل كمُرسل مرة واحدة', rows.filter((r) => r.notified_at).length);

H.done('UJ-CT-09');
