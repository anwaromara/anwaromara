# إزاي ترفع "عاوز صنايعي" على الإنترنت 🚀

البرنامج بيحفظ بياناته (الحسابات والتقييمات والصور) في فولدر واحد اسمه `DATA_DIR`.
**أهم حاجة وانت بترفعه** إن الفولدر ده يكون على "ديسك دائم" (Persistent Disk / Volume)،
وإلا هتتمسح كل البيانات مع كل تحديث أو ريستارت للسيرفر.

## قبل ما ترفع ✅
- الكود متجرّب: صورة Docker اتبنت واشتغلت، والبيانات فضلت موجودة بعد ريستارت السيرفر.
- اعمل حساب على GitHub لو معندكش، وتأكد إن الريبو `anwaromara/anwaromara` عندك.
- الكود موجود على فرع `claude/gallant-euler-0fdy84` — يا تدمجه في `main`، يا تختار الفرع ده في موقع الاستضافة.
- جهّز وسيلة دفع (فيزا/ماستركارد)، لأن الديسك الدائم محتاج خطة مدفوعة في أغلب المواقع.

---

## الطريقة الأولى: Railway (الأسهل) ⭐

1. ادخل على https://railway.app وسجّل بحساب GitHub بتاعك.
2. اختار **New Project ← Deploy from GitHub repo** واختار الريبو `anwaromara`
   (والفرع اللي فيه الكود، أو ادمجه في `main` الأول).
3. Railway هيلاقي `Dockerfile` ويبني البرنامج لوحده.
4. من إعدادات الخدمة: **+ New ← Volume** واعمل Mount Path = `/data`
   (الـ Dockerfile ضابط `DATA_DIR=/data` جاهز).
5. من **Settings ← Networking** اضغط **Generate Domain** وهيديك لينك زي
   `3awez-sanay3y.up.railway.app` — ده لينك البرنامج اللي تبعته للناس.
6. اتأكد إنه شغال: افتح اللينك + `/healthz` (لازم يكتب `ok`)، وبعدين اعمل حساب تجربة،
   واعمل **Redeploy** واتأكد إن الحساب لسه موجود (يعني الـ Volume شغال صح).
7. (اختياري) لو اشتريت دومين: **Settings ← Networking ← Custom Domain** وحط اسمه،
   وانسخ سجل الـ CNAME اللي هيديهولك في إعدادات الدومين.

## الطريقة التانية: Render

1. ادخل على https://render.com وسجّل بحساب GitHub.
2. اختار **New ← Blueprint** واختار الريبو — هيقرا ملف `render.yaml` ويجهّز كل حاجة
   (السيرفر + ديسك 1 جيجا على `/var/data`).
3. لازم تختار خطة مدفوعة (Starter)، لأن الخطة المجانية مفيهاش ديسك دائم وبتمسح البيانات.

## الطريقة التالتة: سيرفر VPS (أرخص على المدى الطويل)

على أي سيرفر Ubuntu (DigitalOcean / Hetzner / Contabo ...):

```bash
# 1) سطّب Docker
curl -fsSL https://get.docker.com | sh
# 2) هات الكود
git clone https://github.com/anwaromara/anwaromara.git && cd anwaromara
# 3) ابني وشغّل (البيانات هتتحفظ في /srv/sanay3y-data على السيرفر)
docker build -t sanay3y .
docker run -d --name sanay3y --restart unless-stopped -p 80:3000 -v /srv/sanay3y-data:/data sanay3y
```

وبعدها اربط دومين باسمك (مثلًا من GoDaddy أو Namecheap) بـ IP السيرفر،
ويفضّل تحط قدامه Caddy أو Cloudflare عشان يبقى `https`.

---

## بعد الرفع
- **تحديث البرنامج**: أي `git push` على الفرع المربوط → Railway/Render بيعيدوا الرفع لوحدهم.
- **نسخة احتياطية**: انسخ فولدر البيانات (`db.json` و `uploads/`) كل فترة.
- **فحص إن السيرفر شغال**: افتح `/healthz` — المفروض يرد بـ `ok`.
