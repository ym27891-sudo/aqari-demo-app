// إضافة عمارة بوحداتها: تيمبلت إكسيل + جدول داخل الموقع + معاينة قبل أي حفظ (الأدمن أو صلاحية canAddProp)
// v3: يضيف الجديد ويدمج/يحدّث الوحدات الموجودة (بيانات الوحدة فقط، بدون بيانات البيع) بمعاينة لكل صف، ونسخة تراجع قبل أي كتابة. + أداة مسح وحدات عمارة مع الاحتفاظ بالمسجّل عليها بيانات.
import { db, auth } from './firebase-config.js';
import { collection, addDoc, doc, writeBatch, Timestamp } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";

const COLS = [
    { k: 'zone', h: 'المنطقة', w: 90 },
    { k: 'compound', h: 'الكومباوند / المشروع', w: 120 },
    { k: 'building', h: 'العمارة', w: 90 },
    { k: 'code', h: 'كود الوحدة *', w: 80 },
    { k: 'type', h: 'النوع * (سكني / إداري / تجاري)', w: 110 },
    { k: 'floor', h: 'الدور الرسمي', w: 100 },
    { k: 'license', h: 'دور الرخصة', w: 90 },
    { k: 'size', h: 'المساحة *', w: 70 },
    { k: 'price', h: 'السعر الإجمالي', w: 100 },
    { k: 'unitPrice', h: 'سعر المتر', w: 80 },
    { k: 'maint', h: 'الصيانة', w: 80 },
    { k: 'garage', h: 'الجراج', w: 70 },
    { k: 'finish', h: 'التشطيب', w: 90 },
    { k: 'view', h: 'الفيو / المميزات', w: 100 },
    { k: 'plan', h: 'نظام السداد', w: 100 },
    { k: 'status', h: 'الحالة (متاح افتراضياً)', w: 100 }
];

const toEng = (s) => String(s ?? '').replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d));
const nz = (s) => toEng(s).trim().replace(/\s+/g, ' ');
const normTxt = (s) => nz(s).toLowerCase().replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/[\u064B-\u065F\u0640]/g, '');
const areaKey = (a) => String(a || '').trim().replace(/[\s\u0640]+/g, '').replace(/[أإآ]/g, 'ا').replace(/ڪ/g, 'ك').replace(/هـ/g, 'ه').toLowerCase();
const codeKey = (c) => { let s = String(c || '').trim(); const i = s.indexOf(')'); if (i >= 0 && i < s.length - 1) s = s.slice(i + 1); return s.replace(/[\s\-_.\u0640]+/g, '').toLowerCase(); };
const normArea = (a) => (typeof window.normalizeBuildingAreaName === 'function' ? window.normalizeBuildingAreaName(String(a || '').trim()) : String(a || '').trim().replace(/\s+/g, ' '));
const num = (v) => {
    if (v === null || v === undefined || v === '') return 0;
    let s = toEng(v).trim();
    if (s.includes('.') && s.split('.')[1].length === 3) s = s.replace('.', '');
    return parseFloat(s.replace(/,/g, '').replace(/[^0-9.]+/g, '')) || 0;
};
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (n) => (Number(n) || 0).toLocaleString('en-US');

const TYPES = [
    { test: /سكن/, label: 'سكنى', prefix: '' },
    { test: /ادار/, label: 'ادارى', prefix: 'ادارى' },
    { test: /تجار|محل/, label: 'تجارى', prefix: 'تجارى' }
];
const mapType = (raw) => { const t = normTxt(raw); return TYPES.find(x => x.test.test(t)) || null; };
const mapStatus = (raw) => {
    const t = normTxt(raw);
    if (!t) return { status: 'متاح', note: '' };
    if (t.includes('متاح') && !t.includes('غير')) return { status: 'متاح', note: '' };
    if (t.includes('شريك') || t.includes('معلق') || t.includes('هولد') || t.includes('hold') || t.includes('غير متاح')) return { status: 'معلق', note: '' };
    if (t.includes('حجز') || t.includes('محجوز')) return { status: 'تم الحجز', note: 'الحالة محجوز: تأكد إن ده مقصود لعمارة جديدة' };
    if (t.includes('مباع') || t.includes('بيع') || t.includes('تعاقد')) return { status: 'تم البيع', note: 'الحالة مباع: تأكد إن ده مقصود لعمارة جديدة' };
    return { status: 'متاح', note: '' };
};

// ---------- التيمبلت ----------
window.downloadBuildingExcelTemplate = async () => {
    if (typeof XLSX === 'undefined') return alert('مكتبة الإكسيل غير محملة حالياً.');
    const head = COLS.map(c => c.h);
    const widths = COLS.map(c => Math.max(9, Math.round(c.w / 7) + 8));
    const ex = [
        ['مثال — حي الواحة', 'مشروع جنات', '201 ب', 'A101', 'إداري', 'الأول', '', 64, 1344000, 21000, 75000, '', 'نصف تشطيب', 'ناصية', '', 'متاح'],
        ['مثال — حي الواحة', 'مشروع جنات', '201 ب', 'R201', 'سكني', 'الثاني', '', 150, 2625000, 17500, '', '', 'طوب أحمر', '', '', 'متاح']
    ];
    const help = [
        'الأعمدة الإلزامية: العمارة، كود الوحدة، النوع، المساحة.',
        'المنطقة والكومباوند/المشروع اختياريين. لو فاضيين تفضل العمارة مستقلة ومفيش حاجة بتتعمل لوحدها.',
        'لو اسم المنطقة أو الكومباوند موجود بنربط بيه بالاسم. لو مش موجود بيظهر في المعاينة بعلامة (جديد)، وبيتعمل بس لأنك كتبته في الشيت.',
        'اكتب نفس المنطقة ونفس الكومباوند في كل صفوف العمارة الواحدة. صفوف العمارة الواحدة اللي فيها اختلاف بتترفض.',
        'النوع: اكتب سكني أو إداري أو تجاري فقط.',
        'الحالة: اتركها فاضية لتكون متاح، أو اكتب متاح / معلق.',
        'سعر المتر: لو فاضي يتحسب من السعر الإجمالي ÷ المساحة. لو السعر الإجمالي فاضي ويوجد سعر متر يتحسب السعر.',
        'الوحدات الموجودة بالفعل (نفس العمارة ونفس الكود، بغض النظر عن البادئة مثل 137(ك)) بتتحدّث بدل ما تتكرر، وبيانات البيع ما بتتلمسش.',
        'الصفوف الملوّنة فوق أمثلة للشكل بس. أي صف أول خانة فيه كلمة «مثال» البرنامج بيتخطاه — امسحهم أو سيبهم، مش هيتسجلوا.',
        'لن يتم حفظ أي شيء قبل شاشة المعاينة وزر التأكيد.'
    ];
    const opts = {
        sheet: 'العمارة',
        title: 'تيمبلت إضافة عمارة بوحداتها',
        subtitle: 'الصفوف الملوّنة أمثلة للشكل بس — البرنامج بيتخطى أي صف أول خانة فيه كلمة «مثال». المنطقة والكومباوند اختياريين: فاضيين = عمارة مستقلة.',
        head, widths, rows: ex, money: [7, 8, 9, 10, 11], help, helpName: 'تعليمات'
    };
    if (window.XlStyle && window.XlStyle.template) {
        try { await window.XlStyle.template(opts, 'تيمبلت_إضافة_عمارة.xlsx'); return; }
        catch (e) { console.warn('styled template failed, using plain', e); }
    }
    const ws = XLSX.utils.aoa_to_sheet([head, ...ex]);
    ws['!cols'] = widths.map(w => ({ wch: w }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'العمارة');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['تعليمات تعبئة تيمبلت العمارات'], ...help.map(h => [h])]), 'تعليمات');
    XLSX.writeFile(wb, 'تيمبلت_إضافة_عمارة.xlsx');
};

// ---------- قراءة ملف الإكسيل ----------
const HEAD_MATCH = {
    zone: h => h.includes('منطق') || h === 'حي' || h === 'الحي',
    compound: h => h.includes('كومباوند') || h.includes('كمبوند') || h.includes('كومبوند') || h.includes('مشروع'),
    building: h => h.includes('عماره') || h.includes('مبني'),
    code: h => h.includes('كود') || h.includes('رقمالوحده') || h === 'الوحده',
    type: h => h.includes('نوع'),
    floor: h => (h.includes('دور') && !h.includes('رخص')) || h.includes('رسمي'),
    license: h => h.includes('رخص'),
    size: h => h.includes('مساح'),
    unitPrice: h => h.includes('سعرالمتر') || (h.includes('متر') && !h.includes('مساح')),
    price: h => h.includes('اجمالي') || (h.includes('سعر') && !h.includes('متر')),
    maint: h => h.includes('صيانه') || h.includes('مرافق'),
    garage: h => h.includes('جراج') || h.includes('باكيه'),
    finish: h => h.includes('تشطيب'),
    view: h => h.includes('فيو') || h.includes('تميز') || h.includes('واجه'),
    plan: h => h.includes('سداد') || h.includes('دفع') || h.includes('تقسيط') || h.includes('نظام'),
    status: h => h.includes('حال')
};
const parseSheetRows = (rows) => {
    const clean = (h) => normTxt(h).replace(/[\s*()\/]/g, '');
    let hi = rows.findIndex(r => Array.isArray(r) && r.some(c => /كود/.test(String(c))) && r.some(c => /عمار|مبن|منطق/.test(String(c))));
    if (hi < 0) hi = rows.findIndex(r => Array.isArray(r) && r.some(c => /كود/.test(String(c))));
    if (hi < 0) throw new Error('مش لاقي صف العناوين (لازم عمود "كود الوحدة"). استخدم التيمبلت.');
    const heads = rows[hi].map(clean);
    const idx = {}; const taken = new Set();
    ['code', 'zone', 'compound', 'building', 'unitPrice', 'license', 'type', 'size', 'price', 'maint', 'garage', 'finish', 'view', 'plan', 'status', 'floor'].forEach(k => {
        const i = heads.findIndex((h, n) => !taken.has(n) && h && HEAD_MATCH[k](h));
        idx[k] = i; if (i >= 0) taken.add(i);
    });
    const out = [];
    out.examples = 0;
    for (let r = hi + 1; r < rows.length; r++) {
        const row = rows[r];
        if (!Array.isArray(row) || row.every(c => String(c ?? '').trim() === '')) continue;
        if (String(row[0] ?? '').indexOf('مثال') === 0) { out.examples++; continue; }
        const o = {};
        COLS.forEach(c => { o[c.k] = idx[c.k] >= 0 ? (row[idx[c.k]] ?? '') : ''; });
        o._row = r + 1;
        out.push(o);
    }
    return out;
};

