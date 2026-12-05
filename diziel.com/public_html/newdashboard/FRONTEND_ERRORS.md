# أخطاء الفرونت إند - Frontend Errors

## ملف: `src/forms/VehicleForm/VehicleForm.tsx`

### الهيكل الصحيح للصور:

**الرأس (Head):**
- رخصة المركبة - الرأس (أمام) → `head[photos][license_front]`
- رخصة المركبة - الرأس (خلف) → `head[photos][license_back]`

**المقطورة (Trailer):**
- رخصة المركبة - المقطورة (أمام) → `trailer[photos][license_front]`
- رخصة المركبة - المقطورة (خلف) → `trailer[photos][license_back]`

**المركبة كلها (Vehicle Level):**
- الأربع جوانب → `photos[four_sides][0]`, `photos[four_sides][1]`, `photos[four_sides][2]`, `photos[four_sides][3]`

### الأخطاء الموجودة:

1. **عدم دعم صور المقطورة (Trailer Photos)**
   - المشكلة: الكود الحالي يدعم صور الرأس (head) فقط، ولا يوجد دعم لصور المقطورة
   - الموقع: السطر 45-52 (حالة الصور)، السطر 74-82 (interface)، السطر 109-112 (payload)
   - الحل المطلوب:
     - إضافة حالة `trailerPhotos` منفصلة (license_front و license_back فقط)
     - إضافة `photos` في `VehiclePayload.trailer` (license_front و license_back فقط)
     - إضافة handlers لصور المقطورة
     - إضافة UI لرفع صور المقطورة
     - تحديث `handleCreateVehicle` لإرسال صور المقطورة

2. **عدم إرسال صور المقطورة في FormData**
   - المشكلة: في `handleCreateVehicle`، يتم إرسال حقول المقطورة فقط بدون الصور
   - الموقع: السطر 190-195
   - الحل: إضافة كود لإرسال `trailer[photos][license_front]` و `trailer[photos][license_back]` فقط

3. **عدم وجود UI لصور المقطورة**
   - المشكلة: لا يوجد قسم في الواجهة لرفع صور المقطورة
   - الموقع: بعد قسم "Documents" (السطر 390)
   - الحل: إضافة `FormSection` جديد بعنوان "مستندات المقطورة" مع `DocumentUpload` components

4. **مشكلة في معالجة الصور الأربع جوانب**
   - المشكلة: الصور الأربع جوانب حالياً في قسم "Documents" ولكن يجب أن تكون على مستوى المركبة وليس الرأس
   - الموقع: السطر 390-410
   - الحل: نقل `four_sides` من `head.photos` إلى `photos[four_sides]` على مستوى vehicle level

5. **مشكلة في معالجة الصور في payload**
   - المشكلة: `payload` يتم إنشاؤه مرة واحدة ولا يتم تحديثه عند تغيير الصور
   - الموقع: السطر 95-112
   - الحل: نقل إنشاء `payload` داخل `handleCreateVehicle` أو استخدام `useMemo`

### التعديلات المطلوبة:

#### 1. إضافة حالة صور المقطورة (بعد السطر 52):
```typescript
const [trailerPhotos, setTrailerPhotos] = useState<{
  license_front: File | null;
  license_back: File | null;
}>({
  license_front: null,
  license_back: null,
});
```

#### 2. تحديث VehiclePayload interface (السطر 74-82):
```typescript
trailer: {
  model: string;
  year: number;
  license_plate: string;
  chassis_number: string;
  number_of_axles: number;
  max_load: number;
  length: number;
  photos: {
    license_front?: File | null;
    license_back?: File | null;
  };
};
```

#### 3. إضافة handlers (بعد handleFourSidesChange):
```typescript
const handleTrailerPhotoChange = (
  file: File | null,
  key: "license_front" | "license_back"
) => {
  setTrailerPhotos(prev => ({
    ...prev,
    [key]: file,
  }));
};

const handleTrailerFourSidesChange = (file: File | null, index: number) => {
  setTrailerPhotos(prev => {
    const updated = [...prev.four_sides];
    updated[index] = file;
    return { ...prev, four_sides: updated };
  });
};
```

