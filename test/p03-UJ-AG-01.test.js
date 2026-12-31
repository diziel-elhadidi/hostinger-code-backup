'use strict';
// UJ-AG-01 — عمود «منه أقساط» في تقرير التقادم: عميل عليه أقساط متأخرة يظهر برقم مستقل عن الفواتير.
const DIR = require('./_drill').mk('p03ag01-');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
const H = require('./_evharness').boot('p03ag01');
const D = H.D;
const K = require('../compute');

// عميل مالوش أي فواتير — عليه أقساط متأخرة بس (الحالة اللي كانت بتتخفي)
H.ins('parties', { code: 'C-P03AG', name: 'عميل أقساط P03', type: 'عميل', active: 1, is_test: 0 });
H.ins('debt_plans', { code: 'P03AG-PLAN', party: 'C-P03AG', total: 1200, count: 2, currency: 'جنيه', start_date: '2026-01-01', status: 'نشط', is_test: 0 });
H.ins('debt_installments', { plan: 'P03AG-PLAN', seq: 1, due_date: '2026-01-15', amount: 600, status: 'متأخر', paid_amount: 0, is_test: 0 });

const ag = K.aging();
H.ok(ag && Array.isArray(ag.rows), 'UJ-AG-01: تقرير التقادم بيرجع صفوف');
const row = ag.rows.find((r) => r.code === 'C-P03AG');
H.ok(!!row, 'UJ-AG-01: عميل عنده أقساط متأخرة بس ظاهر في التقادم', ag.rows.map((r) => r.code).join(','));
H.ok(!!row && Number(row.installments) >= 600, 'UJ-AG-01: عمود «منه أقساط» فيه المبلغ المتأخر', row && row.installments);
H.ok(Number(ag.totals.installments) >= 600, 'UJ-AG-01: إجمالي «منه أقساط» في التقرير بيجمع الرقم', ag.totals.installments);

H.done();
