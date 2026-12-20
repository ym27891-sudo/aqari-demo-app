/* بوابة الوسطاء: النسخة العامة الآمنة (broker_properties)
   ------------------------------------------------------------------
   المشكلة: بوابة الوسطاء بتقرأ من properties، والمجموعة دي فيها بيانات العملاء
   (أسماء وتليفونات المشترين) والعمولات وحصص الشركاء. لما القراءة اتقفلت على
   المسجلين بس، البوابة وقفت؛ ولو رجعناها مفتوحة بيرجع التسريب.

   الحل: مجموعة تانية اسمها broker_properties فيها الوحدات المنشورة فقط،
   وبالحقول اللي البوابة بتعرضها بس. البوابة تقرأ منها، وهي مجموعة مقصودة
   تكون عامة، ومفيش فيها أي بيانات عميل.

   الحقول دي مش اختيار: دي كل الحقول اللي broker_app.js بيقراها فعلاً
   (code, area, size, floor, officialFloor, finish, price, priceAtSale,
   paymentPlan, status) — أي حقل تاني بيتشال هنا مش بيتشال بالغلط.

   الاستخدام: الملف بيتحمّل في الصفحة اللي فيها features.js (index.html)،
   وبيزامن النسخة مع كل نشر أو إخفاء، وبيوفر rebuild كامل للباك-فيل. */