// ---------- التحقق ----------
// وحدة "عليها بيانات" = أي سجل بيع/حجز/عمولة/أقساط/مشتري. هذي لا تتمسح ولا يتغير سعرها/مساحتها/حالتها إلا بتأشير صريح
const DATA_STATUS = ['تم البيع', 'تم الحجز', 'محجوز', 'تعاقد', 'تم التعاقد'];
const dataReasons = (d) => {
    const r = [];
    if (!d) return r;
    if (d.buyerName || d.buyerPhone) r.push('مشتري');
    if (d.salesName || d.agentName) r.push('سيلز');
    if (d.salesComm || d.tlComm || d.agentCommission || d.brokerCommission || d.commission || d.salesCommission || d.teamCommission) r.push('عمولة');
    if (d.contractDate || d.saleDate || d.priceAtSale) r.push('تاريخ تعاقد/بيع');
    if (Array.isArray(d.installmentsSchedule) && d.installmentsSchedule.length) r.push('أقساط');
    if (d.teamName || d.dealTeamId) r.push('فريق/صفقة');
    if (d.commissionSource) r.push('مصدر عمولة');
    if (d.isCommPaid === true) r.push('عمولة مدفوعة');
    if (Number(d.downPaymentReceived) > 0) r.push('مقدم مستلم');
    if (DATA_STATUS.includes(d.status)) r.push('الحالة: ' + d.status);
    return r;
};
const sameVal = (f, a, b) => (f === 'size' || f === 'price' || f === 'unitPrice') ? Number(a || 0) === Number(b || 0) : String(a ?? '') === String(b ?? '');
const LABELS = { zone: 'المنطقة', compound: 'الكومباوند', floor: 'الدور', officialFloor: 'الدور الرسمي', licenseFloor: 'دور الرخصة', unitType: 'النوع', size: 'المساحة', price: 'السعر', unitPrice: 'سعر المتر', status: 'الحالة' };
const RISKY = ['size', 'price', 'unitPrice', 'status'];

const validate = (rows, defaultBuilding, existing) => {
    const seen = new Map();
    const results = [];
    // نفس العمارة لازم يكون لها نفس المنطقة/الكومباوند في كل صفوفها
    const chainSets = new Map();
    rows.forEach((raw) => {
        const b = nz(raw.building) || nz(defaultBuilding); if (!b) return;
        const k = areaKey(normArea(b)); const sig = areaKey(nz(raw.zone)) + '|' + areaKey(nz(raw.compound));
        if (!chainSets.has(k)) chainSets.set(k, new Set()); chainSets.get(k).add(sig);
    });
    rows.forEach((raw, i) => {
        const res = { n: raw._row || (i + 1), reasons: [], warns: [], state: 'new', data: null, view: {}, match: null, safe: {}, risky: {}, diffs: [], likely: null };
        const buildingRaw = nz(raw.building) || nz(defaultBuilding);
        const code = nz(raw.code);
        res.view = { building: buildingRaw, code, type: nz(raw.type), size: num(raw.size), price: num(raw.price) };
        if (!buildingRaw) res.reasons.push('اسم العمارة فاضي');
        if (!code) res.reasons.push('كود الوحدة فاضي');
        const tp = mapType(raw.type);
        if (!tp) res.reasons.push('النوع لازم يكون سكني أو إداري أو تجاري');
        const size = num(raw.size);
        if (!(size > 0)) res.reasons.push('المساحة فاضية أو صفر');

        let area = buildingRaw ? normArea(buildingRaw) : '';
        let newBuilding = false;
        if (area) {
            const canon = existing.areas.get(areaKey(area));
            if (canon) { if (canon !== area) res.warns.push('اسم العمارة اتوحّد مع الموجود: ' + canon); area = canon; }
            else newBuilding = true;
        }
        res.view.building = area || buildingRaw;
        res.newBuilding = newBuilding;

        // ---------- المنطقة والكومباوند: فاضي = عمارة مستقلة، ومفيش حاجة بتتعمل غير اللي مكتوب في الشيت ----------
        const zRaw = nz(raw.zone), cRaw = nz(raw.compound);
        let zone = '', compound = '', zNew = false, cNew = false, current = false;
        if (zRaw) { const cz = existing.zones.get(areaKey(zRaw)); if (cz) zone = cz; else { zone = zRaw; zNew = true; } }
        if (cRaw) {
            if (zone && !zNew) {
                const cc = existing.compounds.get(areaKey(zone) + '|' + areaKey(cRaw));
                if (cc) compound = cc;
                else {
                    compound = cRaw; cNew = true;
                    const other = existing.compoundByName.get(areaKey(cRaw));
                    if (other && other.length) res.reasons.push('الكومباوند ' + other[0].compound + ' موجود تحت منطقة ' + other.map(o => o.zone).join(' / ') + ' مش ' + zone + ': صحّح المنطقة أو الاسم');
                }
            } else if (!zone) {
                const o = existing.compoundByName.get(areaKey(cRaw));
                if (o && o.length === 1) { zone = o[0].zone; compound = o[0].compound; res.warns.push('المنطقة اتأخدت من الكومباوند الموجود: ' + zone); }
                else if (o && o.length > 1) res.reasons.push('الكومباوند ' + cRaw + ' موجود تحت أكثر من منطقة (' + o.map(x => x.zone).join(' / ') + '): اكتب المنطقة');
                else { compound = cRaw; cNew = true; }
            } else { compound = cRaw; cNew = true; }
        }
        if (area && chainSets.has(areaKey(area)) && chainSets.get(areaKey(area)).size > 1) res.reasons.push('العمارة دي مكتوب لها منطقة/كومباوند مختلفين (أو فاضيين) في صفوف تانية: وحّد الخانتين في كل صفوفها');
        if (zNew) res.warns.push('منطقة جديدة (' + zone + '): مش موجودة، هتتعمل لأنها مكتوبة في الشيت');
        if (cNew && !(res.reasons.length)) res.warns.push('كومباوند/مشروع جديد (' + compound + '): مش موجود، هيتعمل لأنه مكتوب في الشيت');
        if (!zone && !compound && area && existing.chains.has(areaKey(area))) { const ch = existing.chains.get(areaKey(area)); res.view.chainNow = ch; current = true; }
        res.view.zone = zone; res.view.compound = compound; res.view.zNew = zNew; res.view.cNew = cNew; res.view.current = current;

        let matches = null;
        if (!res.reasons.length) {
            const key = areaKey(area) + '__' + codeKey(code);
            matches = existing.units.get(key) || null;
            if (seen.has(key)) res.reasons.push('الكود مكرر داخل الملف (صف ' + seen.get(key) + ')');
            else {
                seen.set(key, res.n);
                if (matches && matches.length > 1) { res.reasons.push('فيه ' + matches.length + ' وحدات قديمة بنفس الكود (' + matches.map(m => m.data.code).join(' ، ') + '): محتاجة مراجعة يدوية، مش هنخمّن'); res.eyes = true; }
            }
        }

        if (!res.reasons.length) {
            let price = num(raw.price); let up = num(raw.unitPrice);
            const priceGiven = price > 0;
            if (!(price > 0) && up > 0) { price = Math.round(up * size); res.warns.push('السعر الإجمالي اتحسب من سعر المتر × المساحة'); }
            else if (!(price > 0) && !(matches && matches.length === 1)) res.warns.push('السعر فاضي: هتتضاف بسعر 0 وتتعدل بعدين');
            if (price > 0 && up > 0) {
                const exp = price / size;
                if (Math.abs(up - exp) / exp > 0.02) res.warns.push('سعر المتر لا يطابق (السعر ÷ المساحة = ' + fmt(Math.round(exp)) + ' والمكتوب ' + fmt(up) + ')');
            }
            if (!(up > 0)) up = size > 0 && price > 0 ? Math.round(price / size) : 0;
            const st = mapStatus(raw.status);
            let fl = nz(raw.floor) || '-';
            if (tp.prefix && !fl.includes(tp.prefix) && !/محل|مكتب|تجار|ادار|إدار/.test(fl)) fl = fl === '-' ? tp.prefix : tp.prefix + ' - ' + fl;
            res.view.price = price;

            if (matches && matches.length === 1) {
                // ---------- وحدة موجودة: دمج/تحديث بدل الإضافة أو التخطي ----------
                const ex = matches[0].data; const hasData = dataReasons(ex).length > 0;
                res.match = matches[0]; res.hasData = hasData; res.dataWhy = dataReasons(ex);
                res.view.code = code;
                const want = {};
                if (zone || compound) { want.zone = zone; want.compound = compound; }
                if (nz(raw.floor)) { want.floor = fl; want.officialFloor = fl; }
                if (nz(raw.license)) want.licenseFloor = nz(raw.license);
                want.unitType = tp.label;
                want.size = size;
                if (priceGiven || (up > 0 && price > 0)) { want.price = price; }
                if (num(raw.unitPrice) > 0 || priceGiven) want.unitPrice = up;
                if (nz(raw.status)) {
                    if (st.status === 'تم البيع') res.warns.push('الشيت بيقول مباع/تعاقد: الحالة ما اتغيّرتش لأن تسجيل بيع محتاج بيانات المشتري (من شاشة المبيعات)');
                    else want.status = st.status;
                }
                for (const f of Object.keys(want)) {
                    if (sameVal(f, ex[f], want[f])) continue;
                    const isRisky = RISKY.includes(f);
                    const bucket = (isRisky && hasData) ? res.risky : res.safe;
                    bucket[f] = want[f];
                    res.diffs.push({ f, from: ex[f], to: want[f], risky: isRisky && hasData });
                }
                if ('zone' in res.safe || 'compound' in res.safe) res.safe.hier = true;
                if (String(ex.code).trim() !== code) res.warns.push('الكود يفضل زي ما هو في التطبيق: ' + ex.code);
                res.state = res.diffs.length ? 'upd' : 'same';
                results.push(res);
                return;
            }

            if (st.note) res.warns.push(st.note);
            // تحذير مكرر محتمل: نفس العمارة والنوع والمساحة والسعر بكود مختلف
            if (price > 0) {
                const lk = existing.shapes.get(areaKey(area) + '|' + tp.label + '|' + size + '|' + price);
                if (lk && lk.length) { res.likely = lk; res.warns.push('تشبه وحدة موجودة بنفس النوع والمساحة والسعر (كود ' + lk.slice(0, 3).join(' ، ') + '): غالباً نفس الوحدة بكود مختلف'); }
            }
            res.data = {
                code, area, size, floor: fl, officialFloor: fl, licenseFloor: nz(raw.license),
                price, unitPrice: up, maintenancePrice: num(raw.maint), garagePrice: num(raw.garage),
                finish: nz(raw.finish) || 'طوب أحمر', view: nz(raw.view), status: st.status,
                isPartnerUnit: false, holdReason: '', paymentPlan: nz(raw.plan), unitType: tp.label,
                sharedFirstPct: 50, zone, compound, hier: true
            };
        }
        res.state = res.reasons.length ? (res.eyes ? 'eyes' : 'reject') : (res.likely ? 'eyes' : (res.warns.length ? 'warn' : 'new'));
        results.push(res);
    });
    return results;
};

