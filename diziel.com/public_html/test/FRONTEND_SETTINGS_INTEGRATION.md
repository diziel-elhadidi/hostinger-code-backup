# 🔌 دليل تكامل Settings مع Frontend

## 📍 Endpoints المتاحة

### **1. الحصول على نسبة العمولة الحالية**
```
GET /api/v1/admin/settings/platform-fee-percentage
```

**Response:**
```json
{
  "success": true,
  "message": "Platform fee percentage retrieved successfully",
  "data": {
    "platform_fee_percentage": 15
  }
}
```

---

### **2. تحديث نسبة العمولة**
```
PUT /api/v1/admin/settings/platform-fee-percentage
```

**Request Body:**
```json
{
  "platform_fee_percentage": 20
}
```

**Response:**
```json
{
  "success": true,
  "message": "Platform fee percentage updated successfully",
  "data": {
    "key": "platform_fee_percentage",
    "value": 20
  }
}
```

---

## 💻 أمثلة استخدام في Frontend

### **مثال 1: React/Inertia.js**

```tsx
import { router } from '@inertiajs/react';
import { useState, useEffect } from 'react';

export default function SettingsPage() {
  const [percentage, setPercentage] = useState<number>(0);
  const [loading, setLoading] = useState(false);

  // جلب النسبة الحالية عند تحميل الصفحة
  useEffect(() => {
    fetch('/api/v1/admin/settings/platform-fee-percentage', {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
      },
      credentials: 'include', // مهم للـ session cookies
    })
      .then(res => res.json())
      .then(data => {
        if (data.success) {
          setPercentage(data.data.platform_fee_percentage);
        }
      })
      .catch(error => {
        console.error('Error fetching platform fee percentage:', error);
      });
  }, []);

  // تحديث النسبة
  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    try {
      const response = await fetch('/api/v1/admin/settings/platform-fee-percentage', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json',
        },
        credentials: 'include',
        body: JSON.stringify({
          platform_fee_percentage: percentage,
        }),
      });

      const data = await response.json();

      if (data.success) {
        alert('تم تحديث النسبة بنجاح');
      } else {
        alert('حدث خطأ: ' + (data.message || 'Unknown error'));
      }
    } catch (error) {
      console.error('Error updating platform fee percentage:', error);
      alert('حدث خطأ في الاتصال');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div>
      <h1>الإعدادات</h1>
      <form onSubmit={handleUpdate}>
        <label>
          نسبة الخصم من السائق *
          <input
            type="number"
            min="0"
            max="100"
            value={percentage}
            onChange={(e) => setPercentage(Number(e.target.value))}
            placeholder="أدخل نسبة الخصم من السائق (0-100)"
            required
          />
        </label>
        <button type="submit" disabled={loading}>
          {loading ? 'جاري التحديث...' : 'تحديث'}
        </button>
        <button type="button" onClick={() => router.visit('/dashboard')}>
          إلغاء
        </button>
      </form>
    </div>
  );
}
```

---

### **مثال 2: استخدام Axios**

```typescript
import axios from 'axios';

// إعداد axios instance
const api = axios.create({
  baseURL: '/api/v1',
  withCredentials: true, // مهم للـ session cookies
  headers: {
    'Content-Type': 'application/json',
    'Accept': 'application/json',
  },
});

// جلب النسبة الحالية
export const getPlatformFeePercentage = async () => {
  try {
    const response = await api.get('/admin/settings/platform-fee-percentage');
    return response.data.data.platform_fee_percentage;
  } catch (error) {
    console.error('Error fetching platform fee percentage:', error);
    throw error;
  }
};

// تحديث النسبة
export const updatePlatformFeePercentage = async (percentage: number) => {
  try {
    const response = await api.put('/admin/settings/platform-fee-percentage', {
      platform_fee_percentage: percentage,
    });
    return response.data;
  } catch (error) {
    console.error('Error updating platform fee percentage:', error);
    throw error;
  }
};
```

---

### **مثال 3: استخدام Fetch API (Vanilla JavaScript)**

