// CLIENT-TRANSPORT-PLAN-ENTITY — خطة النقل كيان: الكمية/نوع العربية/المقاول/المواعيد/جدول السداد
const { boot, base } = require("./_cpboot");
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log("ok " + l); } else { fail++; console.log("FAIL " + l + (x !== undefined ? " — " + String(x).slice(0, 140) : "")); } };
const rej = (fn, l) => { try { fn(); fail++; console.log("FAIL " + l + " — مفيش رفض"); } catch (e) { pass++; console.log("ok " + l + " (" + e.message + ")"); } };
const { cp } = boot();
const p = cp.create("C1", base, "client1");
const v = cp.view(p);
ok(v.total_qty === 50, "١) الكمية الإجمالية متخزنة", v.total_qty);
ok(v.qty_unit === "نقلة", "٢) وحدة الكمية", v.qty_unit);
ok(v.truck_type === "تريلا فرش", "٣) نوع العربية", v.truck_type);
ok(v.contractor === "K1", "٤) المقاول", v.contractor);
ok(!!v.start_date && !!v.end_date, "٥) الجدول الزمني (بداية ونهاية)", v.start_date + "→" + v.end_date);
ok(v.schedule.length === 1 && v.schedule[0].amount === 210000 && v.schedule[0].method === "تحويل بنكي" && !!v.schedule[0].due_date, "٦) جدول السداد بتاريخ ومبلغ وطريقة", JSON.stringify(v.schedule[0] || {}));
ok(v.total_value === 210000, "٧) قيمة الخطة = كمية × سعر", v.total_value);
rej(() => cp.create("C1", Object.assign({}, base, { schedule: [{ due_date: "2027-01-15", amount: 100000, method: "نقدي" }] }), "c"), "٨) مجموع جدول ≠ قيمة الخطة مرفوض");
rej(() => cp.create("C1", Object.assign({}, base, { truck_type: "" }), "c"), "٩) نوع العربية إجباري");
console.log("\nCLIENT-TRANSPORT-PLAN-ENTITY: " + pass + " ok / " + fail + " fail");
process.exit(fail ? 1 : 0);
