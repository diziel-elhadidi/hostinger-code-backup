-- UI-227/POD-GEO (٣١ ديسمبر ٢٠٢٦): إثبات التسليم بقى له مكان ووقت، مش صورة بس.
-- آخر رفع بيكتب فوق اللي قبله، وكل رفع ليه سطره في التدقيق (attach + geo: ok|missing).
ALTER TABLE operations ADD COLUMN IF NOT EXISTS pod_lat REAL;
ALTER TABLE operations ADD COLUMN IF NOT EXISTS pod_lng REAL;
ALTER TABLE operations ADD COLUMN IF NOT EXISTS pod_at TEXT;
ALTER TABLE operations ADD COLUMN IF NOT EXISTS pod_sig TEXT;