// ---------- واجهة ----------
const CSS = `
#bImpOverlay{position:fixed;inset:0;z-index:2147483000;background:rgba(37,48,59,.55);overflow:auto;padding:18px;font-family:Tahoma,Arial,sans-serif;color:#25303b}
#bImpOverlay .bi-panel{max-width:1250px;margin:auto;background:#f7f6f2;border:1px solid #d3cfc6;border-radius:14px;overflow:hidden}
#bImpOverlay .bi-head{padding:11px 16px;font-weight:900;font-size:12px;color:#53606a;background:#e8e5df;border-bottom:1px solid #d3cfc6;display:flex;justify-content:space-between;align-items:center}
#bImpOverlay .bi-body{padding:14px 16px}
#bImpOverlay .bi-btn{display:inline-block;padding:7px 14px;border:1px solid #b9b4a9;border-radius:8px;background:#e8e5df;color:#25303b;font-weight:900;font-size:12px;cursor:pointer;margin-left:6px;margin-bottom:4px}
#bImpOverlay .bi-btn:hover{background:#dcd8cf}
#bImpOverlay .bi-btn.main{background:#25303b;color:#f1efe9;border-color:#25303b}
#bImpOverlay .bi-btn[disabled]{opacity:.45;cursor:not-allowed}
#bImpOverlay table{border-collapse:collapse;background:#fff;width:100%}
#bImpOverlay th{background:#e8e5df;color:#53606a;font-size:10px;padding:6px;border:1px solid #d3cfc6;white-space:nowrap}
#bImpOverlay td{border:1px solid #d3cfc6;padding:0;font-size:11px}
#bImpOverlay td.pv{padding:5px 7px}
#bImpOverlay td.n{text-align:center;color:#53606a;background:#f1efe9;width:28px;padding:4px}
#bImpOverlay td input{width:100%;box-sizing:border-box;border:0;padding:6px;background:transparent;font-size:11px;color:#25303b;font-family:inherit}
#bImpOverlay td input:focus{outline:none}#bImpOverlay td.sel{background:#dfe5e9}#bImpOverlay td.cur{outline:2px solid #25303b;outline-offset:-2px}#bImpOverlay td.editing{background:#fffdf7}#bImpOverlay td input{cursor:cell}
#bImpOverlay tr.upd td{background:#e3ebf2}#bImpOverlay tr.rej td{background:#f0dcd6}#bImpOverlay tr.wrn td{background:#efe6cf}
#bImpOverlay .bi-tag{padding:2px 8px;border-radius:6px;font-weight:900;font-size:10px;border:1px solid #d3cfc6;background:#fff;white-space:nowrap}
#bImpOverlay .bi-sum{display:flex;gap:10px;margin-bottom:10px;flex-wrap:wrap}
#bImpOverlay .bi-sum div{flex:1;min-width:130px;background:#fff;border:1px solid #d3cfc6;border-radius:10px;padding:8px 10px;font-size:11px;color:#53606a}
#bImpOverlay .bi-sum b{display:block;font-size:17px;color:#25303b}
#bImpOverlay small{color:#53606a;font-size:10px}
#bImpOverlay .bi-in{border:1px solid #b9b4a9;border-radius:8px;padding:5px 10px;font-size:12px;background:#fff;color:#25303b;font-weight:900;width:160px}
`;
const root = () => document.getElementById('bImpOverlay');
const closeAll = () => { if (window.__biGridCleanup) { window.__biGridCleanup(); window.__biGridCleanup = null; } const o = root(); if (o) o.remove(); };
const shell = (title, sub) => {
    if (!document.getElementById('bImpStyle')) { const st = document.createElement('style'); st.id = 'bImpStyle'; st.textContent = CSS; document.head.appendChild(st); }
    let o = root();
    if (!o) { o = document.createElement('div'); o.id = 'bImpOverlay'; o.dir = 'rtl'; document.body.appendChild(o); }
    o.innerHTML = `<div class="bi-panel"><div class="bi-head"><span>${esc(title)}</span><span>${esc(sub || '')} <span class="bi-btn" id="biClose" style="margin:0 10px 0 0">إغلاق</span></span></div><div class="bi-body" id="biBody"></div></div>`;
    o.querySelector('#biClose').onclick = closeAll;
    return o.querySelector('#biBody');
};

let gridRows = [];
const emptyRow = () => { const o = {}; COLS.forEach(c => { o[c.k] = ''; }); return o; };
// نفس صلاحية "رفع شيت العمارات" (importExcel) وظهور مجموعة رفع الملفات: الأدمن أو canAddProp
const adminOnly = () => {
    if (window.currentUserRole !== 'admin' && !(window.myPermissions && window.myPermissions.canAddProp)) { alert('عفواً، ليس لديك صلاحية إضافة عمارة بوحداتها (صلاحية إضافة/استيراد الوحدات).'); return false; }
    return true;
};

window.openBuildingImport = () => {
    if (!adminOnly()) return;
    const body = shell('إضافة عمارة بوحداتها', 'للأدمن ومن لديه صلاحية إضافة الوحدات');
    body.innerHTML = `
      <div style="margin-bottom:10px">
        <span class="bi-btn" id="biTpl">تحميل تيمبلت العمارات (Excel)</span>
        <label class="bi-btn">رفع ملف Excel<input type="file" id="biFile" accept=".xlsx,.xls" class="hidden" style="display:none"></label>
        <span class="bi-btn main" id="biGridBtn">فتح الجدول داخل الموقع</span>
      </div>
      <small>الوحدة الموجودة (نفس العمارة والكود) بتتحدّث ببيانات الملف بدل ما تتكرر، وبيانات البيع ما بتتلمسش. كل الملفات والجدول يمرّوا على شاشة معاينة قبل أي حفظ.</small>
      <div id="biGridWrap" style="margin-top:12px"></div>`;
    body.querySelector('#biTpl').onclick = window.downloadBuildingExcelTemplate;
    body.querySelector('#biFile').onchange = (e) => handleFile(e);
    body.querySelector('#biGridBtn').onclick = () => { if (!gridRows.length) gridRows = newRows(START_ROWS); renderGrid(); };
    if (gridRows.length) renderGrid();
};

const MAX_ROWS = 3000, START_ROWS = 30;
const newRows = (n) => Array.from({ length: n }, emptyRow);
const rowIsEmpty = (r) => !COLS.some(c => String(r[c.k] ?? '').trim() !== '');
const rowHtml = (r, i) => `<tr data-row="${i}"><td class="n">${i + 1}</td>${COLS.map(c => `<td data-c="${COLS.indexOf(c)}"><input data-r="${i}" data-k="${c.k}" autocomplete="off" value="${esc(r[c.k])}"></td>`).join('')}</tr>`;

