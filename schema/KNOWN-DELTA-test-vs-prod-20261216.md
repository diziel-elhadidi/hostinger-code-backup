# الفارق المعروف بين التيست وبرود

تاريخ اللقطة: 2026-12-16 · برود: 399 جدول · التيست: 403 جدول

الملف ده **مش جزء من لقطة برود**. اللي فيه هو الزيادة اللي موجودة على التيست بس، وهي شغل النهاردة — بتيجي مع البناء، مش مع اللقطة. الغرض إن المرحلة ٣ ما تفاجئش بيها.

اتجاه الفرق واحد: التيست فوق برود. **مفيش ولا كائن موجود على برود وناقص من التيست.**

## جداول على التيست بس (4)

### `api_credit_holds`

```sql
CREATE TABLE api_credit_holds (
    offer_id INTEGER PRIMARY KEY, offer TEXT NOT NULL, party TEXT NOT NULL, amount REAL NOT NULL,
    created_at TEXT NOT NULL, hold_expires_at TEXT NOT NULL, released_at TEXT, release_reason TEXT
  );
```

### `bol_signature_history`

```sql
CREATE TABLE bol_signature_history (id INTEGER PRIMARY KEY AUTOINCREMENT, bol_id INTEGER, version INTEGER, role TEXT, signer_name TEXT, method TEXT, signed_at TEXT, driver_code TEXT, replaced_at TEXT, replaced_by TEXT);
```

### `op_missing_docs`

```sql
CREATE TABLE op_missing_docs (id INTEGER PRIMARY KEY AUTOINCREMENT, op TEXT NOT NULL, kind TEXT NOT NULL, stage TEXT, reason TEXT, at TEXT NOT NULL, by TEXT, client_event_id TEXT UNIQUE, resp TEXT, resolved_at TEXT);
```

### `truck_plate_ops`

```sql
CREATE TABLE truck_plate_ops (operator TEXT NOT NULL, plate_key TEXT NOT NULL, truck TEXT NOT NULL, UNIQUE(operator, plate_key));
```

## جداول على برود بس (0)

مفيش.

## أعمدة على التيست بس (4 جدول)

### `installment_schedule`
- `paid_by` TEXT

### `ledger`
- `vat_rate_source` TEXT

### `operations`
- `missing_doc` TEXT
- `missing_doc_kind` TEXT
- `missing_doc_stage` TEXT
- `missing_doc_reason` TEXT
- `missing_doc_at` TEXT
- `missing_doc_by` TEXT

### `trucks`
- `plate_key` TEXT

## فهارس على التيست بس (5)

```sql
CREATE INDEX api_credit_holds_party ON api_credit_holds(party) WHERE released_at IS NULL;
```

```sql
CREATE INDEX op_missing_docs_op ON op_missing_docs(op, kind);
```

```sql
CREATE INDEX truck_plate_ops_truck ON truck_plate_ops(truck);
```

```sql
CREATE UNIQUE INDEX users_email_lower_uq ON users(lower(email)) WHERE email IS NOT NULL AND email <> '';
```

```sql
CREATE UNIQUE INDEX users_username_lower_uq ON users(lower(username));
```

## مشغّلات على التيست بس (3)

### `trg_s14_ad`

```sql
CREATE TRIGGER trg_s14_ad AFTER DELETE ON trucks BEGIN DELETE FROM truck_plate_ops WHERE truck=OLD.code; END;
```

### `trg_s14_ai`

