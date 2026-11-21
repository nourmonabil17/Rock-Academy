# Rock Academy 🥊 (Supabase + Vercel)

## المتغيرات المطلوبة (Environment Variables)
| الاسم | القيمة |
|---|---|
| `SUPABASE_URL` | Project URL من Supabase |
| `SUPABASE_SERVICE_ROLE_KEY` | الـ service_role / secret key (سري، للسيرفر بس) |
| `ADMIN_USER` | اسم مستخدم الدخول |
| `ADMIN_PASSWORD` | باسورد قوي (إجباري على Vercel) |
| `AUTH_SECRET` | نص عشوائي طويل (اختياري) |

## الإعداد
1. Supabase: اعمل مشروع، وشغّل `supabase/schema.sql` في SQL Editor.
2. ارفع على GitHub، واعمل Import في Vercel (Framework: Other).
3. ضيف المتغيرات فوق، واعمل Deploy.

## تشغيل محلي
`npm install` ثم `npm start` → http://localhost:3000 (admin / rock123).
من غير متغيرات Supabase بيستخدم `data/db.json` للتجربة. ولو حطيت المتغيرات بيكلم Supabase.

## نقل بيانات قديمة من data/db.json
بعد تشغيل schema.sql: `npm run migrate` (مع SUPABASE_URL و SUPABASE_SERVICE_ROLE_KEY).

## التقسيم والرياضات
كل دفعة بتتقسم **50% أكاديمية / 50% مدرب** (`ACADEMY_SHARE` في server.js)، والحضور لكل رياضة لوحده.