// أسلوب الإكسيل: تحديد خلايا (ماوس / Shift+أسهم)، نسخ ولصق نطاقات، Delete، Ctrl+D، مقبض التعبئة، Ctrl+Z / Ctrl+Y
const renderGrid = () => {
    const wrap = document.getElementById('biGridWrap'); if (!wrap) return;
    const bname = (wrap.querySelector('#biBName') || {}).value || window.__biBName || '';
    window.__biBName = bname;
    if (gridRows.length < START_ROWS) gridRows = gridRows.concat(newRows(START_ROWS - gridRows.length));
    wrap.innerHTML = `
      <div style="margin-bottom:8px">اسم العمارة: <input class="bi-in" id="biBName" value="${esc(bname)}" placeholder="مثال: 201 ب"> <small>(يتحط على كل الصفوف اللي عمود العمارة فيها فاضي)</small></div>
      <div id="biScroll" style="position:relative;overflow:auto;max-height:58vh;border:1px solid #d3cfc6"><table id="biTable" style="user-select:none"><thead style="position:sticky;top:0;z-index:2"><tr><th></th>${COLS.map(c => `<th style="min-width:${c.w}px">${esc(c.h)}</th>`).join('')}</tr></thead>
      <tbody id="biTbody">${gridRows.map(rowHtml).join('')}</tbody></table><div id="biFill" title="اسحب للتعبئة لتحت" style="position:absolute;width:8px;height:8px;background:#25303b;border:1px solid #f7f6f2;cursor:crosshair;display:none;z-index:3"></div></div>
      <div style="margin-top:10px"><span class="bi-btn" id="biAddRow">+ 10 صفوف</span><span class="bi-btn" id="biUndo">تراجع (Ctrl+Z)</span><span class="bi-btn" id="biClear">مسح الصفوف</span><span id="biCount" style="margin:0 8px;font-size:11px;color:#53606a"></span><span class="bi-btn main" id="biPrev" style="float:left">معاينة قبل الرفع</span></div>
      <small>زي الإكسيل: اكتب مباشرة أو دبل كليك للتعديل | Enter ينزل و Shift+Enter يطلع | Tab والأسهم للحركة | Shift+أسهم أو سحب الماوس لتحديد نطاق | Ctrl+C / Ctrl+V / Ctrl+X | Delete يمسح المحدد | Ctrl+D تعبئة لتحت | المربع الصغير في زاوية التحديد يسحب التعبئة | Ctrl+Z / Ctrl+Y | لصق قيمة واحدة على نطاق محدد تملأه كله.</small>`;
    const tb = wrap.querySelector('#biTbody'), box = wrap.querySelector('#biScroll'), handle = wrap.querySelector('#biFill');
    let sel = { ar: 0, ac: 0, fr: 0, fc: 0 }, editing = null, drag = null, fillDrag = null, painted = [];
    const undo = [], redo = [];
    const counter = () => { const n = gridRows.filter(r => !rowIsEmpty(r)).length; wrap.querySelector('#biCount').textContent = n + ' صف فيه بيانات من ' + gridRows.length; };
    const addRows = (n) => {
        n = Math.min(n, MAX_ROWS - gridRows.length); if (n <= 0) return false;
        const start = gridRows.length; const add = newRows(n); gridRows.push(...add);
        tb.insertAdjacentHTML('beforeend', add.map((r, k) => rowHtml(r, start + k)).join(''));
        counter(); return true;
    };
    const ensureRow = (r) => { while (r >= gridRows.length) { if (!addRows(10)) return false; } return true; };
    const inp = (r, c) => tb.querySelector(`input[data-r="${r}"][data-k="${COLS[c] && COLS[c].k}"]`);
    const rng = () => ({ r1: Math.min(sel.ar, sel.fr), r2: Math.max(sel.ar, sel.fr), c1: Math.min(sel.ac, sel.fc), c2: Math.max(sel.ac, sel.fc) });
    const getV = (r, c) => String((gridRows[r] || {})[COLS[c].k] ?? '');
    const paint = (focus = true) => {
        painted.forEach(td => td.classList.remove('sel', 'cur', 'editing')); painted = [];
        const { r1, r2, c1, c2 } = rng();
        for (let r = r1; r <= r2; r++) for (let c = c1; c <= c2; c++) { const el = inp(r, c); if (el) { el.parentElement.classList.add('sel'); painted.push(el.parentElement); } }
        const cur = inp(sel.fr, sel.fc);
        if (cur) {
            cur.parentElement.classList.add('cur'); if (editing) cur.parentElement.classList.add('editing');
            if (focus) { cur.focus({ preventScroll: true }); cur.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
        }
        const last = inp(r2, c2);
        if (last && !editing) {
            const tr = last.parentElement.getBoundingClientRect(), br = box.getBoundingClientRect();
            handle.style.left = (tr.left - br.left + box.scrollLeft - 4) + 'px';
            handle.style.top = (tr.bottom - br.top + box.scrollTop - 4) + 'px';
            handle.style.display = 'block';
        } else handle.style.display = 'none';
    };
    const select = (r, c, extend) => {
        if (r < 0 || c < 0 || c >= COLS.length) return;
        if (!ensureRow(r)) return;
        if (extend) { sel.fr = r; sel.fc = c; } else sel = { ar: r, ac: c, fr: r, fc: c };
        if (r >= gridRows.length - 2) addRows(10);
        paint();
    };
    // تغييرات مع سجل للتراجع
    const apply = (changes, record = true) => {
        const real = changes.filter(ch => String(gridRows[ch.r][COLS[ch.c].k] ?? '') !== String(ch.v));
        if (!real.length) return;
        if (record) { undo.push(real.map(ch => ({ r: ch.r, c: ch.c, o: gridRows[ch.r][COLS[ch.c].k] ?? '', n: ch.v }))); if (undo.length > 300) undo.shift(); redo.length = 0; }
        real.forEach(ch => { gridRows[ch.r][COLS[ch.c].k] = ch.v; const el = inp(ch.r, ch.c); if (el) el.value = ch.v; });
        counter();
    };
    const doUndo = () => { const b = undo.pop(); if (!b) return; redo.push(b); b.forEach(x => { gridRows[x.r][COLS[x.c].k] = x.o; const el = inp(x.r, x.c); if (el) el.value = x.o; }); counter(); };
    const doRedo = () => { const b = redo.pop(); if (!b) return; undo.push(b); b.forEach(x => { gridRows[x.r][COLS[x.c].k] = x.n; const el = inp(x.r, x.c); if (el) el.value = x.n; }); counter(); };
    const rangeText = () => { const { r1, r2, c1, c2 } = rng(); const out = []; for (let r = r1; r <= r2; r++) { const row = []; for (let c = c1; c <= c2; c++) row.push(getV(r, c)); out.push(row.join('\t')); } return out.join('\n'); };
    const copyText = (t) => { const ta = document.createElement('textarea'); ta.value = t; ta.style.cssText = 'position:fixed;left:-999px;top:0'; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); } catch (_) {} ta.remove(); };
    const clearRange = () => { const { r1, r2, c1, c2 } = rng(); const ch = []; for (let r = r1; r <= r2; r++) for (let c = c1; c <= c2; c++) ch.push({ r, c, v: '' }); apply(ch); };
    const fillDown = (r1, r2, c1, c2, toRow) => {
        // مصدر التعبئة: الصفوف r1..r2 تتكرر لحد toRow
        const h = r2 - r1 + 1; const ch = [];
        if (!ensureRow(toRow)) return;
        for (let r = r2 + 1; r <= toRow; r++) for (let c = c1; c <= c2; c++) ch.push({ r, c, v: getV(r1 + ((r - r2 - 1) % h), c) });
        apply(ch);
    };
    const startEdit = (clear, initial) => {
        const el = inp(sel.fr, sel.fc); if (!el) return;
        editing = { r: sel.fr, c: sel.fc, old: el.value };
        el.style.caretColor = ''; if (clear) el.value = initial === undefined ? '' : initial;
        paint(false); el.focus({ preventScroll: true });
        if (!clear) { const l = el.value.length; el.setSelectionRange(l, l); }
    };
    const endEdit = (commit) => {
        if (!editing) return; const { r, c, old } = editing; const el = inp(r, c); editing = null;
        if (el) { const nv = el.value; el.style.caretColor = 'transparent'; el.value = old; if (commit) apply([{ r, c, v: nv }]); }
        paint();
    };
    const pasteText = (txt) => {
        const lines = txt.replace(/\r/g, '').split('\n'); while (lines.length && lines[lines.length - 1] === '') lines.pop();
        if (!lines.length) return;
        const { r1, r2, c1, c2 } = rng(); const ch = [];
        const single = lines.length === 1 && !lines[0].includes('\t');
        if (single && (r2 > r1 || c2 > c1)) {
            for (let r = r1; r <= r2; r++) for (let c = c1; c <= c2; c++) ch.push({ r, c, v: lines[0].trim() });
        } else {
            if (!ensureRow(r1 + lines.length + 10)) ensureRow(r1 + lines.length - 1);
            lines.forEach((line, li) => line.split('\t').forEach((cell, ci) => { if (COLS[c1 + ci] && r1 + li < gridRows.length) ch.push({ r: r1 + li, c: c1 + ci, v: cell.trim() }); }));
            sel = { ar: r1, ac: c1, fr: Math.min(r1 + lines.length - 1, gridRows.length - 1), fc: Math.min(c1 + Math.max(...lines.map(l => l.split('\t').length)) - 1, COLS.length - 1) };
        }
        apply(ch); paint();
    };
    const cellFrom = (el) => { const td = el && el.closest && el.closest('td[data-c]'); const i = td && td.querySelector('input[data-r]'); return i ? { r: +i.dataset.r, c: +td.dataset.c } : null; };

    wrap.querySelector('#biBName').oninput = () => { window.__biBName = wrap.querySelector('#biBName').value; };
    tb.addEventListener('mousedown', (ev) => {
        if (ev.button !== 0) return;
        const cell = cellFrom(ev.target); if (!cell) return;
        if (editing && editing.r === cell.r && editing.c === cell.c) return; // كارت داخل خلية بتتعدل
        if (editing) endEdit(true);
        ev.preventDefault();
        if (ev.shiftKey) { sel.fr = cell.r; sel.fc = cell.c; } else sel = { ar: cell.r, ac: cell.c, fr: cell.r, fc: cell.c };
        drag = true; paint();
    });
    tb.addEventListener('focusin', (ev) => { const cell = cellFrom(ev.target); if (cell && !editing && !drag && !fillDrag && (cell.r !== sel.fr || cell.c !== sel.fc)) { sel = { ar: cell.r, ac: cell.c, fr: cell.r, fc: cell.c }; paint(false); } });
    tb.addEventListener('dblclick', (ev) => { const cell = cellFrom(ev.target); if (!cell) return; sel = { ar: cell.r, ac: cell.c, fr: cell.r, fc: cell.c }; startEdit(false); });
    handle.addEventListener('mousedown', (ev) => { ev.preventDefault(); ev.stopPropagation(); fillDrag = { ...rng(), to: rng().r2 }; });
    const onMove = (ev) => {
        if (!drag && !fillDrag) return;
        const cell = cellFrom(document.elementFromPoint(ev.clientX, ev.clientY)); if (!cell) return;
        if (drag) { if (sel.fr !== cell.r || sel.fc !== cell.c) { sel.fr = cell.r; sel.fc = cell.c; paint(false); } }
        else if (fillDrag) { fillDrag.to = Math.max(cell.r, fillDrag.r2); const first = rng(); sel = { ar: fillDrag.r1, ac: fillDrag.c1, fr: fillDrag.to, fc: fillDrag.c2 }; paint(false); }
    };
    const onUp = () => {
        if (fillDrag) { const f = fillDrag; fillDrag = null; if (f.to > f.r2) { fillDown(f.r1, f.r2, f.c1, f.c2, f.to); sel = { ar: f.r1, ac: f.c1, fr: f.to, fc: f.c2 }; } paint(); }
        drag = null; if (document.getElementById('biTbody') === tb) { const cur = inp(sel.fr, sel.fc); if (cur && !editing) cur.focus({ preventScroll: true }); }
    };
    document.addEventListener('mousemove', onMove); document.addEventListener('mouseup', onUp);
    window.__biGridCleanup = () => { document.removeEventListener('mousemove', onMove); document.removeEventListener('mouseup', onUp); };

    tb.addEventListener('input', (ev) => { const i = ev.target; if (i.dataset && i.dataset.r !== undefined && editing) { const r = +i.dataset.r; if (r >= gridRows.length - 2 && i.value.trim() !== '') addRows(10); } });
    tb.addEventListener('keydown', (ev) => {
        const i = ev.target; if (!i.dataset || i.dataset.r === undefined) return;
        const key = ev.key, ctrl = ev.ctrlKey || ev.metaKey;
        if (ev.isComposing) return;
        if (editing) {
            if (key === 'Enter') { ev.preventDefault(); const { r, c } = editing; endEdit(true); select(ev.shiftKey ? r - 1 : r + 1, c); }
            else if (key === 'Tab') { ev.preventDefault(); const { r, c } = editing; endEdit(true); if (ev.shiftKey) select(c > 0 ? r : r - 1, c > 0 ? c - 1 : COLS.length - 1); else select(c < COLS.length - 1 ? r : r + 1, c < COLS.length - 1 ? c + 1 : 0); }
            else if (key === 'Escape') { ev.preventDefault(); endEdit(false); }
            else if (key === 'ArrowDown' || key === 'ArrowUp') { ev.preventDefault(); const { r, c } = editing; endEdit(true); select(key === 'ArrowDown' ? r + 1 : r - 1, c); }
            return;
        }
        const ext = ev.shiftKey;
        if (ctrl) {
            const k = key.toLowerCase();
            if (k === 'c') { ev.preventDefault(); copyText(rangeText()); }
            else if (k === 'x') { ev.preventDefault(); copyText(rangeText()); clearRange(); }
            else if (k === 'z' && !ext) { ev.preventDefault(); doUndo(); }
            else if (k === 'y' || (k === 'z' && ext)) { ev.preventDefault(); doRedo(); }
            else if (k === 'a') { ev.preventDefault(); let last = 0; gridRows.forEach((r, n) => { if (!rowIsEmpty(r)) last = n; }); sel = { ar: 0, ac: 0, fr: last, fc: COLS.length - 1 }; paint(); }
            else if (k === 'd') { ev.preventDefault(); const q = rng(); if (q.r2 > q.r1) fillDown(q.r1, q.r1, q.c1, q.c2, q.r2); else if (q.r1 > 0) fillDown(q.r1 - 1, q.r1 - 1, q.c1, q.c2, q.r1); paint(); }
            else if (k === 'r') { ev.preventDefault(); const q = rng(); const ch = []; for (let r = q.r1; r <= q.r2; r++) for (let c = q.c1 + 1; c <= q.c2; c++) ch.push({ r, c, v: getV(r, q.c1) }); apply(ch); }
            return; // Ctrl+V يعالج في حدث paste
        }
        if (key === 'Enter') { ev.preventDefault(); select(ext ? sel.fr - 1 : sel.fr + 1, sel.fc); }
        else if (key === 'Tab') { ev.preventDefault(); const r = sel.fr, c = sel.fc; if (ext) select(c > 0 ? r : r - 1, c > 0 ? c - 1 : COLS.length - 1); else select(c < COLS.length - 1 ? r : r + 1, c < COLS.length - 1 ? c + 1 : 0); }
        else if (key === 'ArrowDown') { ev.preventDefault(); select(sel.fr + 1, sel.fc, ext); }
        else if (key === 'ArrowUp') { ev.preventDefault(); select(sel.fr - 1, sel.fc, ext); }
        else if (key === 'ArrowRight') { ev.preventDefault(); select(sel.fr, sel.fc - 1, ext); } // RTL: اليمين = العمود السابق
        else if (key === 'ArrowLeft') { ev.preventDefault(); select(sel.fr, sel.fc + 1, ext); }
        else if (key === 'Home') { ev.preventDefault(); select(sel.fr, 0, ext); }
        else if (key === 'End') { ev.preventDefault(); select(sel.fr, COLS.length - 1, ext); }
        else if (key === 'PageDown') { ev.preventDefault(); select(sel.fr + 15, sel.fc, ext); }
        else if (key === 'PageUp') { ev.preventDefault(); select(Math.max(0, sel.fr - 15), sel.fc, ext); }
        else if (key === 'Delete' || key === 'Backspace') { ev.preventDefault(); clearRange(); }
        else if (key === 'F2') { ev.preventDefault(); startEdit(false); }
        else if (key === 'Escape') { /* لا شيء */ }
        else if (key === 'Process' || (key.length === 1 && !ev.altKey)) { sel = { ar: sel.fr, ac: sel.fc, fr: sel.fr, fc: sel.fc }; startEdit(true); } // الحرف يُكتب طبيعياً بعد المسح
    });
    tb.addEventListener('paste', (ev) => {
        const i = ev.target; if (!i.dataset || i.dataset.r === undefined) return;
        const txt = (ev.clipboardData || window.clipboardData).getData('text');
        if (!txt) return;
        const multi = txt.includes('\t') || txt.replace(/\r?\n$/, '').includes('\n');
        if (editing && !multi && !(rng().r2 > rng().r1 || rng().c2 > rng().c1)) return; // لصق نص عادي داخل خلية بتتعدل
        ev.preventDefault();
        if (editing) endEdit(false);
        pasteText(txt);
    });
    wrap.querySelector('#biAddRow').onclick = () => addRows(10);
    wrap.querySelector('#biUndo').onclick = () => { doUndo(); paint(); };
    wrap.querySelector('#biClear').onclick = () => { if (confirm('مسح كل الصفوف؟')) { gridRows = newRows(START_ROWS); renderGrid(); } };
    wrap.querySelector('#biPrev').onclick = () => {
        const used = gridRows.map((r, i) => ({ ...r, _row: i + 1 })).filter(r => !rowIsEmpty(r));
        if (!used.length) return alert('الجدول فاضي.');
        runPreview(used, window.__biBName || '', 'grid');
    };
    tb.querySelectorAll('input').forEach(x => { x.style.caretColor = 'transparent'; });
    new MutationObserver(() => tb.querySelectorAll('input').forEach(x => { if (!editing || x !== inp(editing.r, editing.c)) x.style.caretColor = 'transparent'; })).observe(tb, { childList: true });
    counter(); paint();
};

