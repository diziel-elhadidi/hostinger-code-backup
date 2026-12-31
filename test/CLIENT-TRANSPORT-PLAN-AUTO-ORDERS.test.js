// CLIENT-TRANSPORT-PLAN-AUTO-ORDERS — توليد طلبات من الخطة بالسعر المتفق عليه
const { boot, active } = require("./_cpboot");
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log("ok " + l); } else { fail++; console.log("FAIL " + l + (x !== undefined ? " — " + String(x).slice(0, 140) : "")); } };
const rej = (fn, l) => { try { fn(); fail++; console.log("FAIL " + l + " — مفيش رفض"); } catch (e) { pass++; console.log("ok " + l + " (" + e.message + ")"); } };
const { cp } = boot();
const p = active(cp);
cp.generate("C1", p.id, { count: 3, date: "2027-02-01" }, "ops1");
const ords = cp.ordersOf(p.id);
ok(ords.length === 3, "١) ٣ طلبات اتولدوا من الخطة", ords.length);
ok(ords.every(o => o.price === 4200), "٢) كل طلب بسعر الخطة المتفق (٤٢٠٠)", JSON.stringify(ords.map(o => o.price)));
ok(ords.every(o => o.cur === (p.cur || ords[0].cur)), "٣) نفس عملة الخطة", ords[0] && ords[0].cur);
rej(() => cp.generate("C1", p.id, { count: 1, price: 3000 }, "ops1"), "٤) توليد بسعر مختلف مرفوض");
console.log("\nCLIENT-TRANSPORT-PLAN-AUTO-ORDERS: " + pass + " ok / " + fail + " fail");
process.exit(fail ? 1 : 0);
