'use strict';
// UJ-PAY-01-3 — إيقاف الخدمة عند التأخر: collect.guard الحقيقية على حالة عميل متأخر.
const DIR = require('./_drill').mk('p03pay013-');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
const H = require('./_evharness').boot('p03pay013');
const D = H.D;
const C = require('../collect');

const st = { today: '2026-12-31', mode: 'block', days: 30, min_amount: 0, clients: [{ party: 'C-P03', client: 'عميل متأخر', overdue: 5000, oldest_days: 40, suspended: true }], totals: {} };
const stOk = { today: '2026-12-31', mode: 'block', days: 30, min_amount: 0, clients: [{ party: 'C-OK', client: 'عميل نضيف', overdue: 0, oldest_days: 0, suspended: false }], totals: {} };

H.ok(C.cfg().service_stop_mode === 'block', 'UJ-PAY-01-3: الوضع الافتراضي «منع»', C.cfg().service_stop_mode);

let e1 = null; try { C.guard('C-P03', { username: 'ops1', role: 'operations' }, {}, () => st); } catch (e) { e1 = e; }
H.ok(!!e1 && e1.code === 'SERVICE_STOP', 'UJ-PAY-01-3: عميل متأخر ٤٠ يوم / ٥٠٠٠ → الخدمة موقوفة', e1 && e1.code);
const okRow = C.guard('C-OK', { username: 'ops1', role: 'operations' }, {}, () => stOk);
H.ok(okRow && okRow.ok === true, 'UJ-PAY-01-3: عميل منتظم بيعدي');

const cur = C.cfg();
const warnCfg = Object.assign({}, cur, { service_stop_mode: 'warn' });
D.setSetting('collect', warnCfg, { username: 'test' });
const r2 = C.guard('C-P03', { username: 'ops1', role: 'operations' }, {}, () => st);
H.ok(!!r2 && r2.ok === true && r2.warn === true, 'UJ-PAY-01-3: في وضع warn بيسجل وبيعدي', JSON.stringify(r2));

D.setSetting('collect', Object.assign({}, cur, { service_stop_mode: 'block' }), { username: 'test' });
const r3 = C.guard('C-P03', { username: 'acc_lead1', role: 'acc_mgr' }, { service_stop_override: 'عميل قديم متفق عليه' }, () => st);
H.ok(!!r3 && r3.override === true, 'UJ-PAY-01-3: مسؤول مالي بسبب مكتوب يفتح الخدمة (override)', JSON.stringify(r3));

H.done();