const handleFile = (e) => {
    if (!adminOnly()) return;
    const f = e.target.files && e.target.files[0]; if (!f) return;
    const rd = new FileReader();
    rd.onload = (ev) => {
        try {
            if (typeof XLSX === 'undefined') throw new Error('مكتبة الإكسيل غير محملة');
            const wb = XLSX.read(new Uint8Array(ev.target.result), { type: 'array' });
            const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '' });
            const parsed = parseSheetRows(rows);
            if (!parsed.length) throw new Error('الملف مفيهوش صفوف بيانات.');
            runPreview(parsed, '', 'file');
        } catch (err) { alert('❌ ' + err.message); }
        e.target.value = '';
    };
    rd.readAsArrayBuffer(f);
};

// ---------- طبقة القراءة/الكتابة (قابلة للاستبدال في الاختبار فقط: window.__biIO) ----------
const FS_URL = "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";
const liveIO = {
    /* قراءة من السيرفر فعلاً (مش من كاش الجهاز): لو الاتصال ضعيف getDocs العادي بيرجّع كاش فاضي بدون ما يقول. هنا بننتظر ونعيد المحاولة، ولو لسه فاضية والتطبيق عنده وحدات بنوقف المعاينة بدل ما نفحص على لا شيء */
    async readAll() {
        const real = await import(FS_URL + '?real=1');
        const known = (window.dataStore || []).filter(p => p && p.id).length;
        let why = '';
        for (let t = 1; t <= 3; t++) {
            try {
                const snap = await __withTimeout(real.getDocsFromServer(real.collection(db, 'properties')), 30000, 'read');
                if (snap.metadata && snap.metadata.fromCache) throw new Error('FROM_CACHE');
                if (snap.size === 0 && known > 0) throw new Error('EMPTY_READ');
                return { docs: snap.docs.map(d => ({ id: d.id, data: d.data() })), size: snap.size };
            } catch (e) { why = String((e && e.message) || e); if (t < 3) await __sleep(2000 * t); }
        }
        const reason = /EMPTY_READ/.test(why) ? 'السيرفر رجّع صفر وحدات بينما التطبيق عنده ' + known + ' وحدة' : (/TIMEOUT/.test(why) ? 'السيرفر مردّش في الوقت المناسب' : 'تعذّر الاتصال بالسيرفر');
        throw new Error(reason + '. استنى شوية وافتح المعاينة تاني. مفيش فحص اتعمل على بيانات ناقصة.');
    },
    async readOne(id) { const real = await import(FS_URL + '?real=1'); const s = await __withTimeout(real.getDocFromServer(real.doc(db, 'properties', id)), 30000, 'readOne'); return s.exists() ? s.data() : null; },
    async acquire(token) { await window.__importLockAcquire(doc(db, 'import_locks', 'properties'), token, window.currentUserName || window.loggedInUserName || ''); },
    async release(token) { try { await window.__importLockRelease(doc(db, 'import_locks', 'properties'), token); } catch (_) {} },
    async saveBackup(importId, entries) {
        const ids = [];
        for (let i = 0; i < entries.length; i += 150) {
            const ref = await addDoc(collection(db, 'import_backups'), {
                importId, createdAt: new Date().toISOString(), by: window.currentUserName || window.loggedInUserName || '',
                byUid: (auth.currentUser && auth.currentUser.uid) || '', totalCount: entries.length, chunkIndex: Math.floor(i / 150),
                undone: false, status: 'pending', entries: entries.slice(i, i + 150)
            });
            ids.push(ref.id);
        }
        return ids;
    },
    async markBackup(ids, applied) { const fs = await import(FS_URL); for (const cid of ids) { try { await fs.updateDoc(doc(db, 'import_backups', cid), { status: 'applied', appliedCount: applied, skippedCount: 0, skippedDocIds: [] }); } catch (_) {} } },
    async commitOps(ops) {
        let n = 0;
        for (let i = 0; i < ops.length; i += 400) {
            const batch = writeBatch(db);
            ops.slice(i, i + 400).forEach(o => { const ref = doc(db, 'properties', o.id); if (o.type === 'set') batch.set(ref, o.data); else batch.update(ref, o.data); });
            await batch.commit(); n += Math.min(400, ops.length - i);
        }
        return n;
    }
};
const getIO = () => window.__biIO || liveIO;
const __sleep = (ms) => new Promise(r => setTimeout(r, ms));
const __withTimeout = (p, ms, label) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('TIMEOUT:' + label)), ms))]);
/* إفراج القفل مرة واحدة لكل توكن، بمهلة، وبيعيد المحاولة في الخلفية لو السيرفر اتأخر. القفل نفسه ما اتغيّرش (حيازة بتوكن + مهلة 10 دقايق) */
/* لو حجز القفل اتأخر وعدّت المهلة، الكتابة ممكن توصل السيرفر متأخرة: بنفرج بنفس التوكن (ما بيمسح غير قفلنا) كذا مرة عشان قفل عالق ما يفضلش */
const __lateRelease = (io, token) => { [0, 15000, 45000, 90000, 150000, 240000].forEach(ms => setTimeout(() => { try { io.release(token); } catch (_) {} }, ms)); };
const __relDone = new Set();
const __releaseLock = async (io, token) => {
    if (__relDone.has(token)) return;
    __relDone.add(token);
    try { await __withTimeout(io.release(token), 8000, 'release'); }
    catch (_) { [30000, 90000].forEach(ms => setTimeout(() => { try { io.release(token); } catch (__) {} }, ms)); }
};
const clearCaches = () => { try { Object.keys(localStorage).forEach(k => { if (k.indexOf('aqari_fcache_v3_col:properties') === 0 || k.indexOf('aqari_sold_booked_cache_') === 0) localStorage.removeItem(k); }); } catch (_) {} };
const W = (v) => { if (typeof window.salesImportWritableImage !== 'function') throw new Error('salesImportWritableImage غير متاحة'); return window.salesImportWritableImage(v); };

