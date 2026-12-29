// CLIENT-TRANSPORT-PLAN-APPROVAL — مسودة ← معتمدة ← شغالة
const { boot, base } = require("./_cpboot");
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log("ok " + l); } else { fail++; console.log("FAIL " + l + (x !== undefined ? " — " + String(x).slice(0, 140) : "")); } };
const rej = (fn, l, code) => { try { fn(); fail++; console.log("FAIL " + l + " — مفيش رفض"); } catch (e) { if (code && e.status !== code) { fail++; console.log("FAIL " + l + " — رفض " + e.status + " مش " + code); } else { pass++; console.log("ok " + l + " (" + e.message + ")"); } } };
const { cp } = boot();
const p = cp.create("C1", base, "client1");
ok(p.status === "مسودة", "١) الخطة الجديدة مسودة", p.status);
rej(() => cp.start("C1", p.id, "ops1"), "٢) مسودة → شغالة مباشرة مرفوض", 409);
rej(() => cp.approve("C1", p.id, "client", "client1"), "٣) العميل مايعتمدش خطته", 403);
const a = cp.approve("C1", p.id, "staff", "ops1");
ok(a.status === "معتمدة", "٤) الاعتماد → معتمدة", a.status);
rej(() => cp.approve("C1", p.id, "staff", "ops1"), "٥) اعتماد تاني مرفوض", 409);
const s = cp.start("C1", p.id, "ops1");
ok(s.status === "شغالة", "٦) التشغيل → شغالة", s.status);
console.log("\nCLIENT-TRANSPORT-PLAN-APPROVAL: " + pass + " ok / " + fail + " fail");
process.exit(fail ? 1 : 0);