(function () {
    'use strict';
    if (window.__aqariBrokerProjection) return;
    window.__aqariBrokerProjection = true;

    var COLLECTION = 'broker_properties';
    var MAP_COLLECTION = 'map_properties';
    var SOURCE = 'properties';
    var AVAILABLE = 'متاح';
    var FIELDS = ['code', 'area', 'size', 'floor', 'officialFloor', 'finish', 'price', 'priceAtSale', 'paymentPlan'];
    /* خريطة العملاء بترسم الوحدات من جوه العمارة وبتعرض في الكارت: الكود، المساحة،
       الدور، السعر، والحالة. دي كل الحقول اللي map.html و 6-map.html بيقرواها من
       الوحدة، مفيش غيرها. */
    var MAP_FIELDS = ['code', 'area', 'size', 'floor', 'price', 'status'];
    var lastSynced = new Map(); // id -> بصمة آخر نسخة اتزامنت (لمنع المزامنة المكررة)

    function logErr(e) {
        try { console.error('[broker_projection]', e); } catch (_) { }
        try { if (typeof window.logTechError === 'function') window.logTechError('broker_projection', String((e && e.message) || e)); } catch (_) { }
    }

    /* الحقول المسموحة بس. أي حقل مش في القائمة (اسم المشتري، تليفونه،
       العمولة، حصة الشريك، الملاحظات...) ما بيتنسخش خالص. */
    function projectionFrom(p) {
        var out = {};
        for (var i = 0; i < FIELDS.length; i++) {
            var k = FIELDS[i];
            if (p && p[k] !== undefined && p[k] !== null) out[k] = p[k];
        }
        out.status = AVAILABLE;
        out.updatedAt = Date.now();
        return out;
    }

    /* نسخة الخريطة: نفس فكرة النسخة العامة، بس بالحقول اللي الخريطة بترسمها.
       بتتنشر لأي وحدة ظاهرة على الخريطة (متاح/معلق/محجوز)، مش المنشورة للبروكر بس. */
    function mapProjectionFrom(p) {
        var out = {};
        for (var i = 0; i < MAP_FIELDS.length; i++) {
            var k = MAP_FIELDS[i];
            if (p && p[k] !== undefined && p[k] !== null && p[k] !== '') out[k] = p[k];
        }
        out.updatedAt = Date.now();
        return out;
    }

    function onMap(p) {
        var st = String((p && p.status) || '').trim();
        return st === 'متاح' || st === 'معلق' || st === 'تم الحجز';
    }

    function shouldPublish(p) {
        return !!p && p.status === AVAILABLE && p.isPublishedForBroker === true;
    }

    /* ---- مصالحة عند الفتح (catch-up) ----
       النسخ العامة بتتحدّث من الدوال الستة اللي تحت، ولو أي مسار تعديل جديد يفلت منهم
       النسخة تفضل قديمة من غير ما حد ياخد باله. هنا بنقارن updatedAt في النسخة بختم
       المصدر (statusTimestamp / statusDate / statusDateTime) وبنزامن اللي اتغيّر بس.
       نفس الحدود بالظبط: مش بننشر غير وحدة status متاح ومعاها isPublishedForBroker،
       ومش بنوسّع المجموعة المنشورة، والوحدة اللي بقت مبيعة بتتشال زي ما هي. */
    var CATCHUP_KEY = 'aqari_demo1e387::aqari_broker_catchup_at';
    var CATCHUP_EVERY_MS = 30 * 60 * 1000;

    function toMs(v) {
        if (v === null || v === undefined) return 0;
        if (typeof v === 'number') return v;
        if (typeof v.toMillis === 'function') { try { return v.toMillis(); } catch (e) { return 0; } }
        if (typeof v === 'object' && typeof v.seconds === 'number') return v.seconds * 1000;
        var t = Date.parse(v);
        return isNaN(t) ? 0 : t;
    }

    /* ختم آخر تغيير في المصدر. الأولوية لـstatusTimestamp، وبعده statusDate، وبعده statusDateTime. */
    function srcStamp(p) {
        var cands = [p && p.statusTimestamp, p && p.statusDate, p && p.statusDateTime];
        for (var i = 0; i < cands.length; i++) {
            var t = toMs(cands[i]);
            if (t) return t;
        }
        return 0;
    }

    async function catchUp() {
        var m = await mod();
        var db = (await import('./firebase-config.js')).db;
        var src = await m.getDocs(m.collection(db, SOURCE));
        var curMap = await m.getDocs(m.collection(db, MAP_COLLECTION));
        var curBroker = await m.getDocs(m.collection(db, COLLECTION));
        var mapAt = new Map(), brokerAt = new Map();
        curMap.docs.forEach(function (d) { mapAt.set(d.id, toMs((d.data() || {}).updatedAt)); });
        curBroker.docs.forEach(function (d) { brokerAt.set(d.id, toMs((d.data() || {}).updatedAt)); });
        var res = { scanned: src.size, wrote: 0, removed: 0, unchanged: 0, ids: [] };
        var batch = m.writeBatch(db), ops = 0;
        async function flush() { if (ops > 0) { await batch.commit(); batch = m.writeBatch(db); ops = 0; } }
        for (var i = 0; i < src.docs.length; i++) {
            var d = src.docs[i], id = d.id, p = d.data() || {};
            var stamp = srcStamp(p), pub = shouldPublish(p), on = onMap(p);
            if (pub) {
                var bAt = brokerAt.has(id) ? brokerAt.get(id) : -1;
                if (bAt < stamp) { batch.set(m.doc(db, COLLECTION, id), projectionFrom(p)); ops++; res.wrote++; res.ids.push(id); }
                else res.unchanged++;
            } else if (brokerAt.has(id)) {
                batch.delete(m.doc(db, COLLECTION, id)); ops++; res.removed++;
            }
            if (on) {
                var mAt = mapAt.has(id) ? mapAt.get(id) : -1;
                if (mAt < stamp) { batch.set(m.doc(db, MAP_COLLECTION, id), mapProjectionFrom(p)); ops++; res.wrote++; res.ids.push(id); }
                else res.unchanged++;
            } else if (mapAt.has(id)) {
                batch.delete(m.doc(db, MAP_COLLECTION, id)); ops++; res.removed++;
            }
            if (ops >= 400) await flush();
        }
        await flush();
        return res;
    }

    function catchUpDue() {
        try {
            var last = Number(window.localStorage.getItem(CATCHUP_KEY) || 0);
            return !last || (Date.now() - last) > CATCHUP_EVERY_MS;
        } catch (e) { return false; }
    }

    function maybeCatchUp() {
        try {
            if (!canManage()) return;
            if (!catchUpDue()) return;
            try { window.localStorage.setItem(CATCHUP_KEY, String(Date.now())); } catch (e) { }
            catchUp().catch(logErr);
        } catch (e) { logErr(e); }
    }

    /* ---- متابعة التغيير اللحظي ----
       اللف حول الدوال الستة بيفوّت أي مسار تعديل جديد أو أي دالة بتتعاد كتابتها.
       الأسلم إننا نراقب المخزون نفسه: auth.js بيحدّث window.dataStore مع كل تغيير
       جاي من السيرفر من أي جهاز، فبنقارن بصمة كل وحدة كل ٣ ثواني ونزامن اللي اتغيّر
       بس. الكشف صفر قراءات (مقارنة في الذاكرة)، وكل وحدة اتغيّرت بتكلّف قراءة واحدة
       على وثيقتها + كتابة أو مسح في النسختين. */
    var WATCH_MS = 3000;
    var watchSeen = null;
    var watchQueue = [], watchBusy = false;

    function unitSig(p) {
        return [p && p.status, p && p.price, p && p.priceAtSale, p && p.paymentPlan,
                p && p.code, p && p.area, p && p.size, p && p.floor,
                p && p.officialFloor, p && p.finish, p && p.isPublishedForBroker].join('\u0001');
    }

    function enqueue(id) { if (watchQueue.indexOf(id) === -1) watchQueue.push(id); }

    async function drainQueue() {
        if (watchBusy) return;
        watchBusy = true;
        try {
            while (watchQueue.length) {
                var id = watchQueue.shift();
                try { await sync(id); } catch (e) { logErr(e); }
            }
        } finally { watchBusy = false; }
    }

    function watchTick() {
        try {
            if (!canManage()) return;
            var arr = Array.isArray(window.dataStore) ? window.dataStore : null;
            if (!arr) return;
            var now = new Map();
            for (var i = 0; i < arr.length; i++) {
                var p = arr[i];
                if (!p || !p.id) continue;
                now.set(p.id, unitSig(p));
            }
            if (!watchSeen) { watchSeen = now; return; }
            var changed = [];
            now.forEach(function (sig, id) {
                var prev = watchSeen.get(id);
                if (prev !== undefined && prev === sig) return;
                if (lastSynced.get(id) === sig) return;
                changed.push(id);
            });
            watchSeen.forEach(function (sig, id) {
                if (!now.has(id)) changed.push(id);
            });
            watchSeen = now;
            if (!changed.length) return;
            changed.forEach(enqueue);
            drainQueue();
        } catch (e) { logErr(e); }
    }

    async function mod() {
        return import('https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js');
    }

    /* مزامنة وحدة واحدة: تنشر لو المفروض تتنشر، وتشيل لو اتخفيت أو اتباعت. */
    async function sync(id) {
        try {
            var m = await mod();
            var db = (await import('./firebase-config.js')).db;
            var snap = await m.getDoc(m.doc(db, SOURCE, String(id)));
            if (!snap.exists()) {
                await m.deleteDoc(m.doc(db, COLLECTION, String(id)));
                await m.deleteDoc(m.doc(db, MAP_COLLECTION, String(id)));
                return 'removed';
            }
            var data = snap.data();
            lastSynced.set(String(id), unitSig(data));
            if (shouldPublish(data)) await m.setDoc(m.doc(db, COLLECTION, String(id)), projectionFrom(data));
            else await m.deleteDoc(m.doc(db, COLLECTION, String(id)));
            if (onMap(data)) await m.setDoc(m.doc(db, MAP_COLLECTION, String(id)), mapProjectionFrom(data));
            else await m.deleteDoc(m.doc(db, MAP_COLLECTION, String(id)));
            return shouldPublish(data) || onMap(data) ? 'written' : 'removed';
        } catch (e) { logErr(e); return 'error'; }
    }

    /* باك-فيل / إصلاح كامل: يقرا كل الوحدات ويكتب النسخة من الأول.
       بيتنادى مرة بعد النشر، أو لو النسخة بقت قديمة. */
    async function rebuild() {
        var m = await mod();
        var db = (await import('./firebase-config.js')).db;
        var src = await m.getDocs(m.collection(db, SOURCE));
        var pub = src.docs.filter(function (d) { return shouldPublish(d.data()); });
        var keep = {};
        pub.forEach(function (d) { keep[d.id] = true; });
        var mapPub = src.docs.filter(function (d) { return onMap(d.data()); });
        var mapKeep = {};
        mapPub.forEach(function (d) { mapKeep[d.id] = true; });
        var curMap = await m.getDocs(m.collection(db, MAP_COLLECTION));
        var staleMap = curMap.docs.filter(function (d) { return !mapKeep[d.id]; });
        var cur = await m.getDocs(m.collection(db, COLLECTION));
        var stale = cur.docs.filter(function (d) { return !keep[d.id]; });

        var written = 0, removed = 0, mapWritten = 0, mapRemoved = 0, batch = m.writeBatch(db), ops = 0;
        async function flush() { if (ops > 0) { await batch.commit(); batch = m.writeBatch(db); ops = 0; } }
        for (var i = 0; i < stale.length; i++) {
            batch.delete(m.doc(db, COLLECTION, stale[i].id)); ops++; removed++;
            if (ops >= 400) await flush();
        }
        for (var j = 0; j < pub.length; j++) {
            batch.set(m.doc(db, COLLECTION, pub[j].id), projectionFrom(pub[j].data())); ops++; written++;
            if (ops >= 400) await flush();
        }
        for (var k = 0; k < staleMap.length; k++) {
            batch.delete(m.doc(db, MAP_COLLECTION, staleMap[k].id)); ops++; mapRemoved++;
            if (ops >= 400) await flush();
        }
        for (var q = 0; q < mapPub.length; q++) {
            batch.set(m.doc(db, MAP_COLLECTION, mapPub[q].id), mapProjectionFrom(mapPub[q].data())); ops++; mapWritten++;
            if (ops >= 400) await flush();
        }
        await flush();
        return { scanned: src.size, written: written, removed: removed, mapWritten: mapWritten, mapRemoved: mapRemoved };
    }

    window.brokerProjection = {
        projectionFrom: projectionFrom, mapProjectionFrom: mapProjectionFrom,
        shouldPublish: shouldPublish, onMap: onMap, sync: sync, rebuild: rebuild, catchUp: catchUp, srcStamp: srcStamp, watchTick: watchTick, unitSig: unitSig,
        fields: FIELDS.slice(), mapFields: MAP_FIELDS.slice()
    };

    /* ---- التوصيل بمسارات النشر الموجودة ----
       مش بنلمس features.js: بنلف الدوال الموجودة بعد ما تتعرّف. لو الدالة
       مش موجودة (صفحة تانية) اللف بيتجاهلها بهدوء. */
    /* اللف بيفضل شغال: فيه دوال في النظام بتتعاد كتابتها بعد التحميل
       (handleStatusChangeTrigger و savePriceByAdmin اتعادوا مرة على الأقل)،
       فأي نسخة جديدة بتتلف من أول وجديد. الفلاج بيمنع اللف المكرر. */
    function wrapAsync(name, after, before) {
        function install() {
            var fn = window[name];
            if (typeof fn !== 'function' || fn.__brokerWrapped) return;
            var wrapped = async function () {
                var args = arguments;
                var pre;
                try { if (before) pre = before(args); } catch (e) { logErr(e); }
                var res;
                try { res = await fn.apply(this, args); }
                catch (e) { logErr(e); throw e; }
                try { await after(args, res, pre); } catch (e) { logErr(e); }
                return res;
            };
            wrapped.__brokerWrapped = true;
            window[name] = wrapped;
        }
        install();
        setInterval(install, 1000);
    }

    /* نشر/إخفاء وحدة واحدة */
    wrapAsync('toggleBrokerPublish', async function (args) { await sync(args[0]); });

    /* تعديل السعر: كل مسارات تعديل السعر بتمر من savePriceByAdmin
       (زر تعديل السعر في الجدول، ومن التقرير الإداري عن طريق openEditPrice).
       الدالة دي بتكتب price و priceAtSale و paymentPlan، وكلهم في النسخة العامة. */
    wrapAsync('savePriceByAdmin', async function () { await sync(window.currentAdminPriceId); });

    /* تغيير الحالة: لما الوحدة تتحجز أو تتباع لازم تخرج من البوابة فوراً */
    wrapAsync('handleStatusChangeTrigger', async function (args) { await sync(args[0]); });

    /* حجز وحدة من فورم الحجز: الوحدة بتتقرا من نفس المصدر اللي الفورم بيقرا منه،
       وقبل الحفظ لأن النافذة بتتقفل بعده */
    wrapAsync('saveReservationForm', async function (args, res, propId) {
        if (propId) { try { await sync(propId); } catch (e) { logErr(e); } }
    }, function () {
        var el = document.getElementById('res_propId');
        return (el && el.value) || window.currentStatusPropId;
    });

    /* نشر/إخفاء مجمع: بناخد الوحدات المختارة قبل النداء وبنزامنها بعده */
    (function () {
        var picked = [];
        var tries = 0;
        var t = setInterval(function () {
            tries++;
            var fn = window.executeSelectedBulkBroker;
            if (typeof fn === 'function' && !fn.__brokerWrapped) {
                var wrapped = async function () {
                    try {
                        picked = Array.prototype.map.call(document.querySelectorAll('.prop-checkbox:checked'), function (c) { return c.value; });
                    } catch (e) { picked = []; }
                    var res = await fn.apply(this, arguments);
                    for (var i = 0; i < picked.length; i++) { try { await sync(picked[i]); } catch (e) { logErr(e); } }
                    return res;
                };
                wrapped.__brokerWrapped = true;
                window.executeSelectedBulkBroker = wrapped;
                clearInterval(t);
            } else if (tries > 600) { clearInterval(t); }
        }, 250);
    })();

    /* حذف/أرشفة وحدة: لو كانت منشورة تتشال من البوابة */
    wrapAsync('deleteProperty', async function (args) { await sync(args[0]); });

    /* ---- زرار إصلاح النسخة، جنب أزرار البروكر الموجودة ----
       بيظهر للأدمن أو للي معاه canManageBrokerPortal بس. الفكرة إن البوابة لو
       بقت قديمة (سعر قديم مثلاً) يقدر يصلّحها من غير ما يستنى حد. */
    function canManage() {
        try {
            return window.currentUserRole === 'admin' || !!(window.myPermissions && window.myPermissions.canManageBrokerPortal);
        } catch (e) { return false; }
    }

    async function runRebuild() {
        var btn = document.getElementById('btnBrokerProjectionRebuild');
        if (btn) { btn.disabled = true; btn.textContent = '⏳ جاري التحديث...'; }
        try {
            var r = await rebuild();
            var msg = 'تم تحديث النسخ العامة: ' + r.written + ' وحدة للبروكر و' + r.mapWritten + ' وحدة للخريطة، من ' + r.scanned + ' وحدة (اتشال ' + r.removed + ' من البروكر و' + r.mapRemoved + ' من الخريطة).';
            if (window.showToast) window.showToast(msg, 'success'); else alert(msg);
        } catch (e) {
            logErr(e);
            var bad = 'تعذر تحديث بوابة الوسطاء: ' + ((e && e.message) || e);
            if (window.showToast) window.showToast(bad, 'error'); else alert(bad);
        } finally {
            if (btn) { btn.disabled = false; btn.textContent = '🔄 تحديث بوابة الوسطاء'; }
        }
    }
    window.rebuildBrokerProjection = runRebuild;

    function injectRebuildButton() {
        try {
            var existing = document.getElementById('btnBrokerProjectionRebuild');
            if (existing) { existing.style.display = canManage() ? '' : 'none'; return; }
            var anchor = document.getElementById('btnBulkBrokerHide') || document.getElementById('btnBulkBrokerPub');
            if (!anchor || !anchor.parentNode) return;
            var b = document.createElement('button');
            b.id = 'btnBrokerProjectionRebuild';
            b.type = 'button';
            b.className = 'bg-slate-600 hover:bg-slate-700 text-white px-3 py-2 rounded-xl text-xs font-black transition shadow-sm border border-slate-400';
            b.textContent = '🔄 تحديث النسخ العامة';
            b.title = 'يعيد بناء نسخة بوابة الوسطاء ونسخة الخريطة من الوحدات، بالحقول المسموحة بس';
            b.style.display = canManage() ? '' : 'none';
            b.addEventListener('click', function (ev) {
                ev.preventDefault();
                if (!canManage()) return;
                if (!confirm('هيتعاد بناء نسخة البروكر ونسخة الخريطة من الوحدات. تكمل؟')) return;
                runRebuild();
            });
            anchor.parentNode.insertBefore(b, anchor.nextSibling);
        } catch (e) { logErr(e); }
    }
    setInterval(injectRebuildButton, 1500);
    window.addEventListener('load', injectRebuildButton);

    /* المصالحة بتشتغل مرة كل نص ساعة على الأكثر، وللدور اللي معاه صلاحية إدارة البوابة بس،
       عشان ما تعملش قراءات زيادة لكل موظف بيفتح الصفحة. */
    setInterval(maybeCatchUp, 6000);
    setInterval(watchTick, WATCH_MS);
    window.addEventListener('load', function () { setTimeout(maybeCatchUp, 5000); });
})();