// قراءة طازجة من السيرفر لفحص التكرار والدمج (قراءة واحدة لمجموعة properties)
const loadExisting = async () => {
    const { docs, size } = await getIO().readAll();
    const areas = new Map(); const units = new Map(); const shapes = new Map();
    const zones = new Map(); const compounds = new Map(); const compoundByName = new Map(); const chains = new Map();
    const NONE = ['بدون منطقة', 'بدون كمبوند'];
    docs.forEach(({ id, data: p }) => {
        if (!p || p.status === 'محذوف' || p.isDeleted) return;
        const a = normArea(p.area); if (!a) return;
        const h = typeof window.__aqOf === 'function' ? window.__aqOf({ id }) : null;
        if (h) {
            if (!NONE.includes(h.zone) && !zones.has(areaKey(h.zone))) zones.set(areaKey(h.zone), h.zone);
            if (!NONE.includes(h.zone) && !NONE.includes(h.compound)) {
                const ck = areaKey(h.zone) + '|' + areaKey(h.compound);
                if (!compounds.has(ck)) { compounds.set(ck, h.compound); const nk = areaKey(h.compound); if (!compoundByName.has(nk)) compoundByName.set(nk, []); compoundByName.get(nk).push({ zone: h.zone, compound: h.compound }); }
            }
            if (!chains.has(areaKey(a)) && (p.hier || p.zone || p.compound)) chains.set(areaKey(a), { zone: NONE.includes(h.zone) ? '' : h.zone, compound: NONE.includes(h.compound) ? '' : h.compound });
        }
        if (!areas.has(areaKey(a))) areas.set(areaKey(a), a);
        if (p.code !== undefined && p.code !== null && String(p.code).trim() !== '') {
            const k = areaKey(a) + '__' + codeKey(p.code);
            if (!units.has(k)) units.set(k, []);
            units.get(k).push({ id, data: p });
        }
        const sz = Number(p.size) || 0, pr = Number(p.price) || 0;
        if (sz > 0 && pr > 0) {
            const sk = areaKey(a) + '|' + (p.unitType || '') + '|' + sz + '|' + pr;
            if (!shapes.has(sk)) shapes.set(sk, []);
            shapes.get(sk).push(p.code);
        }
    });
    return { areas, units, shapes, zones, compounds, compoundByName, chains, docsRead: size };
};

const fmtV = (f, v) => (v === undefined || v === null || v === '') ? '(فاضي)' : (['size', 'price', 'unitPrice'].includes(f) ? fmt(Number(v)) : String(v));

