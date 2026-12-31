// CLIENT-TRANSPORT-PLAN-QUANTITY-METER — اتنقل كام من الإجمالي
const { boot, active } = require("./_cpboot");
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log("ok " + l); } else { fail++; console.log("FAIL " + l + (x !== undefined ? " — " + String(x).slice(0, 140) : "")); } };
const { cp } = boot();
const p = active(cp);
let m = cp.meter("C1", p.id);
ok(m.total_qty === 50 && m.committed === 0 && m.moved === 0 && m.remaining === 50, "١) عدّاد البداية ٠ من ٥٠", JSON.stringify([m.moved, m.total_qty]));
ok(m.pct === 0, "٢) النسبة ٠٪", m.pct);
cp.generate("C1", p.id, { count: 3, date: "2027-02-01" }, "ops1");
m = cp.meter("C1", p.id);
ok(m.committed === 3 && m.moved === 0 && m.remaining === 47, "٣) بعد ٣ طلبات: ملتزم ٣ · متنقل ٠ · متبقي ٤٧", JSON.stringify([m.committed, m.moved, m.remaining]));
const ord = cp.ordersOf(p.id)[0];
cp.markDelivered("C1", p.id, ord.offer, {}, "ops1");
m = cp.meter("C1", p.id);
ok(m.moved === 1, "٤) تنفيذ طلب ينقل ١ لـ«اتنقل»", m.moved);
ok(Math.abs(m.pct - 2) < 0.2, "٥) النسبة بتتحسب من الإجمالي", m.pct);
console.log("\nCLIENT-TRANSPORT-PLAN-QUANTITY-METER: " + pass + " ok / " + fail + " fail");
process.exit(fail ? 1 : 0);
