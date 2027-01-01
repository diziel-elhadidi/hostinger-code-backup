'use strict';
// GL-FOUR-EYES-BYPASS — gl.js post(): قيد معلّق بلا منشئ مسجّل كان بيسقط من فحص الأربع عيون.
// التيست بينادي gl.post الحقيقي على قاعدة حقيقية.
const DIR = require('./_drill').mk('p03glfour-');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
const H = require('./_evharness').boot('p03glfour');
const D = H.D;
const GL = require('../gl');
GL.ensure();

function mkEntry(createdBy) {
  const id = H.ins('gl_entries', { entry_date: '2025-01-15', memo: 'قيد اختبار أربع عيون', source: 'manual', status: 'pending', period: '2025-01', total: 100, created_by: createdBy, is_test: 0 });
  H.ins('gl_lines', { entry_id: id, seq: 1, account_code: '1100', debit: 100, credit: 0 });
  H.ins('gl_lines', { entry_id: id, seq: 2, account_code: '4100', debit: 0, credit: 100 });
  return id;
}

const idAnon = mkEntry(null);
let e1 = null; try { GL.post(idAnon, { username: 'acc_ghost', role: 'accountant' }); } catch (e) { e1 = e; }
H.ok(!!e1 && e1.status === 403, 'GL-FOUR-EYES-BYPASS: قيد معلّق بلا منشئ مسجّل مرفوض في الترحيل (403)', e1 && e1.message);
H.ok(D.db.prepare('SELECT status FROM gl_entries WHERE id=?').get(idAnon).status === 'pending', 'GL-FOUR-EYES-BYPASS: القيد فضل معلّق — مفيش ترحيل');

const idSelf = mkEntry('acc_self');
let e2 = null; try { GL.post(idSelf, { username: 'acc_self', role: 'accountant' }); } catch (e) { e2 = e; }
H.ok(!!e2 && e2.status === 403 && /أربع عيون/.test(String(e2.message)), 'GL-FOUR-EYES-BYPASS: المنشئ مايعتمدش قيده', e2 && e2.message);

const idOk = mkEntry('acc_maker');
let done = null, e3 = null; try { done = GL.post(idOk, { username: 'acc_checker', role: 'fin_mgr' }); } catch (e) { e3 = e; }
H.ok(!!done && done.status === 'posted', 'GL-FOUR-EYES-BYPASS: مستخدم تاني بيعتمد القيد عادي', e3 ? e3.message : (done && done.status));

H.done();
