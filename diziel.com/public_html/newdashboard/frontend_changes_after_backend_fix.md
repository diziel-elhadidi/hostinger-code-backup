# التعديلات المطلوبة في الفرونت إند بعد إصلاح الباك إند

## ملخص التعديلات في الباك إند

تم إصلاح الباك إند ليقبل ملفات مباشرة بدلاً من URLs. التعديلات شملت:

1. ✅ تعديل `StoreVehicleRequest.php` لقبول ملفات (`file`, `image`) بدلاً من URLs
2. ✅ إضافة معالجة الملفات في `VehicleController.php`:
   - إضافة `processVehiclePhotos()` method
   - إضافة `storePhoto()` method
   - تعديل `store()` method لمعالجة الصور قبل إرسالها للـ service
3. ✅ إضافة رسائل الخطأ في ملفات اللغة

---

## التعديلات المطلوبة في الفرونت إند

### 1. تعديل `src/services/api.ts` - إصلاح `vehicleService.create`

**الملف:** `src/services/api.ts`

**التعديل المطلوب:**

```typescript
create: (data: any) => {
  const client = createApiClient();
  // If data is FormData, don't set Content-Type - browser will set it with boundary
  if (data instanceof FormData) {
    return client.post('/vehicles', data, {
      headers: {
        'Content-Type': undefined, // Let browser set Content-Type with boundary
      },
    });
  }
  return client.post('/vehicles', data);
},
```

**السبب:** 
- الباك إند الآن يقبل FormData مباشرة
- يجب إزالة Content-Type header للسماح للمتصفح بتعيين boundary تلقائياً
- هذا متسق مع `userService.create()` و `driverService.create()`

---

### 2. تعديل `src/forms/VehicleForm/VehicleForm.tsx` - استخدام Redux Hook

**الملف:** `src/forms/VehicleForm/VehicleForm.tsx`

**التعديلات المطلوبة:**

#### أ. إزالة `handleCreateVehicle` function المباشرة

**احذف:**
```typescript
const handleCreateVehicle = async (payload: VehiclePayload) => {
  // ... الكود الحالي
};
```

#### ب. استخدام `useVehicleSubmit` hook

**أضف في بداية المكون:**
```typescript
const { addVehicle } = useVehicleSubmit();
```

#### ج. تعديل زر الإرسال

**استبدل:**
```typescript
<BasicButton
  onClick={()=>{handleCreateVehicle(payload)}}
>
  {t("", { defaultValue: "انشاء مركبة" })}
</BasicButton>
```

**بـ:**
```typescript
<SubmitButton 
  loading={isLoading}
  onClick={() => {
    // تحويل formik values إلى الصيغة المطلوبة
    const formData = new FormData();
    
    // Top-level fields
    formData.append("driver_id", String(formik.values.driver_id));
    formData.append("make", formik.values.make);
    formData.append("color", formik.values.color || "");
    formData.append("vehicle_type_id", String(formik.values.vehicle_type_id));
    
    // Head fields
    Object.entries(formik.values.head).forEach(([key, value]) => {
      if (key !== 'photos' && value !== null && value !== undefined) {
        formData.append(`head[${key}]`, String(value));
      }
    });
    
    // Head photos
    if (photos.license_front) {
      formData.append("head[photos][license_front]", photos.license_front);
    }
    if (photos.license_back) {
      formData.append("head[photos][license_back]", photos.license_back);
    }
    photos.four_sides.forEach((file, idx) => {
      if (file) {
        formData.append(`head[photos][four_sides][${idx}]`, file);
      }
    });
    
    // Trailer fields
    Object.entries(formik.values.trailer).forEach(([key, value]) => {
      if (value !== null && value !== undefined) {
        formData.append(`trailer[${key}]`, String(value));
      }
    });
    
    // استخدام Redux action
    addVehicle(formData);
  }}
>
  {isEdit
    ? t("update", { defaultValue: "Update Vehicle" })
    : t("create", { defaultValue: "Create Vehicle" })}
</SubmitButton>
```

**أو الأفضل:** استخدام `formik.handleSubmit` مع تعديل `onSubmit` في formik configuration.

---

### 3. تعديل `src/forms/VehicleForm/useVehicleSubmit.ts` - دعم FormData

**الملف:** `src/forms/VehicleForm/useVehicleSubmit.ts`

**التعديل المطلوب:**

