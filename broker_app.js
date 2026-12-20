import { db } from './firebase-config.js';
import { collection, getDocs, query, where, doc, onSnapshot as __rawOnSnapshot } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";
const onSnapshot = (window.__aqariSnapWrap ? window.__aqariSnapWrap(__rawOnSnapshot, "broker_app") : __rawOnSnapshot);

// 🚀 استقبال أمر التحديث الإجباري لبوابة البروكر
// المستند settings/globalUpdate هو ناقل التحديثات بين الأجهزة وبيتكتب مع كل عملية في النظام،
// فالبوابة كانت بتعمل ريلود مع كل عملية بيع أو تحصيل من أي جهاز. دلوقتي بنعمل ريلود بس لما
// الأدمن يبعت أمر تحديث فعلي (lastUpdate يتغير)، وأول لقطة بتتجاهل عشان الفتحة نفسها ما تعملش ريلود.
let initialBrokerUpdateLoad = true;
let lastBrokerUpdateStamp = null;
onSnapshot(doc(db, 'settings', 'globalUpdate'), (snap) => {
    try {
        if (!snap.exists()) return;
        const d = snap.data() || {};
        if (!d.lastUpdate) return;
        const stamp = String((d.lastUpdate && d.lastUpdate.seconds) || d.lastUpdate);
        if (initialBrokerUpdateLoad) { initialBrokerUpdateLoad = false; lastBrokerUpdateStamp = stamp; return; }
        if (stamp === lastBrokerUpdateStamp) return;
        lastBrokerUpdateStamp = stamp;
        try { sessionStorage.removeItem('realstate_broker_cache_v1'); } catch (e) {}
        window.location.reload();
    } catch (e) {}
});

const BROKER_CACHE_KEY = 'realstate_broker_cache_v1';
const BROKER_CACHE_TTL_MS = 15 * 60 * 1000;

let brokerDataStore = [];
let companyPhone = "201024947378"; // رقم الشركة الأساسي اللي البروكر هيكلمه

const readStorageCache = (key) => {
    try {
        const raw = window.sessionStorage.getItem(key);
        if (!raw) return null;
        return JSON.parse(raw);
    } catch (error) {
        console.warn('Broker cache read failed:', error);
        return null;
    }
};

const writeStorageCache = (key, value) => {
    try {
        window.sessionStorage.setItem(key, JSON.stringify(value));
    } catch (error) {
        console.warn('Broker cache write failed:', error);
    }
};

const isCacheFresh = (entry) => {
    return !!entry && !!entry.timestamp && (Date.now() - entry.timestamp) < BROKER_CACHE_TTL_MS;
};

const esc = (v) => String(v == null ? '' : v).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
// دالة لتنسيق الفلوس
const formatMoney = (num) => new Intl.NumberFormat('en-US').format(num);


/* نفس حقول النسخة العامة — أي حقل تاني ما بيتعرضش ولا بيتخزن في الذاكرة */
const BROKER_FIELDS = ['code', 'area', 'size', 'floor', 'officialFloor', 'finish', 'price', 'priceAtSale', 'paymentPlan'];
const toBrokerDoc = (p, id) => {
    const out = {};
    BROKER_FIELDS.forEach(k => { if (p && p[k] !== undefined && p[k] !== null) out[k] = p[k]; });
    out.status = 'متاح';
    if (id) out.id = id;
    return out;
};

