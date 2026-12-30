# تسجيل طلبات Pneumorest على Cloudflare — التشغيل وإضافة الفريق

الحالة: مفعّل فعليًا على الخطة المجانية.

- قاعدة البيانات: Cloudflare D1 باسم `pneumorest-requests`
- الـWorker العام: `https://pneumorest-requests.sis-support-eg.workers.dev`
- الكود: `cloudflare/src/index.js` — السكيمة: `cloudflare/schema.sql` — الإعداد: `cloudflare/wrangler.toml`

## نموذج الأمان

- الزائر (من غير دخول) يقدر يعمل حاجة واحدة بس: `POST /api/orders`
  بطلب خدمة أو جهاز جديد. الـendpoint بيتحقق من الحقول وبيحدّ من
  الإساءة، ومفيش أي قراءة للطلبات من المسار العام.
- قراءة الطلبات وتحديث الحالة وملاحظات المتابعة على
  `/api/admin/*` ورا دخول فريق. من غير دخول الـWorker بيرجع 401.
- الفرونت إند (GitHub Pages) يعرف رابط الـWorker العام بس
  (`js/config.js`). مفيش أي سر خادم في الفرونت إند أو في الريبو —
  مفتاح الفريق سر Worker (`TEAM_ACCESS_TOKEN`) محفوظ عند Osama
  في الخزنة باسم "Pneumorest team access key".

## دخول الفريق الحالي

صفحة الفريق المخفية `team-orders.html` (غير مرتبطة من أي صفحة عامة)
بتطلب مفتاح دخول الفريق. كل الفريق يقدر يستخدم نفس المفتاح لحد ما
يتم تفعيل الدخول الفردي بالإيميل تحت — والمفتاح بيتغير من
`wrangler secret put TEAM_ACCESS_TOKEN` لو احتجتوا تدويره.

## إضافة أعضاء الفريق بإيميلاتهم (خطوة واحدة بعد إرسال الإيميلات)

الدخول الفردي على Cloudflare Access بيكون بـ OTP على الإيميل —
كل عضو يدخل بإيميله ويستلم كود على الإيميل، من غير أي باسورد
ومفيش باسوردات بتتبعت في الشات. عند استلام إيميلات الفريق من Osama:

1. أضف كل إيميل لقائمة `TEAM_EMAILS` في `cloudflare/wrangler.toml`
   (`[vars]`) ثم `wrangler deploy` — الـWorker بيرفض أي إيميل
   Access مش في القائمة دي.
2. أضف نفس الإيميلات لسياسة Access على مسار `/api/admin`
   في لوحة Cloudflare (Zero Trust > Access > Applications):
   Allow — Emails — القائمة.
3. اختياري: سجّلهم في جدول `team_members` في D1 للتوثيق.

لحد الخطوة دي الصفحة شغالة بمفتاح الفريق المشترك، والطلبات
بتتسجل في الداتابيز من أول يوم. متبعتش باسوردات في الشات أبدًا.

## إعادة النشر / الصيانة

```bash
npx wrangler d1 execute pneumorest-requests --remote --file=cloudflare/schema.sql
npx wrangler deploy --config cloudflare/wrangler.toml
# TEAM_ACCESS_TOKEN سر Worker:  npx wrangler secret put TEAM_ACCESS_TOKEN
```

## إشعار الفريق بعد حفظ الطلب

بعد حفظ طلب ناجح بس (مش عند فشل الحفظ ولا عند الطلبات الوهمية
لحماية البوتس)، الـWorker نفسه بيبعت إشعار بملخص الطلب:

- **إيميل (Resend — رسمي ومجاني):** لو السر `RESEND_API_KEY` مضبوط،
  الـWorker يبعت من `NOTIFY_FROM_EMAIL` إلى `NOTIFY_TO_EMAIL`
  (`sis.support.eg@gmail.com`). من غير المفتاح الرسالة بتتخطى بهدوء
  وحالة الرد تبقى `not_configured`. ضبط المفتاح:
  `npx wrangler secret put RESEND_API_KEY` — المفتاح سر Worker بس،
  عمره ما يدخل الفرونت أو الريبو.
- **واتساب (WhatsApp Cloud API الرسمي فقط):** لو الأسرار
  `WHATSAPP_TOKEN` و`WHATSAPP_PHONE_NUMBER_ID` مضبوطة يبعت الـWorker
  رسالة إلى `WHATSAPP_TO` (افتراضي رقم العمل 01557899909 بـ201).
  التفعيل محتاج تطبيق Meta Business + ربط رقم على واتساب كلاود
  واعتماد قالب (template) للرسائل اللي بره نافذة 24 ساعة — ده خطوة
  تفعيل من حساب Meta، ومش بيتم بأي أتمتة غير رسمية لحساب شخصي.

رد إنشاء الطلب بيرجع حالة الإشعار (`notified.email` /
`notified.whatsapp`: `sent` أو `failed` أو `not_configured`) — فشل
الإشعار عمره ما يلغي طلب اتحفظ في الداتابيز أصلًا.
