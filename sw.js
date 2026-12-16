/* Service worker — تطبيق قابل للتثبيت، من غير أي كاش.
   ده نفس الـworker اللي على نسخة الموظفين، بفرق واحد: عند التفعيل بيمسح كل الكاشات
   اللي الـworker القديم كان عاملها على الأجهزة (shell وملفات النسخ القديمة)، وبعدها
   بياخد السيطرة على الصفحات المفتوحة. السبب: أي جهاز عنده نسخة قديمة متخزنة مش هيتحدث
   لو الكاش فضل مكانه، وده اللي كان بيخلي الجهاز يعلّق على نسخة قديمة.
   مفيش كاش جديد خالص: لا صفحة، لا ملفات. كل طلب بيروح للشبكة زي ما هو. */
'use strict';

self.addEventListener('install', function () {
    try { self.skipWaiting(); } catch (e) {}
});

self.addEventListener('activate', function (e) {
    try {
        e.waitUntil((async function () {
            try {
                var keys = await caches.keys();
                for (var i = 0; i < keys.length; i++) { await caches.delete(keys[i]); }
            } catch (err) {}
            try { await self.clients.claim(); } catch (err) {}
        })());
    } catch (err) {}
});

/* مستمع موجود من غير respondWith: الـworker مش بيتدخل في أي طلب،
   الشبكة بترد بنفسها في كل مرة. */
self.addEventListener('fetch', function () {});