// تحميل الداتا (توفير القراءة: بنسحب "المتاح" و "المسموح للبروكر" فقط)
const loadBrokerData = async (forceRefresh = false) => {
    try {
        if (!forceRefresh) {
            const cached = readStorageCache(BROKER_CACHE_KEY);
            if (cached && Array.isArray(cached.data) && isCacheFresh(cached)) {
                brokerDataStore = cached.data;
                document.getElementById('brokerUnitsCount').innerText = brokerDataStore.length;
                document.getElementById('brokerLoader').classList.add('hidden');
                applyFilters();
                return;
            }
        }

        /* القراءة من النسخة العامة الآمنة (broker_properties) مش من properties:
           properties فيها بيانات المشترين والعمولات وحصص الشركاء، وقراءتها بقت
           للمسجلين بس. النسخة دي فيها الوحدات المنشورة المتاحة وبالحقول اللي
           الصفحة دي بتعرضها بس. */
        const q = query(collection(db, 'broker_properties'),
            where('status', '==', 'متاح')
        );
        
        /* مهلة على القراءة: من غيرها، لو قناة فايربيز علّقت، الصفحة تفضل على اللودر
           والعداد على شرطة للأبد — وده اللي كان بيبان للمستخدم كصفر واثق.
           بعد ٨ ثواني بنعتبرها فشل ونقولها صريحة. */
        const snap = await Promise.race([
            getDocs(q),
            new Promise(function (_, rej) { setTimeout(function () { rej(new Error('aqari/broker-timeout')); }, 8000); })
        ]);
        brokerDataStore = snap.docs.map(d => toBrokerDoc(d.data(), d.id));
        writeStorageCache(BROKER_CACHE_KEY, { data: brokerDataStore, timestamp: Date.now() });
        
        document.getElementById('brokerUnitsCount').innerText = brokerDataStore.length;
        document.getElementById('brokerLoader').classList.add('hidden');
        applyFilters(); // ده هيقوم برسم التابات والجدول بشكل أوتوماتيك
    } catch (error) {
        console.error("Error loading broker data:", error);
        const cnt = document.getElementById('brokerUnitsCount');
        if (cnt) cnt.innerText = '—';
        const isTimeout = String((error && error.message) || '').indexOf('broker-timeout') !== -1;
        /* الرسالة لوحدها كانت طريق مسدود: المهلة بتفشل القراءة، ومفيش حاجة على الصفحة
           بتقرا تاني غير إعادة تحميل الصفحة كلها. الزرار بينده على forceSyncBrokerData
           اللي بيقرا من جديد ومتجاهل الكاش. */
        const loader = document.getElementById('brokerLoader');
        if (loader) {
            loader.classList.remove('hidden');
            loader.innerHTML = '<p class="text-red-500 font-bold">' + (isTimeout ? 'تعذر تحميل الوحدات، جرّب تاني.' : 'حدث خطأ في تحميل البيانات. يرجى المحاولة لاحقاً.') + '</p>'
                + '<button type="button" id="brokerRetryBtn" class="mt-3 px-5 py-2 rounded-full text-xs font-black bg-blue-600 hover:bg-blue-500 text-white border border-blue-500 shadow-md">إعادة المحاولة</button>';
            const retryBtn = document.getElementById('brokerRetryBtn');
            if (retryBtn) retryBtn.onclick = function () {
                loader.innerHTML = '<p class="text-slate-400 font-bold">جاري تحميل الوحدات…</p>';
                window.forceSyncBrokerData();
            };
        }
    }
};

let activeBrokerTab = 'الكل'; // التاب النشط افتراضياً

// 1. رسم التابات (العمارات)
const renderBrokerTabs = () => {
    const tabsContainer = document.getElementById('brokerTabsContainer');
    if (!tabsContainer) return;

    // استخراج أسماء العمارات المتاحة فقط
    let areas = [...new Set(brokerDataStore.map(p => String(p.area || 'أخرى')))];

    let tabsHtml = `<button onclick="window.filterBrokerArea('الكل')" class="px-5 py-2 rounded-full text-xs font-black transition-all shadow-md border ${activeBrokerTab === 'الكل' ? 'bg-blue-600 text-white border-blue-500' : 'bg-slate-800 text-slate-400 border-slate-700 hover:border-blue-500 hover:text-blue-400'}">الكل</button>`;

    areas.forEach(area => {
        tabsHtml += `<button onclick="window.filterBrokerArea(${esc(JSON.stringify(String(area)))})" class="px-5 py-2 rounded-full text-xs font-black transition-all shadow-md border ${activeBrokerTab === area ? 'bg-blue-600 text-white border-blue-500' : 'bg-slate-800 text-slate-400 border-slate-700 hover:border-blue-500 hover:text-blue-400'}">${esc(area)}</button>`;
    });

    tabsContainer.innerHTML = tabsHtml;
};

