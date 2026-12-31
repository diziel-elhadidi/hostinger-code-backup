'use strict';
// TRIP-STAGE-LOG-EMPTY (٣١ ديسمبر ٢٠٢٦): المرحلة كانت بتتقرا من حالة النقلة (Math.max مع STATUS_STAGE)،
// فنقلة حالتها «تم التسليم» ومالهاش أي حدث مسجّل كانت بتظهر مرحلة ١٣ في التايم لاين — السجل بيكدب.
// الفحص: stageNoOf على نقلة بلا أحداث = المرحلة من السجل بس (١)، والحالة مؤشر (stageIndicatorOf).
const N = require('./_named')('TRIP-STAGE-LOG-EMPTY');
const H = require('./_ujops');
const { D } = H.boot('stagelog');
const SG = require('../stages');
const s = H.seed(D);
D.db.prepare("UPDATE operations SET status='تم التسليم' WHERE code=?").run(s.op);
// الحالة اللي العيب بيحصل فيها: نقلة قديمة اتحولت حالتها ومفيش ليها أي حدث مرحلة مسجّل
D.db.prepare('DELETE FROM op_stage_events WHERE op=?').run(s.op);
D.bump && D.bump();
const op = D.db.prepare('SELECT code,status FROM operations WHERE code=?').get(s.op);
N.ok(!!op && op.status === 'تم التسليم', 'النقلة مزروعة فعلًا وحالتها «تم التسليم»', JSON.stringify(op));
N.ok(SG.view(s.op).length === 0, 'سجل الأحداث فاضي فعلًا (مفيش أحداث)', JSON.stringify(SG.view(s.op)));
N.ok(SG.stageNoOf(op) === SG.NUM.CREATE, 'stageNoOf من السجل بس = ١ (كان ١٣ من الحالة)', SG.stageNoOf(op));
N.ok(SG.stageIndicatorOf(op) === SG.STATUS_STAGE['تم التسليم'], 'stageIndicatorOf لسه بيقول ١٣ كمؤشر حالة', SG.stageIndicatorOf(op));
SG.rec(s.op, 3, { user: 'ops1', role: 'operations', source: 'office' });
// DEF-093 (٣١ ديسمبر ٢٠٢٦): تسجيل حدث على نقلة عليها عربية وسواق بيسجّل **الإسناد (٤)** كمان —
  // «مرحلة الإسناد تُسجَّل أول ما يكون على النقلة مركبة وسائق». فالسجل بيبقى [١، ٣، ٤].
  N.ok(SG.stageNoOf(op) === SG.NUM.ASSIGN, 'بعد تسجيل حدث على نقلة مسندة، stageNoOf = الإسناد (٤)', { got: SG.stageNoOf(op), assign: SG.NUM.ASSIGN });
  N.ok(SG.view(s.op).some((e) => +e.stage === 3), 'والحدث اللي اتسجل (٣) موجود في السجل', SG.view(s.op).map((e) => e.stage));
N.ok(SG.stageIndicatorOf(op) === 13, 'المؤشر فضل ١٣ (الحالة ما اتغيّرتش)', SG.stageIndicatorOf(op));
N.done();