#### 4. تحديث payload (السطر 109-112):
```typescript
trailer: {
  ...formik.values.trailer,
  photos: {
    license_front: trailerPhotos.license_front,
    license_back: trailerPhotos.license_back,
  }
}
```

#### 5. تحديث handleCreateVehicle (بعد السطر 195):
```typescript
// Handle trailer photos (license_front and license_back only)
if (payload.trailer.photos) {
  const trailerPhotos = payload.trailer.photos;
  if (trailerPhotos.license_front) {
    formData.append("trailer[photos][license_front]", trailerPhotos.license_front);
  }
  if (trailerPhotos.license_back) {
    formData.append("trailer[photos][license_back]", trailerPhotos.license_back);
  }
}

// Handle four_sides photos (vehicle level - not head or trailer specific)
if (photos.four_sides && photos.four_sides.length > 0) {
  photos.four_sides.forEach((file, idx) => {
    if (file) {
      formData.append(`photos[four_sides][${idx}]`, file);
    }
  });
}
```

#### 6. تحديث loop المقطورة (السطر 190):
```typescript
// 3️⃣ Trailer fields (excluding photos, handled separately)
Object.entries(payload.trailer).forEach(([key, value]) => {
  if (key !== 'photos') {
    formData.append(`trailer[${key}]`, String(value));
  }
});
```

#### 7. تحديث قسم Documents (السطر 390):
```tsx
<FormSection title={t("", { defaultValue: "الأربع جوانب للمركبة" })}>
  <Box className="grid justify-stretch items-start grid-cols-2 md:grid-cols-1 gap-5">
    {photos.four_sides.map((file, idx) => (
      <DocumentUpload
        key={idx}
        type={`four_sides_${idx}`}
        label={`الجانب ${idx + 1}`}
        value={file}
        onChange={(f) => handleFourSidesChange(f, idx)}
      />
    ))}
  </Box>
</FormSection>
```

#### 8. إضافة UI لصور المقطورة (بعد قسم الأربع جوانب):
```tsx
<FormSection title={t("", { defaultValue: "مستندات المقطورة" })}>
  <Box className="grid justify-stretch items-start grid-cols-2 md:grid-cols-1 gap-5">
    <DocumentUpload
      type="trailer_license_front"
      label="رخصة المركبة - المقطورة (أمام)"
      value={trailerPhotos.license_front}
      onChange={(file) => handleTrailerPhotoChange(file, "license_front")}  />
    
    <DocumentUpload
      type="trailer_license_back"
      label="رخصة المركبة - المقطورة (خلف)"
      value={trailerPhotos.license_back}
      onChange={(file) => handleTrailerPhotoChange(file, "license_back")}
    />
  </Box>
</FormSection>
```

#### 9. تحديث handlers (بعد handleFourSidesChange):
```typescript
const handleTrailerPhotoChange = (
  file: File | null,
  key: "license_front" | "license_back"
) => {
  setTrailerPhotos(prev => ({
    ...prev,
    [key]: file,
  }));
};

// لا حاجة لـ handleTrailerFourSidesChange لأن four_sides على مستوى المركبة
```

### ملاحظات:
- جميع التعديلات متوافقة مع الباك إند المحدث
- الباك إند يتوقع:
  - `head[photos][license_front]` و `head[photos][license_back]` للرأس
  - `trailer[photos][license_front]` و `trailer[photos][license_back]` للمقطورة
  - `photos[four_sides][0]`, `photos[four_sides][1]`, `photos[four_sides][2]`, `photos[four_sides][3]` للمركبة كلها
- قاعدة البيانات تدعم حفظ الصور بشكل منفصل للرأس والمقطورة في حقل `photos` JSON
- الصور الأربع جوانب تُحفظ في head vehicle فقط (لأنه المركبة الرئيسية)