// 2. تفعيل ضغطة التاب
window.filterBrokerArea = (area) => {
    activeBrokerTab = area;
    applyFilters();
};

// 3. فلترة الداتا (بحث + نوع + تابات) + ترتيب ذكي للأدوار
const applyFilters = () => {
    const search = document.getElementById('brokerSearch').value.toLowerCase();
    const type = document.getElementById('brokerTypeFilter').value;
    
    let filtered = brokerDataStore.filter(p => {
        const matchesSearch = String(p.code ?? '').toLowerCase().includes(search) || String(p.area ?? '').toLowerCase().includes(search);
        let typeStr = String(p.floor ?? '').includes('محل') || String(p.floor ?? '').includes('تجار') || String(p.floor ?? '').includes('ادار') || String(p.floor ?? '').includes('مكتب') ? 'تجاري' : 'سكني';
        const matchesType = type === 'الكل' || type === typeStr;
        const matchesTab = activeBrokerTab === 'الكل' || String(p.area || 'أخرى') === activeBrokerTab;
        
        return matchesSearch && matchesType && matchesTab;
    });

    // 🧠 خوارزمية ذكية لترتيب الأدوار بالعربي (أرضي، أول، ثاني...)
    const floorWeights = {
        'بدروم': -1, 'بيزمنت': -1,
        'ارضي': 0, 'أرضي': 0, 'الارضي': 0, 'الأرضي': 0, 'ارضى': 0, 'الأرضى': 0, 'الارضى': 0,
        'اول': 1, 'أول': 1, 'الاول': 1, 'الأول': 1,
        'ثاني': 2, 'الثاني': 2, 'ثانى': 2, 'الثانى': 2,
        'ثالث': 3, 'الثالث': 3,
        'رابع': 4, 'الرابع': 4, 'الرابع': 4,
        'خامس': 5, 'الخامس': 5,
        'سادس': 6, 'السادس': 6,
        'سابع': 7, 'السابع': 7,
        'ثامن': 8, 'الثامن': 8,
        'تاسع': 9, 'التاسع': 9,
        'عاشر': 10, 'العاشر': 10
    };

    const getFloorWeight = (floorStr) => {
        if (!floorStr) return 99; // لو مفيش دور مسجل يرميه في الآخر
        for (let key in floorWeights) {
            if (String(floorStr).includes(key)) return floorWeights[key];
        }
        return 99; // لو دور مش معروف يرميه في الآخر
    };

    filtered.sort((a, b) => {
        // 1. الترتيب الأساسي بالدور
        let weightA = getFloorWeight(a.officialFloor || a.floor);
        let weightB = getFloorWeight(b.officialFloor || b.floor);
        
        if (weightA !== weightB) {
            return weightA - weightB;
        }
        
        // 2. لو نفس الدور، يرتبهم أبجدياً أو بالرقم حسب كود الوحدة
        return String(a.code ?? '').localeCompare(String(b.code ?? ''), 'ar', { numeric: true });
    });
    
    renderBrokerTabs(); // تحديث ألوان التابات
    renderBrokerGrid(filtered); // رسم الجدول
};

