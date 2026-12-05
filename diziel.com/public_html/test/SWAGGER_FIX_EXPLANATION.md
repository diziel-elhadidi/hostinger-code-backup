# شرح مشكلة Swagger Documentation

## المشكلة
التوثيق في Swagger يظهر payload لمركبة عادية واحدة، لكن الكود الفعلي يتوقع **Head + Trailer** معاً في نفس الطلب.

## ما تم إصلاحه
✅ تم تحديث `description` ليوضح أن API يتطلب Head + Trailer
✅ تم تحديث `required` من `['driver_id', 'make', ...]` إلى `['head', 'trailer']`

## ما يحتاج إلى تحديث
⚠️ قسم `properties` في `requestBody` يحتاج إلى تحديث لإظهار `head` و `trailer` ككائنين منفصلين بدلاً من الحقول المباشرة.

## الحل المقترح
يمكنك:
1. استخدام الملفات التي أنشأتها:
   - `VEHICLE_PAYLOAD_EXAMPLE.md` - شرح تفصيلي بالعربي
   - `vehicle_payload_example.json` - مثال كامل
   - `vehicle_payload_minimal.json` - مثال مبسط

2. أو تحديث Swagger documentation يدوياً ليطابق الكود الفعلي

## البنية الصحيحة في Swagger يجب أن تكون:

```php
requestBody: new OA\RequestBody(
    required: true,
    content: new OA\JsonContent(
        required: ['head', 'trailer'],
        properties: [
            new OA\Property(
                property: 'head',
                type: 'object',
                // ... جميع خصائص Head
            ),
            new OA\Property(
                property: 'trailer',
                type: 'object',
                // ... جميع خصائص Trailer
            ),
        ]
    )
),
```

## ملاحظة
الكود الفعلي في `VehicleController::store()` يستخدم:
```php
$result = $this->vehicleService->createHeadAndTrailer($data['head'], $data['trailer'], $userId);
```

لذلك يجب أن يكون payload في Swagger يطابق هذا الشكل.


