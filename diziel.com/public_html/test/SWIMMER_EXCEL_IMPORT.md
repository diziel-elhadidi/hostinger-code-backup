# دليل استيراد السباحين من ملف Excel

## Endpoint

```
POST /api/v1/swimmers/import
```

### Authentication
يتطلب تسجيل الدخول (Bearer Token)

### Headers
```
Authorization: Bearer {token}
Content-Type: multipart/form-data
```

### Request Body
```
file: (required) ملف Excel (.xlsx, .xls, أو .csv)
```

### Response Success
```json
{
    "success": true,
    "message": "تم استيراد السباحين بنجاح",
    "data": {
        "imported": 10,
        "failed": 2,
        "failures": [
            {
                "row": 5,
                "errors": ["The name field is required."],
                "values": ["", "email@example.com", "123456789"]
            }
        ]
    }
}
```

### Response Error
```json
{
    "success": false,
    "message": "فشل استيراد السباحين",
    "errors": {
        "error": "Error message here"
    }
}
```

---

## شكل ملف Excel

### الأعمدة المطلوبة

الملف يجب أن يحتوي على صف رأس (Header Row) في السطر الأول، ويمكن استخدام الأسماء بالعربية أو الإنجليزية:

#### الأعمدة بالإنجليزية:
| name | email | phone | age | gender | level | notes |
|------|-------|-------|-----|--------|-------|-------|

#### الأعمدة بالعربية:
| الاسم | البريد_الإلكتروني | الهاتف | العمر | الجنس | المستوى | ملاحظات |
|------|------------------|--------|------|------|---------|---------|

### تفاصيل الأعمدة

1. **name / الاسم** (مطلوب)
   - نوع البيانات: نص
   - الحد الأقصى: 255 حرف
   - مثال: "أحمد محمد"

2. **email / البريد_الإلكتروني** (اختياري)
   - نوع البيانات: بريد إلكتروني
   - الحد الأقصى: 255 حرف
   - مثال: "ahmed@example.com"

3. **phone / الهاتف** (اختياري)
   - نوع البيانات: نص
   - الحد الأقصى: 255 حرف
   - مثال: "01234567890"

4. **age / العمر** (اختياري)
   - نوع البيانات: رقم صحيح
   - القيم المسموحة: من 1 إلى 150
   - مثال: 25

5. **gender / الجنس** (اختياري)
   - نوع البيانات: نص
   - القيم المسموحة:
     - الإنجليزية: "male" أو "female" أو "m" أو "f"
     - العربية: "ذكر" أو "أنثى"
   - مثال: "male" أو "ذكر"

6. **level / المستوى** (اختياري)
   - نوع البيانات: نص
   - الحد الأقصى: 255 حرف
   - مثال: "beginner" أو "intermediate" أو "advanced"

7. **notes / ملاحظات** (اختياري)
   - نوع البيانات: نص
   - مثال: "ملاحظات إضافية عن السباح"

---

## مثال على ملف Excel

### مثال بالإنجليزية:

| name | email | phone | age | gender | level | notes |
|------|-------|-------|-----|--------|-------|-------|
| Ahmed Ali | ahmed@example.com | 01234567890 | 25 | male | intermediate | Good swimmer |
| Sara Mohamed | sara@example.com | 01123456789 | 22 | female | advanced | Professional |
| Mohamed Hassan | mohamed@example.com | 01012345678 | 30 | male | beginner | Needs training |

### مثال بالعربية:

| الاسم | البريد_الإلكتروني | الهاتف | العمر | الجنس | المستوى | ملاحظات |
|------|------------------|--------|------|------|---------|---------|
| أحمد علي | ahmed@example.com | 01234567890 | 25 | ذكر | متوسط | سباح جيد |
| سارة محمد | sara@example.com | 01123456789 | 22 | أنثى | متقدم | محترف |
| محمد حسن | mohamed@example.com | 01012345678 | 30 | ذكر | مبتدئ | يحتاج تدريب |

---

## كيفية الاستخدام

### باستخدام cURL:
```bash
curl -X POST "https://your-domain.com/api/v1/swimmers/import" \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -F "file=@swimmers.xlsx"
```

### باستخدام Postman:
1. اختر Method: POST
2. URL: `https://your-domain.com/api/v1/swimmers/import`
3. في تبويب Headers:
   - `Authorization: Bearer YOUR_TOKEN`
4. في تبويب Body:
   - اختر `form-data`
   - أضف key: `file` (type: File)
   - اختر ملف Excel من جهازك

### باستخدام JavaScript (Fetch):
```javascript
const formData = new FormData();
formData.append('file', fileInput.files[0]);

fetch('https://your-domain.com/api/v1/swimmers/import', {
  method: 'POST',
  headers: {
    'Authorization': 'Bearer YOUR_TOKEN'
  },
  body: formData
})
.then(response => response.json())
.then(data => console.log(data))
.catch(error => console.error('Error:', error));
```

---

## ملاحظات مهمة

1. **حجم الملف**: الحد الأقصى لحجم الملف هو 10MB
2. **صيغ الملفات المدعومة**: .xlsx, .xls, .csv
3. **صف الرأس**: يجب أن يكون في السطر الأول
4. **الاسم مطلوب**: عمود الاسم إجباري، باقي الأعمدة اختيارية
5. **معالجة الأخطاء**: إذا فشل استيراد بعض الصفوف، سيتم إرجاع تفاصيل الأخطاء في الـ response
6. **التكرار**: يمكن استيراد نفس البيانات عدة مرات (لا يوجد فحص للتكرار حالياً)

---

## خطوات التشغيل

1. قم بتشغيل migration لإنشاء جدول السباحين:
```bash
php artisan migrate
```

2. تأكد من تثبيت Laravel Excel:
```bash
composer require maatwebsite/excel
```

3. جاهز للاستخدام! 🎉