// 4. رسم الجدول الفخم للشقق
const renderBrokerGrid = (data) => {
    const tableContent = document.getElementById('brokerTableContent');
    const tableWrapper = document.getElementById('brokerTableWrapper');
    
    tableWrapper.classList.remove('hidden'); // إظهار الجدول

    if (data.length === 0) {
        tableContent.innerHTML = '<div class="text-center text-slate-400 py-12 font-bold text-sm">لا توجد وحدات مطابقة في هذه العمارة.</div>';
        return;
    }

    // هيدر الجدول (لأجهزة الكمبيوتر)
    let html = `
        <div class="hidden md:flex justify-between p-4 bg-slate-900/80 text-[11px] text-blue-300 font-black border-b border-slate-700">
            <div class="w-1/6 text-right">كود الوحدة</div>
            <div class="w-1/6 text-center">النوع</div>
            <div class="w-1/6 text-center">المساحة / الدور</div>
            <div class="w-1/6 text-center">التشطيب</div>
            <div class="w-1/6 text-center">السعر الإجمالي</div>
            <div class="w-1/6 text-left">إجراء</div>
        </div>
    `;

    // رسم صفوف الشقق
    html += data.map((p, index) => {
        let price = Number(p.priceAtSale) || Number(p.price) || 0;
        if (price === 0 && typeof p.price === 'string') price = Number(p.price.replace(/[^0-9\.]+/g, "")) || 0;
        let typeStr = String(p.floor ?? '').includes('محل') || String(p.floor ?? '').includes('تجار') ? 'تجاري' : (String(p.floor ?? '').includes('ادار') || String(p.floor ?? '').includes('مكتب') ? 'إداري' : 'سكني');
        let typeColor = typeStr === 'سكني' ? 'bg-blue-500/10 text-blue-400 border-blue-500/30' : 'bg-amber-500/10 text-amber-400 border-amber-500/30';
        let borderBottom = index !== data.length - 1 ? 'border-b border-slate-700/50' : '';

        return `
        <div class="flex flex-col md:flex-row justify-between items-center p-4 hover:bg-slate-800/50 transition-colors ${borderBottom} gap-4 md:gap-0">
            
            <div class="w-full md:w-1/6 text-right flex flex-col md:block items-center">
                <span class="md:hidden text-[9px] text-slate-500 mb-1">الكود</span>
                <span class="font-black text-white text-sm eng-num">${esc(p.code || '-')}</span>
                ${activeBrokerTab === 'الكل' ? `<span class="block text-[9px] text-slate-400 mt-1">${esc(p.area || 'أخرى')}</span>` : ''}
            </div>
            
            <div class="w-full md:w-1/6 text-center flex flex-col md:block items-center">
                <span class="px-3 py-1 rounded-lg text-[10px] font-black border ${typeColor} shadow-sm">${typeStr}</span>
            </div>
            
            <div class="w-full md:w-1/6 text-center flex flex-col items-center">
                <span class="md:hidden text-[9px] text-slate-500 mb-1">المساحة والدور</span>
                <span class="font-black text-slate-200 text-sm eng-num bg-slate-800 px-2 py-0.5 rounded">${esc(p.size || 0)} م</span>
                <span class="text-[10px] text-slate-400 mt-1 font-bold">${esc(p.officialFloor || p.floor || '-')}</span>
            </div>
            
            <div class="w-full md:w-1/6 text-center flex flex-col md:block items-center">
                <span class="md:hidden text-[9px] text-slate-500 mb-1">التشطيب</span>
                <span class="text-xs text-slate-300 font-bold">${esc(p.finish || '-')}</span>
            </div>
            
            <div class="w-full md:w-1/6 text-center flex flex-col md:block items-center">
                <span class="md:hidden text-[9px] text-slate-500 mb-1">السعر</span>
                <span class="font-black text-emerald-400 eng-num text-[15px]">${formatMoney(price)} ج</span>
            </div>
            
            <div class="w-full md:w-1/6 text-left flex justify-center md:justify-end">
                <button onclick="window.openBrokerDetails(${esc(JSON.stringify(String(p.id)))})" class="w-full md:w-auto bg-slate-700/50 hover:bg-blue-600 text-white px-5 py-2.5 rounded-xl text-[10px] font-black transition-all shadow-sm hover:shadow-blue-900/50 border border-slate-600 hover:border-blue-500 flex items-center justify-center gap-2">
                    <span>التفاصيل والسداد</span> <span class="text-[8px]">▶</span>
                </button>
            </div>
        </div>
        `;
    }).join('');

    tableContent.innerHTML = html;
};

// 5. ربط أحداث البحث
document.getElementById('brokerSearch').addEventListener('input', applyFilters);
document.getElementById('brokerTypeFilter').addEventListener('change', applyFilters);