const runPreview = async (rows, defaultBuilding, source) => {
    if (!adminOnly()) return;
    const body = shell('معاينة قبل الرفع', 'لا يتم أي حفظ قبل التأكيد');
    body.innerHTML = '<div style="padding:30px;text-align:center">جاري فحص الملف ومقارنته بالوحدات الموجودة...</div>';
    let existing;
    try { existing = await loadExisting(); }
    catch (e) { body.innerHTML = '<div style="padding:20px">تعذر قراءة الوحدات الموجودة للفحص، لم يتم أي تغيير: ' + esc(e.message) + '</div>'; return; }
    const results = validate(rows, defaultBuilding, existing);
    window.__biLastResults = results;
    const cnt = (s) => results.filter(r => r.state === s).length;
    const tag = { new: 'جديدة', warn: 'جديدة (تحذير)', reject: 'مرفوضة', upd: 'هتتحدّث', same: 'مطابقة', eyes: 'محتاجة مراجعة' };
    const rowDetail = (r) => {
        const parts = [];
        if (r.state === 'upd') {
            parts.push(...r.diffs.filter(d => !d.risky).map(d => LABELS[d.f] + ': ' + esc(fmtV(d.f, d.from)) + ' ← ' + esc(fmtV(d.f, d.to))));
            if (r.hasData) parts.push('<b>وحدة عليها بيانات (' + esc(r.dataWhy.join('، ')) + '): بياناتها ما بتتلمسش</b>');
            const rk = r.diffs.filter(d => d.risky);
            if (rk.length) parts.push('<label><input type="checkbox" class="biRisky" data-n="' + r.n + '"> طبّق كمان: ' + rk.map(d => LABELS[d.f] + ' ' + esc(fmtV(d.f, d.from)) + ' ← ' + esc(fmtV(d.f, d.to))).join(' ، ') + '</label>');
        }
        if (r.state === 'eyes' && r.data) parts.push('<label><input type="checkbox" class="biAdd" data-n="' + r.n + '"> أضِفها كوحدة جديدة رغم التشابه</label>');
        parts.push(...[...r.reasons, ...r.warns].map(esc));
        return parts.join('<br>');
    };
    const chainHtml = (r) => {
        const v = r.view; const b = '<b>' + esc(v.building) + '</b>';
        if (v.current && v.chainNow) { const ch = v.chainNow; return esc((ch.zone || '—') + ' › ' + (ch.compound || '—') + ' › ') + b + ' <small>(الحالي، مش هيتغير)</small>'; }
        if (!v.zone && !v.compound) return 'عمارة مستقلة › ' + b;
        const part = (t, isNew) => t ? esc(t) + (isNew ? ' <small style="color:#9a6a1a">(جديد)</small>' : '') : '—';
        return part(v.zone, v.zNew) + ' › ' + part(v.compound, v.cNew) + ' › ' + b;
    };
    const cls = (r) => r.state === 'reject' || r.state === 'eyes' ? 'rej' : (r.state === 'warn' ? 'wrn' : (r.state === 'upd' ? 'upd' : ''));
    body.innerHTML = `
      <div class="bi-sum"><div>صفوف في الملف<b>${results.length}</b></div><div>جديدة<b style="color:#3f5b46">${cnt('new') + cnt('warn')}</b></div><div>هتتحدّث<b style="color:#2f5d8a">${cnt('upd')}</b></div><div>مطابقة (بدون تغيير)<b>${cnt('same')}</b></div><div>محتاجة مراجعة<b style="color:#9a6a1a">${cnt('eyes')}</b></div><div>مرفوضة<b style="color:#9a4a3a">${cnt('reject')}</b></div></div>
      <small>تم فحص ${existing.docsRead} وحدة من السيرفر. المطابقة بالعمارة + الكود (بعد شيل البادئة مثل 137(ك) والمسافات والشرطات). الوحدة الموجودة بتتحدّث بدل ما تتكرر.</small>
      <div style="overflow:auto;margin-top:8px;max-height:55vh"><table><thead><tr><th></th><th>المنطقة › الكومباوند › العمارة</th><th>الكود</th><th>النوع</th><th>المساحة</th><th>السعر</th><th>النتيجة</th><th>التفاصيل (قبل ← بعد) / ملاحظة</th></tr></thead><tbody>
      ${results.map(r => `<tr class="${cls(r)}"><td class="n">${esc(r.n)}</td><td class="pv">${chainHtml(r)}</td><td class="pv">${esc(r.view.code)}</td><td class="pv">${esc(r.data ? r.data.unitType : r.view.type)}</td><td class="pv">${esc(r.view.size || '')}</td><td class="pv">${r.view.price ? fmt(r.view.price) : (r.data ? '0' : '')}</td><td class="pv"><span class="bi-tag">${tag[r.state]}</span></td><td class="pv">${rowDetail(r)}</td></tr>`).join('')}
      </tbody></table></div>
      <div style="margin-top:10px"><span class="bi-btn" id="biBack">رجوع للتعديل</span>${cnt('reject') ? '<span class="bi-btn" id="biRej">تنزيل المرفوضات Excel</span>' : ''}<button class="bi-btn main" id="biGo" style="float:left"></button></div>
      <small>بعد التأكيد: تُسجل نسخة تراجع أولاً (الأدوات > التراجع عن استيراد مبيعات)، وبعدها تُكتب الإضافات والتحديثات المعتمدة فقط. أي وحدة اتغيرت بعد المعاينة تتخطى. بيانات البيع والمشتري والعمولات والأقساط ما بتتلمسش أبداً.</small>`;
    body.querySelector('#biBack').onclick = () => { window.openBuildingImport(); if (source === 'grid') { document.getElementById('biGridBtn').click(); } };
    const rejBtn = body.querySelector('#biRej');
    if (rejBtn) rejBtn.onclick = () => {
        const rj = results.filter(r => r.state === 'reject');
        const aoa = [['صف', 'المنطقة', 'الكومباوند', 'العمارة', 'الكود', 'السبب'], ...rj.map(r => [r.n, r.view.zone || '', r.view.compound || '', r.view.building, r.view.code, r.reasons.join(' | ')])];
        const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), 'المرفوضات'); XLSX.writeFile(wb, 'مرفوضات_إضافة_عمارة.xlsx');
    };
    const collect = () => {
        const items = [];
        const ticked = (cls, n) => !!body.querySelector('.' + cls + '[data-n="' + n + '"]:checked');
        results.forEach(r => {
            if ((r.state === 'new' || r.state === 'warn') && r.data) items.push({ kind: 'add', data: r.data, n: r.n, newBuilding: r.newBuilding });
            else if (r.state === 'eyes' && r.data && ticked('biAdd', r.n)) items.push({ kind: 'add', data: r.data, n: r.n, newBuilding: r.newBuilding });
            else if (r.state === 'upd') {
                const changes = { ...r.safe, ...(ticked('biRisky', r.n) ? r.risky : {}) };
                if (Object.keys(changes).length) items.push({ kind: 'upd', id: r.match.id, before: r.match.data, changes, n: r.n, code: r.match.data.code });
            }
        });
        return items;
    };
    const go = body.querySelector('#biGo');
    const refresh = () => { const it = collect(); const a = it.filter(x => x.kind === 'add').length, u = it.filter(x => x.kind === 'upd').length; go.textContent = 'تأكيد: إضافة ' + a + ' + تحديث ' + u; go.disabled = !(a + u); };
    body.addEventListener('change', refresh); refresh();
    go.onclick = () => { const it = collect(); if (it.length) commit(it); };
};

// ---------- الحفظ (بعد ضغط التأكيد فقط) ----------
const commit = async (items) => {
    if (!adminOnly()) return;
    if (!items.length) return;
    const io = getIO();
    const btn = document.getElementById('biGo'); if (btn) { btn.disabled = true; btn.textContent = 'جاري الحفظ...'; }
    if (window.showLoader) window.showLoader();
    const importId = 'imp_' + Date.now();
    const lockToken = importId + '__' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
    const stop = (m) => { if (window.hideLoader) window.hideLoader(); if (btn) { btn.disabled = false; btn.textContent = 'تأكيد'; } alert(m); };
    try { await __withTimeout(io.acquire(lockToken), 30000, 'lock'); }
    catch (e) { if (String(e && e.message) !== 'IMPORT_LOCKED') __lateRelease(io, lockToken); return stop(String(e && e.message) === 'IMPORT_LOCKED' ? '⏳ فيه استيراد أو تراجع شغال حالياً. استنى لما يخلص وحاول تاني.' : '⛔ تعذّر حجز قفل الاستيراد. لم يتم أي تغيير: ' + (e && e.message)); }
    let applied = 0; const conflicts = [];
    try {
        const now = Timestamp.now();
        const entries = []; const ops = []; const addDocs = []; const updDocs = [];
        // تحقق طازج لكل وحدة هتتحدّث: لو اتغيّرت بعد المعاينة تتخطى
        for (const it of items.filter(x => x.kind === 'upd')) {
            const cur = await io.readOne(it.id);
            const bad = !cur || Object.keys(it.changes).some(f => !sameVal(f, cur[f], it.before[f]));
            if (bad) { conflicts.push(it.code || it.id); continue; }
            const after = { ...cur, ...it.changes };
            entries.push({ docId: it.id, before: W(cur), after: W(after) });
            ops.push({ type: 'update', id: it.id, data: it.changes });
            updDocs.push({ id: it.id, changes: it.changes });
        }
        for (const it of items.filter(x => x.kind === 'add')) {
            const id = 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 12);
            const data = { ...it.data, time: now };
            entries.push({ docId: id, before: null, after: { ...data } });
            ops.push({ type: 'set', id, data });
            addDocs.push({ id, data });
        }
        if (!ops.length) return stop('مفيش حاجة اتكتبت: كل الوحدات اللي كان مطلوب تحديثها اتغيّرت بعد المعاينة (' + conflicts.join('، ') + '). افتح المعاينة من جديد.');
        let chunkIds;
        try { chunkIds = await io.saveBackup(importId, entries); }
        catch (e) { return stop('⛔ تم إيقاف الحفظ قبل أي تغيير: تعذّر حفظ نسخة التراجع. لم يتم تعديل أو إضافة أي وحدة.\n' + (e && e.message)); }
        applied = await io.commitOps(ops);
        await Promise.race([io.markBackup(chunkIds, applied), __sleep(10000)]);
        clearCaches();
        const nNew = addDocs.length, nUpd = updDocs.length;
        const newBuildings = [...new Set(items.filter(x => x.kind === 'add' && x.newBuilding).map(x => x.data.area))];
        if (window.logSecretAudit) window.logSecretAudit('استيراد عمارة (إضافة/دمج)', `إضافة ${nNew} وحدة وتحديث ${nUpd} وحدة موجودة (بيانات الوحدة فقط، بدون بيانات بيع)${newBuildings.length ? ' | عمارة جديدة: ' + newBuildings.join('، ') : ''}`);
        const byId = new Map(); (window.dataStore || []).forEach(p => { if (p && p.id) byId.set(p.id, p); });
        addDocs.forEach(d => byId.set(d.id, { id: d.id, ...d.data }));
        updDocs.forEach(u => { const p = byId.get(u.id); if (p) Object.assign(p, u.changes); });
        window.dataStore = Array.from(byId.values());
        if (window.renderTable) window.renderTable();
        if (window.hideLoader) window.hideLoader();
        await __releaseLock(io, lockToken);
        closeAll(); gridRows = [];
        alert(`✅ تمت إضافة ${nNew} وحدة وتحديث ${nUpd} وحدة.${conflicts.length ? '\n⚠️ اتخطت ' + conflicts.length + ' وحدة لأنها اتغيّرت بعد المعاينة: ' + conflicts.join('، ') : ''}\nلو عايز تتراجع: الأدوات > التراجع عن استيراد مبيعات (أدمن).`);
    } catch (e) {
        console.error(e);
        alert('حدث خطأ أثناء الحفظ: ' + (e && e.message) + '\nاللي اتكتب قبل الخطأ مسجل في نسخة التراجع.');
    } finally {
        if (window.hideLoader) window.hideLoader();
        await __releaseLock(io, lockToken);
    }
};

