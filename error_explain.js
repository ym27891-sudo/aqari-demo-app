// قاموس شرح الأخطاء بالعربي البسيط + تصنيف رسالة الخطأ.
// ملف مستقل من غير أي اتصال بقاعدة البيانات. بيستخدمه مراسل الأخطاء (tech_errors.js) وشاشة الصيانة (support_screen.js).
//
// قواعد Firebase بتسمح بـ 5 قيم بس في حقل code، فبنحط التصنيف التفصيلي في حقل version بعد شرطة مائلة:
//   code    = التصنيف العام (UNKNOWN / NETWORK / PERMISSION_DENIED / SAVE_FAILED / LOAD_FAILED)
//   screen  = اسم الصفحة ورقم السطر (finance.html:529) — أقصى 40 حرف
//   version = رقم الإصدار + '/' + كود التصنيف التفصيلي (20261129e/EM) — أقصى 20 حرف

export const CATS = {
  ELEMENT_MISSING: {
    label: 'عنصر ناقص في الشاشة',
    happens: 'زرار أو جزء من الشاشة مش موجود، فدوسة الموظف ماعملتش حاجة.',
    cause: 'الصفحة كانت لسه بتحمّل أو ناقصة جزء، فالكود مالقاش الحاجة اللي بيدور عليها.',
    who: 'المطور',
    fix: 'حدّث الصفحة (Ctrl+F5) وكمّل. لو اتكرر على نفس الشاشة، ده عيب برمجي بيتصلح من المطور.'
  },
  FUNC_MISSING: {
    label: 'زرار مالوش وظيفة',
    happens: 'زرار اتضغط وماعملش اللي المفروض يعمله.',
    cause: 'الصفحة شغالة بنسخة قديمة من ملف، أو جزء من الكود مش متحمّل.',
    who: 'المطور',
    fix: 'حدّث الصفحة (Ctrl+F5)، غالباً بتروح لوحدها. لو لسه موجود، عيب برمجي بيتصلح من المطور.'
  },
  PROP_MISSING: {
    label: 'بيانات ناقصة',
    happens: 'الشاشة استلمت بيانات ناقصة، فسطر أو رقم مالوش قيمة ووقف العرض.',
    cause: 'سجل في قاعدة البيانات مافهوش الحقل اللي الشاشة محتاجه.',
    who: 'المطور',
    fix: 'حدّث الصفحة وجرب تاني. لو اتكرر، المطور يراجع السجل الناقص.'
  },
  NETWORK: {
    label: 'مشكلة شبكة',
    happens: 'الإنترنت وقف أو كان ضعيف، فالتطبيق ماقدرش يوصل لقاعدة البيانات.',
    cause: 'انقطاع أو بطء في الشبكة وقت الاستخدام.',
    who: 'الموظف / شبكة الشركة',
    fix: 'اتأكد إن الإنترنت شغال وحدّث الصفحة. لو اتكرر من أكتر من موظف، المشكلة في شبكة الشركة.'
  },
  PERMISSION_DENIED: {
    label: 'مرفوض بالصلاحيات',
    happens: 'الموظف حاول يفتح أو يعمل حاجة رتبته مالهاهاش صلاحية، فالنظام منعه.',
    cause: 'الصلاحية مش متفعّلة لرتبة الموظف.',
    who: 'الأدمن (شاشة الرتب)',
    fix: 'لو المفروض يعملها: افتح شاشة الرتب وضيف الصلاحية لرتبته. لو مش المفروض، النظام شغال صح ومفيش حاجة تتعمل.'
  },
  SAVE_FAILED: {
    label: 'حفظ مامشيش',
    happens: 'الموظف دوس حفظ والبيانات ماسجلتش، فآخر تعديل ممكن يكون ضاع.',
    cause: 'الحفظ مالقاش اتصال، أو السيرفر رفض العملية.',
    who: 'الموظف / المطور',
    fix: 'الموظف يراجع إن البيانات اتحفظت قبل ما يعيد، وبعدين يجرب مرة واحدة. لو اتكرر، بلّغ المطور.'
  },
  LOAD_FAILED: {
    label: 'تحميل مامشيش',
    happens: 'الشاشة ماقدرتش تجيب بياناتها، فظهرت فاضية أو ناقصة.',
    cause: 'الطلب على قاعدة البيانات مارجعش.',
    who: 'الموظف / المطور',
    fix: 'حدّث الصفحة (Ctrl+F5). لو اشتغلت، كانت مشكلة مؤقتة. لو اتكررت، بلّغ المطور.'
  },
  PARSE: {
    label: 'ملف أو رد غير مقروء',
    happens: 'ملف كان بيترفع أو رد جاي من السيرفر كان مش سليم، فالعملية وقفت.',
    cause: 'الملف مش بنفس الشكل المتوقع، أو الرد اتقطع.',
    who: 'الموظف / المطور',
    fix: 'لو ده حصل مع رفع شيت: راجع الملف وجرب تاني. غير كده، عيب برمجي بيتصلح من المطور.'
  },
  QUOTA: {
    label: 'حد الاستخدام اليومي',
    happens: 'قاعدة البيانات وصلت حدها اليومي، فالتطبيق وقف يقرأ ويكتب مؤقتاً.',
    cause: 'عدد القراءات أو الكتابات عدّى الحد المجاني لليوم.',
    who: 'المطور',
    fix: 'يستنى لحد ما الحد يتجدد (حوالي 10 الصبح) والتطبيق يرجع لوحده. لو بقى يتكرر كل يوم، لازم تقليل القراءات.'
  },
  CHUNK: {
    label: 'نسخة قديمة من الملفات',
    happens: 'الصفحة كانت مفتوحة بنسخة قديمة بعد تحديث، فجزء من الملفات ماجاش.',
    cause: 'المتصفح لسه شايل ملفات الإصدار القديم.',
    who: 'الموظف (تحديث الصفحة)',
    fix: 'حدّث الصفحة (Ctrl+F5). غالباً بتروح لوحدها بعد أول تحديث.'
  },
  TIMEOUT: {
    label: 'الاتصال بطيء',
    happens: 'الطلب قعد وقت طويل من غير رد، فالعملية اتلغت.',
    cause: 'بطء في الشبكة أو في قاعدة البيانات.',
    who: 'الموظف / المطور',
    fix: 'حدّث الصفحة وجرب تاني. لو بقى يتكرر في نفس الوقت كل يوم، بلّغ المطور.'
  },
  STORAGE: {
    label: 'مشكلة في متصفح الموظف',
    happens: 'المتصفح رفض يخزن بيانات مؤقتة، فالصفحة ممكن تفقد الكاش.',
    cause: 'مساحة المتصفح مليانة، أو إعدادات الخصوصية بتمنع التخزين.',
    who: 'الموظف',
    fix: 'يفتح التطبيق في نافذة عادية (مش تصفح متخفي) ويفرّغ مساحة، وبعدين يحدّث الصفحة.'
  },
  UNCLASSIFIED: {
    label: 'خطأ برمجي',
    happens: 'خطأ برمجي في الشاشة دي، بيتصلح من المطور، بلغنا بيه.',
    cause: 'الخطأ مش من الحالات المعروفة، فمحتاج مراجعة من المطور.',
    who: 'المطور',
    fix: 'حدّث الصفحة وكمّل. لو اتكرر، بلّغ الدعم بالوقت واسم الشاشة.'
  },
  /* سجل قياس البطء: مش خطأ، ده رقم اتقاس على جهاز الموظف (الدالة والمدة).
     الشاشة بتفك الرقم ده في explain() تحت عشان تقول اسم الدالة والمدة بالعربي. */
  SLOW: {
    label: 'بطء في الشاشة',
    happens: 'الشاشة اتأخرت والموظف حس إن الصفحة مش بتستجيب.',
    cause: 'ده سجل قياس من الإصدار الجديد: بيقول الدالة اللي خدت وقت والمدة بالظبط.',
    who: 'المطور',
    fix: 'لو المدة فوق ثانية، السبب اتحدد من السطر ده. ابعت السجل للمطور.'
  }
};

