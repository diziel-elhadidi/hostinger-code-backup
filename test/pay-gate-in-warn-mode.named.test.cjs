'use strict';
// PAY-GATE-IN-WARN-MODE: من غير أي إعداد، بوابتا الصرف قبل التحميل والتحرك لازم «منع» مش «تحذير».
const N = require('./_named')('PAY-GATE-IN-WARN-MODE');
delete process.env.LOAD_PAY_GATE_MODE; delete process.env.MOVE_PAY_GATE_MODE;
N.boot();
const PG = N.req('paygate');
N.ok(PG.mode() === 'block', 'بوابة التحميل من غير إعداد = block', 'mode=' + PG.mode());
N.ok(typeof PG.moveMode === 'function' && PG.moveMode() === 'block', 'بوابة التحرك من غير إعداد = block', 'moveMode=' + (PG.moveMode ? PG.moveMode() : 'مش موجودة'));
N.done();