// فتح المودال وتجهيز الداتا
window.currentBrokerUnitCode = null;
window.openBrokerDetails = (id) => {
    const p = brokerDataStore.find(x => x.id === id);
    if (!p) return;

    window.currentBrokerUnitCode = p.code;
    
    document.getElementById('modCode').innerText = p.code;
    document.getElementById('modArea').innerText = p.area || '-';
    document.getElementById('modSize').innerText = p.size || '0';
    document.getElementById('modFinish').innerText = p.finish || '-';
    
    let price = Number(p.priceAtSale) || Number(p.price) || 0;
    if (price === 0 && typeof p.price === 'string') price = Number(p.price.replace(/[^0-9\.]+/g, "")) || 0;
    document.getElementById('modPrice').innerText = formatMoney(price);

    // معالجة أنظمة السداد بشكل شيك
    const plansContainer = document.getElementById('modPlansContainer');
    let plansHtml = '';
    
    // normalize: text split on '+', arrays used item by item, numbers shown as text, anything else (objects) not shown; stored data is not changed
    const rawPlan = p.paymentPlan;
    const plansList = Array.isArray(rawPlan)
        ? rawPlan.filter(x => typeof x === 'string' || typeof x === 'number').map(x => String(x).trim()).filter(Boolean)
        : ((typeof rawPlan === 'string' || typeof rawPlan === 'number') ? String(rawPlan).split('+').map(x => x.trim()).filter(Boolean) : []);
    if (plansList.length > 0) {
        plansList.forEach(planName => {
            plansHtml += `<div class="bg-slate-900/50 p-3 rounded-xl border border-slate-700/50 text-sm font-bold text-blue-200 flex items-center gap-2"><span>💳</span> ${esc(planName)}</div>`;
        });
    } else {
        plansHtml = '<div class="text-xs text-slate-400 italic p-2">لا توجد أنظمة سداد مسجلة، يرجى الاستفسار.</div>';
    }
    
    plansContainer.innerHTML = plansHtml;
    document.getElementById('brokerDetailsModal').style.display = 'flex';
};

// زرار الواتساب للبروكر
window.contactForBrokerUnit = () => {
    if (!window.currentBrokerUnitCode) return;
    const msg = `أهلاً بك، أنا وسيط عقاري وأستفسر بخصوص الوحدة المتاحة للتعاون (كود: ${window.currentBrokerUnitCode}). هل يمكننا التنسيق؟`;
    const waUrl = `https://wa.me/${companyPhone}?text=${encodeURIComponent(msg)}`;
    window.open(waUrl, '_blank');
};

window.forceSyncBrokerData = () => loadBrokerData(true);

// تشغيل النظام لأول مرة
loadBrokerData();

// 🚀 استقبال الإشارة من نظام الانفنتوري (Auto-Sync بدون استهلاك Firebase)
const syncChannel = new BroadcastChannel('aqari_demo1e387::aqari_sync_channel');
syncChannel.onmessage = (event) => {
    if (event.data && event.data.type === 'UPDATE_BROKER') {
        // فلترة الشقق المتاحة للبروكر فقط من الداتا المبعوثة من التاب الرئيسية
        /* الرسالة جوه نفس الأصل، لكن بنمرر الحقول المسموحة بس عشان الذاكرة ما تشيلش بيانات عملاء */
        const updatedProps = event.data.payload.filter(p => p.status === 'متاح' && p.isPublishedForBroker === true).map(p => toBrokerDoc(p, p.id));
        
        // تحديث الذاكرة فوراً وإعادة الرسم
        brokerDataStore = updatedProps;
        document.getElementById('brokerUnitsCount').innerText = brokerDataStore.length;
        
        // تحديث الـ Cache عشان لو قفل وفتح يفضل محدث
        writeStorageCache(BROKER_CACHE_KEY, { data: brokerDataStore, timestamp: Date.now() });
        
        applyFilters(); 
        console.log('✅ تم التحديث اللحظي لبوابة البروكر من الـ Cache بنجاح!');
    }
};
