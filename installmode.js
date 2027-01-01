'use strict';
// installmode.js — UJ-ILM-01: إعداد «طريقة قيود التقسيط» (install_ledger_mode).
//   القرار (محمد، e74b0f86): الافتراضي invoice_on_contract — فاتورة واحدة بالإجمالي وقت التعاقد + قيد لكل سداد.
//   الإعداد ده بيقول لمولّد القيود (اللي في installments/التسعير) إيه اللي يتولّد للخطة **الجديدة**.
//   أي تغيير بيأثر على الخطط الجديدة بس — القيود القديمة اللي اتولدت خلاص ما بتتلمسش.
const D = require('./db');

const MODES = [
  { key: 'invoice_on_contract', ar: 'فاتورة وقت التعاقد + قيد لكل سداد', hint: 'فاتورة واحدة بالإجمالي وقت التعاقد، وبعدها قيد عند كل سداد. (الافتراضي)' },
  { key: 'on_pay', ar: 'قيد عند كل سداد فقط', hint: 'مفيش فاتورة، وقيد عند كل سداد.' },
  { key: 'on_due_and_pay', ar: 'قيد عند الاستحقاق + قيد عند السداد', hint: 'قيد عند كل استحقاق وقيد عند كل سداد.' },
  { key: 'off', ar: 'مفيش أي قيود', hint: 'مفيش أي قيود من الخطط — للطوارئ فقط.' },
];
const KEYS = MODES.map((m) => m.key);
const DEFAULT = 'invoice_on_contract';

const valid = (v) => KEYS.includes(String(v || ''));
function get() { try { const v = (D.getSettings() || {}).install_ledger_mode; return valid(v) ? String(v) : DEFAULT; } catch (e) { return DEFAULT; } }

// العقد اللي مولّد القيود بيقراه: إيه اللي يتولّد للخطة الجديدة
function plan(mode) {
  const m = valid(mode) ? String(mode) : get();
  return { mode: m, invoice_on_contract: m === 'invoice_on_contract', on_pay: m === 'on_pay' || m === 'invoice_on_contract' || m === 'on_due_and_pay', on_due: m === 'on_due_and_pay', off: m === 'off' };
}

function set(mode, user) {
  const m = String(mode || '');
  if (!valid(m)) { const e = new Error('وضع غير معروف. الاختيارات: ' + KEYS.join(' · ')); e.status = 400; throw e; }
  const before = get();
  D.setSetting('install_ledger_mode', m);
  try { D.audit((user && user.username) || 'النظام', 'install_ledger_mode_set', 'settings', 'install_ledger_mode', { before, after: m }); } catch (e) { }
  return { ok: true, before, mode: m, plan: plan(m) };
}

module.exports = { MODES, KEYS, DEFAULT, get, set, plan, valid };