```typescript
const addVehicle = async (values: VehicleFormTypes | FormData) => {
  try {
    // إذا كانت FormData، أرسلها مباشرة
    if (values instanceof FormData) {
      await dispatch(createVehicle(values)).unwrap();
      handleToaster({ 
        msg: t("add_submit_success", { defaultValue: "Vehicle created successfully" }), 
        status: "success" 
      });
      dispatch(fetchVehicles({ page: 1, limit: 10 }));
      navigate(`${import.meta.env.VITE_VEHICLES_ROUTE}`);
      return;
    }
    
    // الكود الحالي للـ JSON format
    const data: any = {};
    Object.entries(values).forEach(([key, value]) => {
      if (value !== null && value !== undefined && value !== '') {
        data[key] = value;
      }
    });

    await dispatch(createVehicle(data)).unwrap();
    handleToaster({ 
      msg: t("add_submit_success", { defaultValue: "Vehicle created successfully" }), 
      status: "success" 
    });
    dispatch(fetchVehicles({ page: 1, limit: 10 }));
    navigate(`${import.meta.env.VITE_VEHICLES_ROUTE}`);
  } catch (error: any) {
    handleToaster({ 
      msg: error?.message || t("add_submit_error", { defaultValue: "Failed to create vehicle" }), 
      status: "error" 
    });
  }
};
```

---

### 4. تعديل `src/store/vehiclesSlice.ts` - دعم FormData

**الملف:** `src/store/vehiclesSlice.ts`

**التعديل المطلوب:**

```typescript
export const createVehicle = createAsyncThunk(
  "vehicles/create",
  async (data: Partial<Vehicle> | FormData) => {
    const response = await vehicleService.create(data);
    // الباك إند يرجع { head: Vehicle, trailer: Vehicle }
    // قد تحتاج لتعديل الـ response handling
    return response.data.data;
  }
);
```

---

### 5. إزالة الكود غير المستخدم

**الملف:** `src/forms/VehicleForm/VehicleForm.tsx`

**احذف:**
- `handleSubmit` function (السطر 100-110 تقريباً)
- `payload` object definition إذا كان غير مستخدم
- التعليقات والكود المعلق

---

### 6. إضافة Validation في الفرونت إند (اختياري لكن موصى به)

**الملف:** `src/forms/VehicleForm/VehicleForm.tsx`

**أضف validation schema:**

```typescript
const validationSchema = Yup.object({
  driver_id: Yup.number().required("Driver ID is required"),
  make: Yup.string().required("Make is required"),
  vehicle_type_id: Yup.number().required("Vehicle type is required"),
  head: Yup.object({
    model: Yup.string().required("Head model is required"),
    year: Yup.number().required("Head year is required"),
    license_plate: Yup.string().required("Head license plate is required"),
    chassis_number: Yup.string().required("Head chassis number is required"),
    engine_number: Yup.string().nullable(),
    number_of_axles: Yup.number().required("Head number of axles is required"),
    max_load: Yup.number().required("Head max load is required"),
    length: Yup.number().required("Head length is required"),
  }),
  trailer: Yup.object({
    model: Yup.string().required("Trailer model is required"),
    year: Yup.number().required("Trailer year is required"),
    license_plate: Yup.string().required("Trailer license plate is required"),
    chassis_number: Yup.string().required("Trailer chassis number is required"),
    number_of_axles: Yup.number().required("Trailer number of axles is required"),
    max_load: Yup.number().required("Trailer max load is required"),
    length: Yup.number().required("Trailer length is required"),
  }),
});
```

---

## ملاحظات مهمة

### 1. بنية FormData

الباك إند يتوقع FormData بالصيغة التالية:
```
head[photos][license_front] = File
head[photos][license_back] = File
head[photos][four_sides][0] = File
head[photos][four_sides][1] = File
head[model] = "Actros"
head[year] = "2024"
...
trailer[model] = "Cargobull"
...
driver_id = "1"
make = "Toyota"
vehicle_type_id = "5"
```

### 2. Response Structure

الباك إند الآن يرجع:
```json
{
  "success": true,
  "message": "Vehicles created successfully",
  "data": {
    "head": { ...Vehicle object... },
    "trailer": { ...Vehicle object... }
  }
}
```

قد تحتاج لتعديل الـ response handling في `vehiclesSlice.ts`.

### 3. Error Handling

تأكد من أن رسائل الخطأ تظهر بشكل صحيح. الباك إند قد يرجع:
- Validation errors للـ FormData
- File upload errors
- Database errors

---

## خطوات التنفيذ الموصى بها

1. ✅ **إصلاح `vehicleService.create`** - أولوية عالية
2. ✅ **تعديل `VehicleForm.tsx`** - استخدام Redux hook
3. ✅ **تعديل `useVehicleSubmit.ts`** - دعم FormData
4. ✅ **تعديل `vehiclesSlice.ts`** - دعم FormData
5. ⚠️ **اختبار شامل** - اختبار رفع الصور والبيانات
6. ⚠️ **إزالة الكود غير المستخدم** - تنظيف الكود

---

## اختبارات مطلوبة

1. ✅ اختبار رفع صورة واحدة (license_front)
2. ✅ اختبار رفع جميع الصور (license_front, license_back, four_sides)
3. ✅ اختبار إرسال البيانات بدون صور
4. ✅ اختبار validation errors
5. ✅ اختبار file size limits (max 10MB)
6. ✅ اختبار file types (images only)

---

**تاريخ الإنشاء:** 2025-01-22
**آخر تحديث:** 2025-01-22