```javascript
// جلب النسبة الحالية
async function getPlatformFeePercentage() {
  try {
    const response = await fetch('/api/v1/admin/settings/platform-fee-percentage', {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
      },
      credentials: 'include', // مهم للـ session cookies
    });

    const data = await response.json();

    if (data.success) {
      return data.data.platform_fee_percentage;
    } else {
      throw new Error(data.message || 'Unknown error');
    }
  } catch (error) {
    console.error('Error fetching platform fee percentage:', error);
    throw error;
  }
}

// تحديث النسبة
async function updatePlatformFeePercentage(percentage) {
  try {
    const response = await fetch('/api/v1/admin/settings/platform-fee-percentage', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
      },
      credentials: 'include', // مهم للـ session cookies
      body: JSON.stringify({
        platform_fee_percentage: percentage,
      }),
    });

    const data = await response.json();

    if (data.success) {
      return data.data;
    } else {
      throw new Error(data.message || 'Unknown error');
    }
  } catch (error) {
    console.error('Error updating platform fee percentage:', error);
    throw error;
  }
}

// استخدام
(async () => {
  try {
    // جلب النسبة الحالية
    const currentPercentage = await getPlatformFeePercentage();
    console.log('Current percentage:', currentPercentage);

    // تحديث النسبة
    const updated = await updatePlatformFeePercentage(20);
    console.log('Updated:', updated);
  } catch (error) {
    console.error('Error:', error);
  }
})();
```

---

## ⚠️ ملاحظات مهمة

### **1. Session Cookies**
- يجب إضافة `credentials: 'include'` في Fetch API
- أو `withCredentials: true` في Axios
- هذا مهم للـ authentication

### **2. Headers**
- يجب إضافة `Content-Type: application/json`
- يجب إضافة `Accept: application/json`

### **3. Validation**
- النسبة يجب أن تكون بين 0 و 100
- يجب أن تكون قيمة رقمية (number)

### **4. Error Handling**
- يجب التعامل مع الأخطاء بشكل صحيح
- التحقق من `response.status` قبل معالجة البيانات

---

## 🔍 Debugging

### **التحقق من الـ Routes:**
```bash
php artisan route:list --path=admin/settings
```

### **التحقق من الـ Response:**
افتح Developer Tools (F12) في المتصفح وانتقل إلى Network tab لرؤية الـ requests والـ responses.

### **التحقق من الـ Authentication:**
تأكد من أن المستخدم مسجل دخول كـ SuperAdmin.

---

## 📝 مثال كامل مع Error Handling

```tsx
import { useState, useEffect } from 'react';

export default function SettingsPage() {
  const [percentage, setPercentage] = useState<number>(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/v1/admin/settings/platform-fee-percentage', {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
      },
      credentials: 'include',
    })
      .then(async res => {
        if (!res.ok) {
          throw new Error(`HTTP error! status: ${res.status}`);
        }
        return res.json();
      })
      .then(data => {
        if (data.success) {
          setPercentage(data.data.platform_fee_percentage);
          setError(null);
        } else {
          setError(data.message || 'حدث خطأ غير معروف');
        }
      })
      .catch(error => {
        console.error('Error fetching platform fee percentage:', error);
        setError('فشل في جلب النسبة الحالية');
      });
  }, []);

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setSuccess(null);

    try {
      const response = await fetch('/api/v1/admin/settings/platform-fee-percentage', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json',
        },
        credentials: 'include',
        body: JSON.stringify({
          platform_fee_percentage: percentage,
        }),
      });

      const data = await response.json();

      if (data.success) {
        setSuccess('تم تحديث النسبة بنجاح');
      } else {
        // Handle validation errors
        if (data.errors) {
          const errorMessages = Object.values(data.errors).flat();
          setError(errorMessages.join(', '));
        } else {
          setError(data.message || 'حدث خطأ غير معروف');
        }
      }
    } catch (error) {
      console.error('Error updating platform fee percentage:', error);
      setError('فشل في الاتصال بالخادم');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div>
      <h1>الإعدادات</h1>
      <form onSubmit={handleUpdate}>
        <label>
          نسبة الخصم من السائق *
          <input
            type="number"
            min="0"
            max="100"
            value={percentage}
            onChange={(e) => setPercentage(Number(e.target.value))}
            placeholder="أدخل نسبة الخصم من السائق (0-100)"
            required
          />
        </label>
        
        {error && <div style={{ color: 'red' }}>{error}</div>}
        {success && <div style={{ color: 'green' }}>{success}</div>}
        
        <button type="submit" disabled={loading}>
          {loading ? 'جاري التحديث...' : 'تحديث'}
        </button>
        <button type="button" onClick={() => window.location.href = '/dashboard'}>
          إلغاء
        </button>
      </form>
    </div>
  );
}
```

---

**تم إنشاء هذا الملف بتاريخ:** 2025-01-26