```sql
CREATE TRIGGER trg_s14_ai AFTER INSERT ON trucks BEGIN
  INSERT INTO truck_plate_ops(operator,plate_key,truck) SELECT trim(NEW.supplier),NEW.plate_key,NEW.code WHERE COALESCE(NEW.plate_key,'')<>'' AND trim(COALESCE(NEW.supplier,''))<>'';
  INSERT INTO truck_plate_ops(operator,plate_key,truck) SELECT trim(NEW.owner1),NEW.plate_key,NEW.code WHERE COALESCE(NEW.plate_key,'')<>'' AND trim(COALESCE(NEW.owner1,''))<>'' AND NOT EXISTS (SELECT 1 FROM truck_plate_ops x WHERE x.operator=trim(NEW.owner1) AND x.plate_key=NEW.plate_key AND x.truck=NEW.code);
  INSERT INTO truck_plate_ops(operator,plate_key,truck) SELECT trim(NEW.owner2),NEW.plate_key,NEW.code WHERE COALESCE(NEW.plate_key,'')<>'' AND trim(COALESCE(NEW.owner2,''))<>'' AND NOT EXISTS (SELECT 1 FROM truck_plate_ops x WHERE x.operator=trim(NEW.owner2) AND x.plate_key=NEW.plate_key AND x.truck=NEW.code);
  INSERT INTO truck_plate_ops(operator,plate_key,truck) SELECT '(none)',NEW.plate_key,NEW.code WHERE COALESCE(NEW.plate_key,'')<>'' AND NOT trim(COALESCE(NEW.supplier,''))<>'' AND NOT trim(COALESCE(NEW.owner1,''))<>'' AND NOT trim(COALESCE(NEW.owner2,''))<>'';
END;
```

### `trg_s14_au`

```sql
CREATE TRIGGER trg_s14_au AFTER UPDATE OF code, head_plate, plate_key, supplier, owner1, owner2 ON trucks
  WHEN OLD.code IS NOT NEW.code OR OLD.head_plate IS NOT NEW.head_plate OR OLD.plate_key IS NOT NEW.plate_key OR OLD.supplier IS NOT NEW.supplier OR OLD.owner1 IS NOT NEW.owner1 OR OLD.owner2 IS NOT NEW.owner2
BEGIN
  DELETE FROM truck_plate_ops WHERE truck=OLD.code;
  INSERT INTO truck_plate_ops(operator,plate_key,truck) SELECT trim(NEW.supplier),NEW.plate_key,NEW.code WHERE COALESCE(NEW.plate_key,'')<>'' AND trim(COALESCE(NEW.supplier,''))<>'';
  INSERT INTO truck_plate_ops(operator,plate_key,truck) SELECT trim(NEW.owner1),NEW.plate_key,NEW.code WHERE COALESCE(NEW.plate_key,'')<>'' AND trim(COALESCE(NEW.owner1,''))<>'' AND NOT EXISTS (SELECT 1 FROM truck_plate_ops x WHERE x.operator=trim(NEW.owner1) AND x.plate_key=NEW.plate_key AND x.truck=NEW.code);
  INSERT INTO truck_plate_ops(operator,plate_key,truck) SELECT trim(NEW.owner2),NEW.plate_key,NEW.code WHERE COALESCE(NEW.plate_key,'')<>'' AND trim(COALESCE(NEW.owner2,''))<>'' AND NOT EXISTS (SELECT 1 FROM truck_plate_ops x WHERE x.operator=trim(NEW.owner2) AND x.plate_key=NEW.plate_key AND x.truck=NEW.code);
  INSERT INTO truck_plate_ops(operator,plate_key,truck) SELECT '(none)',NEW.plate_key,NEW.code WHERE COALESCE(NEW.plate_key,'')<>'' AND NOT trim(COALESCE(NEW.supplier,''))<>'' AND NOT trim(COALESCE(NEW.owner1,''))<>'' AND NOT trim(COALESCE(NEW.owner2,''))<>'';
END;
```

## على برود بس

فهارس: مفيش · مشغّلات: مفيش

## لما نبني من اللقطة

البناء من `prod-schema-20261216.sql` بيطلع شكل برود بالظبط. الفارق ده بيتضاف بعده في نفس التشغيل، وإلا التطبيق هيلاقي جداول ناقصة (`api_credit_holds` أرصدة الائتمان، `bol_signature_history` توقيع البوليصة، `op_missing_docs` المستندات الناقصة، `truck_plate_ops` لوحات العربيات).
