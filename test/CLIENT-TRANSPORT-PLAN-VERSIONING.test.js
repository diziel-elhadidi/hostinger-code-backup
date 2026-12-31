// CLIENT-TRANSPORT-PLAN-VERSIONING — تعديل الخطة بإصدار جديد مع حفظ القديم
const { boot, active } = require("./_cpboot");
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log("ok " + l); } else { fail++; console.log("FAIL " + l + (x !== undefined ? " — " + String(x).slice(0, 160) : "")); } };
const rej = (fn, l, code) => { try { fn(); fail++; console.log("FAIL " + l + " — مفيش رفض"); } catch (e) { if (code && e.status !== code) { fail++; console.log("FAIL " + l + " — رفض " + e.status + " مش " + code); } else { pass++; console.log("ok " + l + " (" + e.message + ")"); } } };
const { cp } = boot();
const p = active(cp);
ok(p.version === 1, "١) الخطة بتبدأ إصدار ١", p.version);
rej(() => cp.revise("C1", p.id, { total_qty: 60, schedule: [{ due_date: "2027-01-15", amount: 252000, method: "تحويل بنكي" }] }, "قصير", "client1"), "٢) تعديل من غير سبب واضح مرفوض", 400);
const v2 = cp.revise("C1", p.id, { total_qty: 60, schedule: [{ due_date: "2027-01-15", amount: 252000, method: "تحويل بنكي" }] }, "زيادة الكمية المطلوبة", "client1");
ok(v2.version === 2, "٣) التعديل عمل إصدار ٢", v2.version);
ok(v2.total_qty === 60 && v2.total_value === 252000, "٤) القيم الجديدة اتطبت", JSON.stringify([v2.total_qty, v2.total_value]));
const vers = cp.versionsOf("C1", p.id);
ok(vers.length === 1 && vers[0].version === 1, "٥) الإصدار القديم محفوظ", JSON.stringify(vers.map(v => v.version)));
ok(vers[0].snapshot.plan.total_qty === 50 && vers[0].snapshot.schedule.length === 1, "٦) لقطة القديم فيها الكمية والجدول القديمين", JSON.stringify(vers[0].snapshot.plan.total_qty));
ok(vers[0].reason === "زيادة الكمية المطلوبة", "٧) سبب التعديل متسجل", vers[0].reason);
rej(() => cp.generate("C1", p.id, { count: 1 }, "ops1"), "٨) التوليد مقفول لحد اعتماد الحقول المعدلة", 409);
console.log("\nCLIENT-TRANSPORT-PLAN-VERSIONING: " + pass + " ok / " + fail + " fail");
process.exit(fail ? 1 : 0);