// التصنيف التفصيلي (كود قصير بيتحفظ في حقل version) → الاسم الكامل.
export const SUB = {
  EM: 'ELEMENT_MISSING', FN: 'FUNC_MISSING', PR: 'PROP_MISSING', NW: 'NETWORK',
  PM: 'PERMISSION_DENIED', SV: 'SAVE_FAILED', LD: 'LOAD_FAILED', JS: 'PARSE',
  QT: 'QUOTA', CH: 'CHUNK', TO: 'TIMEOUT', ST: 'STORAGE', UN: 'UNCLASSIFIED',
  SLOW: 'SLOW'
};

// التصنيف العام المسموح في قواعد Firebase (حقل code).
const BROAD = {
  NETWORK: 'NETWORK', PERMISSION_DENIED: 'PERMISSION_DENIED',
  SAVE_FAILED: 'SAVE_FAILED', LOAD_FAILED: 'LOAD_FAILED'
};
const FROM_BROAD = {
  NETWORK: 'NETWORK', PERMISSION_DENIED: 'PERMISSION_DENIED',
  SAVE_FAILED: 'SAVE_FAILED', LOAD_FAILED: 'LOAD_FAILED'
};

export function subOf(cat) {
  for (const k in SUB) if (SUB[k] === cat) return k;
  return 'UN';
}
export function broadOf(cat) { return BROAD[cat] || 'UNKNOWN'; }