// ---------- مسح وحدات عمارة مع الاحتفاظ بالوحدات اللي عليها بيانات ----------
const canDelete = () => window.currentUserRole === 'admin' || !!(window.myPermissions && window.myPermissions.canDeleteProp);
const denyDelete = () => { alert('عفواً، ليس لديك صلاحية مسح الوحدات (نفس صلاحية حذف الوحدات).'); };
window.openBuildingUnitsCleanup = async () => {
    if (!canDelete()) return denyDelete();
    const body = shell('مسح وحدات عمارة (مع الاحتفاظ بالوحدات اللي عليها بيانات)', 'نفس صلاحية حذف الوحدات');
    body.innerHTML = '<div style="padding:30px;text-align:center">جاري قراءة العمارات...</div>';
    let docs;
    try { docs = (await getIO().readAll()).docs; } catch (e) { body.innerHTML = '<div style="padding:20px">تعذر القراءة، لم يتم أي تغيير: ' + esc(e.message) + '</div>'; return; }
    const live = docs.filter(d => d.data && d.data.status !== 'محذوف' && !d.data.isDeleted);
    const byArea = new Map();
    live.forEach(d => { const a = normArea(d.data.area); if (!a) return; const k = areaKey(a); if (!byArea.has(k)) byArea.set(k, { name: a, docs: [] }); byArea.get(k).docs.push(d); });
    const names = [...byArea.values()].sort((a, b) => a.name.localeCompare(b.name, 'ar'));
    body.innerHTML = `<div style="margin-bottom:10px"><b>اختار العمارة:</b> <select id="bcSel" class="bi-in" style="width:220px"><option value="">—</option>${names.map(n => `<option value="${esc(areaKey(n.name))}">${esc(n.name)} (${n.docs.length})</option>`).join('')}</select></div>
      <small>الوحدات اللي عليها أي بيانات (مشتري، سيلز، عمولة، أقساط، تاريخ تعاقد/بيع، أو حالة مباع/محجوز/تعاقد) بتفضل زي ما هي. باقي الوحدات بتتنقل للأرشيف (نفس حذف الوحدة العادي، مش مسح نهائي) وبتتسجل في نسخة تراجع.</small><div id="bcOut"></div>`;
    const out = body.querySelector('#bcOut');
    body.querySelector('#bcSel').onchange = (ev) => {
        const g = byArea.get(ev.target.value); if (!g) { out.innerHTML = ''; return; }
        const del = [], keep = [];
        g.docs.forEach(d => { const why = dataReasons(d.data); (why.length ? keep : del).push({ d, why }); });
        const row = (x, kept) => `<tr><td class="pv">${esc(x.d.data.code)}</td><td class="pv">${esc(x.d.data.unitType || '')}</td><td class="pv">${esc(x.d.data.size || '')}</td><td class="pv">${x.d.data.price ? fmt(x.d.data.price) : ''}</td><td class="pv">${esc(x.d.data.status || '')}</td><td class="pv">${kept ? esc(x.why.join('، ')) : ''}</td></tr>`;
        out.innerHTML = `<div class="bi-sum" style="margin-top:10px"><div>هتتمسح (بدون بيانات)<b style="color:#9a4a3a">${del.length}</b></div><div>هتتحفظ (عليها بيانات)<b style="color:#3f5b46">${keep.length}</b></div></div>
          <div style="overflow:auto;max-height:42vh"><table><thead><tr><th>الكود</th><th>النوع</th><th>المساحة</th><th>السعر</th><th>الحالة</th><th>سبب الاحتفاظ</th></tr></thead><tbody>
          ${del.map(x => '<tr class="rej">' + row(x, false).slice(4)).join('')}${keep.map(x => row(x, true)).join('')}</tbody></table></div>
          <div style="margin-top:10px">اكتب اسم العمارة للتأكيد: <input class="bi-in" id="bcName" placeholder="${esc(g.name)}"> <button class="bi-btn main" id="bcGo" disabled>مسح ${del.length} وحدة وإبقاء ${keep.length}</button></div>`;
        const nameIn = out.querySelector('#bcName'), go = out.querySelector('#bcGo');
        nameIn.oninput = () => { go.disabled = !(del.length && areaKey(nameIn.value) === areaKey(g.name)); };
        go.onclick = () => cleanupCommit(g.name, del.map(x => ({ id: x.d.id, before: x.d.data })), keep.length);
    };
};
const cleanupCommit = async (areaName, dels, keptCount) => {
    if (!canDelete()) return denyDelete();
    const io = getIO(); const go = document.getElementById('bcGo'); if (go) go.disabled = true;
    if (window.showLoader) window.showLoader();
    const importId = 'imp_del_' + Date.now();
    const lockToken = importId + '__' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
    const stop = (m) => { if (window.hideLoader) window.hideLoader(); alert(m); };
    try { await __withTimeout(io.acquire(lockToken), 30000, 'lock'); }
    catch (e) { if (String(e && e.message) !== 'IMPORT_LOCKED') __lateRelease(io, lockToken); return stop(String(e && e.message) === 'IMPORT_LOCKED' ? '⏳ فيه استيراد أو تراجع شغال حالياً. استنى وحاول تاني.' : '⛔ تعذّر حجز القفل. لم يتم أي تغيير.'); }
    const skipped = [];
    try {
        const ts = Timestamp.now(); const who = window.currentAgentName || window.currentUserName || 'مجهول';
        const entries = [], ops = [];
        for (const x of dels) {
            const cur = await io.readOne(x.id);
            // أمان: لو الوحدة اتغيرت أو بقى عليها بيانات بعد المعاينة، تتخطى
            if (!cur || cur.status === 'محذوف' || cur.isDeleted || dataReasons(cur).length || !['status', 'price', 'size', 'code'].every(f => sameVal(f, cur[f], x.before[f]))) { skipped.push(x.before.code || x.id); continue; }
            const patch = { status: 'محذوف', isDeleted: true, deletedAt: ts, deletedBy: who };
            entries.push({ docId: x.id, before: W(cur), after: W({ ...cur, ...patch }) });
            ops.push({ type: 'update', id: x.id, data: patch });
        }
        if (!ops.length) return stop('مفيش وحدة اتمسحت (كلها اتغيّرت أو بقى عليها بيانات بعد المعاينة).');
        let chunkIds;
        try { chunkIds = await io.saveBackup(importId, entries); } catch (e) { return stop('⛔ تم إيقاف المسح قبل أي تغيير: تعذّر حفظ نسخة التراجع.\n' + (e && e.message)); }
        const n = await io.commitOps(ops);
        await Promise.race([io.markBackup(chunkIds, n), __sleep(10000)]);
        clearCaches();
        if (window.logSecretAudit) window.logSecretAudit('مسح وحدات عمارة مع الاحتفاظ بالمسجّل عليها بيانات', `عمارة ${areaName}: اتنقل للأرشيف ${n} وحدة بدون بيانات، واتحفظت ${keptCount} وحدة عليها بيانات`);
        const gone = new Set(ops.map(o => o.id));
        window.dataStore = (window.dataStore || []).filter(p => !(p && gone.has(p.id)));
        if (window.renderTable) window.renderTable();
        if (window.hideLoader) window.hideLoader();
        await __releaseLock(io, lockToken);
        closeAll();
        alert(`✅ اتنقل للأرشيف ${n} وحدة من عمارة ${areaName}. اتحفظت ${keptCount} وحدة عليها بيانات.${skipped.length ? '\n⚠️ اتخطت ' + skipped.length + ' وحدة اتغيّرت بعد المعاينة: ' + skipped.join('، ') : ''}\nللتراجع: الأدوات > التراجع عن استيراد مبيعات (أدمن).`);
    } catch (e) { console.error(e); alert('حدث خطأ: ' + (e && e.message)); }
    finally { if (window.hideLoader) window.hideLoader(); await __releaseLock(io, lockToken); }
};
// إظهار زر المسح للي معاه صلاحية حذف الوحدات فقط (نفس منطق auth.js للأزرار القريبة)
setInterval(() => { const b = document.getElementById('sidebarBtnClearBuildingUnits'); if (b) b.classList.toggle('hidden', !canDelete()); }, 1500);

// للاختبار فقط (بدون أي كتابة)
window.__buildingImportTest = { validate, parseSheetRows, mapType, mapStatus, loadExisting, codeKey, areaKey, dataReasons, commit, cleanupCommit };
