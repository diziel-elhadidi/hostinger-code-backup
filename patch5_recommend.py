import io

# ---------- cargo.js: helper ----------
p = "cargo.js"
s = io.open(p, encoding="utf-8").read()


def rep(a, b):
    global s
    assert s.count(a) == 1, "COUNT %d :: %s" % (s.count(a), a[:70])
    s = s.replace(a, b, 1)


rep("const truckMap = () => {",
    "const trucksOf = (code) => { try { return D.db.prepare('SELECT truck FROM cargo_trucks WHERE cargo=?').all(String(code || '')).map(r => r.truck); } catch (e) { return []; } };   // المركبات المطابقة لنوع بضاعة (فاضية = مفيش ربط)\nconst truckMap = () => {")

rep("module.exports = { route, seedIfEmpty, publicCatalog, cargoList, trailerList, mapOf, bodyCode, codeOfBody, bodyNameOf, stdBodyNames, SEED_CARGO, SEED_TRAILERS };",
    "module.exports = { route, seedIfEmpty, publicCatalog, cargoList, trailerList, mapOf, truckMap, trucksOf, bodyCode, codeOfBody, bodyNameOf, stdBodyNames, SEED_CARGO, SEED_TRAILERS };")

io.open(p, "w", encoding="utf-8").write(s)
print("cargo.js patched")

# ---------- recommend.js: vehicle mapping filters trucks, trailer rule is the fallback ----------
p = "recommend.js"
s = io.open(p, encoding="utf-8").read()

rep("  const okTrailers = new Set((CG.mapOf()[cargoCode] || []));",
    "  const okTrailers = new Set((CG.mapOf()[cargoCode] || []));\n"
    "  const okTrucks = CG.trucksOf(cargoCode);   // المركبات المطابقة للنوع: لو متسجلة بتضيّق الاختيار، ولو فاضية نرجع لسلوك المقطورات القديم بالحرف\n"
    "  const byVehicles = okTrucks.length > 0;")

rep("    const typeOk = !!trTypeCode && okTrailers.has(trTypeCode);",
    "    const typeOk = byVehicles ? okTrucks.includes(String(t.type || '').trim()) : (!!trTypeCode && okTrailers.has(trTypeCode));")

rep("    if (why.noType) bits.push(`مفيش مقطورة ${[...okTrailers].map(x => trName[x] || x).join(' أو ')} في الأسطول (${why.noType} شاحنة من نوع تاني)`);",
    "    if (why.noType) bits.push(byVehicles ? `مفيش شاحنة من نوع ${okTrucks.join(' أو ')} في الأسطول (${why.noType} شاحنة من نوع تاني)` : `مفيش مقطورة ${[...okTrailers].map(x => trName[x] || x).join(' أو ')} في الأسطول (${why.noType} شاحنة من نوع تاني)`);")

io.open(p, "w", encoding="utf-8").write(s)
print("recommend.js patched")