// تصنيف رسالة الخطأ لنوع مفهوم.
export function classify(msg, errCode) {
  const m = String(msg || '');
  const c = String(errCode || '').toLowerCase();
  if (/permission-denied/i.test(c) || /Missing or insufficient permissions|insufficient permissions/i.test(m)) return 'PERMISSION_DENIED';
  if (/resource-exhausted/i.test(c) || /quota|QuotaExceeded|RESOURCE_EXHAUSTED/i.test(m)) return 'QUOTA';
  if (/Failed to fetch dynamically imported module|ChunkLoadError|Importing a module script failed|dynamically imported module|MIME type/i.test(m)) return 'CHUNK';
  if (/reading ['"]classList['"]/.test(m)) return 'ELEMENT_MISSING';
  if (/is not a function|undefined is not a function/.test(m)) return 'FUNC_MISSING';
  if (/localStorage|sessionStorage|SecurityError|operation is insecure/i.test(m)) return 'STORAGE';
  if (/deadline-exceeded|timed out|timeout/i.test(m)) return 'TIMEOUT';
  if (/JSON\.parse|Unexpected token|not valid JSON|Unexpected end of JSON/i.test(m)) return 'PARSE';
  if (/unavailable/i.test(c) || /Failed to fetch|NetworkError|network error|ERR_INTERNET|ERR_NETWORK|net::/i.test(m)) return 'NETWORK';
  if (/setDoc|updateDoc|addDoc|write batch/i.test(m)) return 'SAVE_FAILED';
  if (/getDoc|onSnapshot|snapshot|Failed to load/i.test(m)) return 'LOAD_FAILED';
  if (/Cannot read propert|Cannot set propert|of undefined|of null/i.test(m)) return 'PROP_MISSING';
  return 'UNCLASSIFIED';
}

// اسم الصفحة + رقم السطر اللي بيتحفظ في حقل screen (أقصى 40 حرف حسب القواعد).
export function screenOf(file, line) {
  const f = String(file || '').split('/').pop().split('?')[0].replace(/[^\w.\-]/g, '').slice(0, 30) || 'index.html';
  const n = Number(line) > 0 ? String(Math.floor(Number(line))).slice(0, 6) : '';
  return (f + (n ? ':' + n : '')).slice(0, 40);
}

// رقم الإصدار + كود التصنيف (أقصى 20 حرف حسب القواعد).
export function versionOf(build, cat) {
  return (String(build || 'unknown').slice(0, 10) + '/' + subOf(cat)).slice(0, 20);
}

// فك سطر الخطأ: التصنيف + الصفحة + السطر + الإصدار.
export function decode(row) {
  const r = row || {};
  const v = String(r.version || '');
  const sl = v.indexOf('/');
  const build = sl > 0 ? v.slice(0, sl) : v;
  const sub = sl > 0 ? v.slice(sl + 1).trim().toUpperCase() : '';
  let cat = SUB[sub] || '';
  if (!cat) {
    const broad = String(r.code || '').trim().toUpperCase();
    cat = FROM_BROAD[broad] || (CATS[broad] ? broad : 'UNCLASSIFIED');
  }
  const scr = String(r.screen || '').trim();
  const cut = scr.lastIndexOf(':');
  const file = cut > 0 ? scr.slice(0, cut) : scr;
  const line = cut > 0 ? scr.slice(cut + 1) : '';
  return { cat, file, line, build, screen: scr };
}

export function screenOfRow(row) {
  const d = decode(row);
  if (d.cat === 'SLOW') return slowOf(d.screen).ar;
  return d.file || '';
}

// أخطاء اتصلحت فعلاً في إصدار أحدث.
export const KNOWN_FIXES = [
  { cat: 'ELEMENT_MISSING', file: /finance\.html/i, build: '20261129d', note: 'فلتر الأعمدة في الإدارة المالية' },
  { cat: 'FUNC_MISSING', file: /finance\.html/i, build: '20261129d', note: 'فلتر الأعمدة في الإدارة المالية' }
];

const isBuild = (v) => /^\d{8}[a-z]$/.test(String(v || ''));

export function statusOf(row, currentBuild, override, fromServer) {
  if (override === 'fixed') return { kind: 'fixed', text: fromServer ? 'اتصلح' : 'اتصلح (على الجهاز ده)' };
  if (override === 'new') return { kind: 'new', text: fromServer ? 'جديد' : 'جديد (على الجهاز ده)' };
  const d = decode(row);
  const v = String(d.build || '');
  const now = isBuild(currentBuild) ? String(currentBuild) : '';
  if (!v || v === 'unknown') return { kind: 'old', text: 'إصدار غير معروف' };
  if (!now || v === now) return { kind: 'new', text: 'جديد' };
  if (v < now) {
    const fix = KNOWN_FIXES.find(k => k.cat === d.cat && k.file.test(d.file || ''));
    if (fix) return { kind: 'fixed', text: 'اتصلح في إصدار ' + fix.build, note: fix.note };
    return { kind: 'new', text: 'جديد', note: 'الخطأ جه من إصدار أقدم (' + v + ')' };
  }
  return { kind: 'new', text: 'جديد' };
}

// شرح كامل لسطر خطأ واحد.
// أسماء الدوال اللي بنقيسها بالعربي (بتظهر في شاشة الأخطاء بدل الاسم اللاتيني لوحده).
const SLOW_NAMES = {
  __renderTableNow: 'رسم جدول المخزون', renderTable: 'رسم جدول المخزون', renderTabs: 'رسم التبويبات',
  applyPermissionsToUI: 'تطبيق الصلاحيات', renderUnifiedUserList: 'قائمة المستخدمين',
  syncSoldAndBookedOnce: 'مزامنة المبيع والمحجوز', updateDashboardPulse: 'لوحة الأرقام',
  renderHotDeals: 'أفضل العروض', renderResale: 'الريسيل', renderAnalyticsTab: 'تحليلات الأداء',
  freeze: 'تجميد', renderRate: 'رسم متكرر'
};

// سطر القياس اللي بيتحفظ في حقل screen شكله: اسم_الدالة_المدة بالمللي ثانية (renderTable_1780).
// لو مفيش مدة أو الاسم مش معروف بنقولها صريح بدل ما نخمّن.
export function slowOf(screen) {
  const raw = String(screen || '');
  const i = raw.lastIndexOf('_');
  const name = i > 0 ? raw.slice(0, i) : raw;
  const n = Number(i > 0 ? raw.slice(i + 1) : '') || 0;
  const ar = SLOW_NAMES[name] || name || 'حاجة مش معروفة';
  const secs = n >= 1000 ? (n / 1000).toFixed(1) + ' ثانية' : n + ' مللي ثانية';
  if (name === 'renderRate') {
    return {
      name, n, ar,
      label: 'رسم متكرر — ' + n + ' مرة في الدقيقة',
      happens: 'الجدول اترسم ' + n + ' مرة في الدقيقة الأخيرة، يعني أكتر من مرة كل ثانية.',
      cause: 'رسم الجدول ' + n + ' مرة في الدقيقة على جهاز الموظف. ده رقم مقاس مش تخمين.'
    };
  }
  if (!n) {
    return {
      name, n, ar,
      label: 'بطء في ' + ar,
      happens: 'الشاشة اتأخرت والموظف حس إنها مش بتستجيب.',
      cause: 'السجل ده مش فيه رقم المدة، فمش بنقدر نحدد السبب من السطر ده.'
    };
  }
  if (name === 'freeze') {
    return {
      name, n, ar,
      label: 'تجميد الصفحة — ' + secs,
      happens: 'الصفحة وقفت ' + secs + ' ومفيش حاجة كانت بتشتغل على الشاشة.',
      cause: 'الصفحة وقفت ' + secs + ' ومفيش دالة من اللي بنقيسها كانت شغالة وقتها، فالسبب لسه مش متحدد. السجل ده بيثبت إن التجميد حصل وقد إيه، مش بيقول السبب.'
    };
  }
  return {
    name, n, ar,
    label: 'بطء في ' + ar + ' — ' + secs,
    happens: 'الشاشة اتأخرت ' + secs + ' في ' + ar + '، والموظف حس إن الصفحة مش بتستجيب.',
    cause: 'الدالة ' + name + ' (' + ar + ') خدت ' + n + ' مللي ثانية على جهاز الموظف. ده رقم مقاس مش تخمين.'
  };
}

export function explain(row, currentBuild, override, fromServer) {
  const d = decode(row);
  const c = CATS[d.cat] || CATS.UNCLASSIFIED;
  const st = statusOf(row, currentBuild, override, fromServer);
  const out = {
    cat: d.cat, file: d.file, line: d.line, build: d.build, screen: d.screen,
    label: c.label, happens: c.happens, cause: c.cause, who: c.who, fix: c.fix,
    status: st
  };
  if (d.cat === 'SLOW') {
    const s = slowOf(d.screen);
    out.label = s.label;
    out.happens = s.happens;
    out.cause = s.cause;
  }
  return out;
}
