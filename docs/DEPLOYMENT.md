# دليل البناء والنشر ومزامنة البيئات — مداد الرحمن

## 1. الروابط الرسمية للبيئات

- **بيئة التطوير (Dev):** `https://ais-dev-q4fp6f6qg632wa3t5jtenp-20665452975.europe-west2.run.app`
- **بيئة النشر المشتركة (Pre / Deploy):** `https://ais-pre-q4fp6f6qg632wa3t5jtenp-20665452975.europe-west2.run.app`
- **الخادم المحلي:** `http://127.0.0.1:3000` (ووكيل OpenCode المحلي `http://127.0.0.1:4096`)

---

## 2. آلية مزامنة `pre` مع `dev` وتصفير الكاش

1. **توليد حزمة الإنتاج (`dist/`):**
   ```bash
   npm run lint
   npm run build
   ```
   يولّد هذا الأمر الحزمة الكاملة في `dist/` متضمنة:
   - `dist/manifest.webmanifest`
   - `dist/sw.js` مع `cleanupOutdatedCaches: true` و `skipWaiting: true` و `clientsClaim: true`
   - `dist/screenshots/*` وكافة الأيقونات المضغوطة (`pwa-192x192.png`, `pwa-512x512.png`, `pwa-maskable-512x512.png`, `apple-touch-icon.png`, `icon.svg`, `favicon.ico`, `og-banner.jpg`)

2. **سياسات منع الكاش القديم في الخادم (`server.ts`):**
   - تُقدّم `index.html`, `manifest.webmanifest`, `sw.js`, `registerSW.js`, وجميع مسارات `/api/*` مع الترويسة:
     `Cache-Control: no-store, no-cache, must-revalidate, proxy-revalidate`
   - مسار `POST /api/cache/purge` يرسل ترويسة `Clear-Site-Data: "cache"` ويحدّث `cacheEpoch` ويعيد تحديث قائمة نماذج OpenCode.
   - مسار `GET /api/platform/meta` يفحص جاهزية `dist/` ويجري فحص وصول فعلي لكل من رابط `dev` ورابط `pre`.

3. **ملاحظة منصة AI Studio حول رابط `ais-pre`:**
   - داخل AI Studio، يعرض رابط `ais-dev-...` بيئة التطوير مباشرة على المنفذ `3000`.
   - أما رابط `ais-pre-...` فيتم دفعه وتحديثه على Cloud Run عبر زر **Share / Deploy** في شريط AI Studio العلوي؛ بعد إتمام `npm run build` وتصفير الكاش في هذا المستودع، يكفي الضغط على **Share / Publish** في AI Studio ليعكس `ais-pre-...` آخر نسخة متطابقة مع `dev` تماماً.
