export const SCHOOL_PRICING_TIERS = [
  {
    id: 'tier_foundation',
    name: 'باقة التأسيس للقدرات',
    badge: 'الأساسية',
    tagline: 'تأسيس متين لطلاب الثاني ثانوي في مسار القدرات العامة مع بنك أسئلة قياس المعتمد.',
    basePricePerStudent: 45,
    paths: ['القدرات العامة (كمي + لفظي)'],
    modules: ['الإدارة المدرسية والمقاعد', 'بنك الأسئلة الموحد والتجميعات', 'المسارات والدورات التأسيسية'],
    color: 'from-blue-600 to-cyan-600',
    border: 'border-blue-200 dark:border-blue-800',
    bg: 'bg-blue-50/50 dark:bg-blue-950/20',
    isPopular: false,
  },
  {
    id: 'tier_excellence',
    name: 'باقة التميز الأكاديمي',
    badge: 'الأكثر اختياراً بين المدارس ⭐',
    tagline: 'الحزمة المتكاملة للقدرات والتحصيلي مع الفصول الذكية، ورادار الفجوات، وشهادات التكريم الملكية.',
    basePricePerStudent: 75,
    paths: ['القدرات العامة (كمي + لفظي)', 'التحصيلي العلمي والأدبي'],
    modules: [
      'الإدارة المدرسية والمقاعد',
      'بنك الأسئلة الشامل',
      'منظومة الاختبارات المدرسية',
      'المسارات والدورات التدريبية',
      'الفيديوهات التفاعلية والأسئلة المدمجة',
      'الفصل الذكي وريموت المعلم التفاعلي',
    ],
    color: 'from-indigo-600 to-purple-600',
    border: 'border-indigo-300 dark:border-indigo-700 ring-2 ring-indigo-500/30',
    bg: 'bg-indigo-50/60 dark:bg-indigo-950/30',
    isPopular: true,
  },
  {
    id: 'tier_smart_vip',
    name: 'باقة المدرسة الذكية VIP',
    badge: 'الخيار الشامل للريادة 👑',
    tagline: 'كافة مسارات المنصة ووحداتها الـ 11 بالكامل، مع الذكاء الاصطناعي التوليدي من الـ PDF والمعلم السقراطي الناطق.',
    basePricePerStudent: 110,
    paths: ['القدرات العامة', 'التحصيلي (علمي + أدبي)', 'اختبارات نافس الوطنية'],
    modules: [
      'جميع وحدات المنصة الـ 11 بدون استثناء',
      'توليد الاختبارات من PDF بالذكاء الاصطناعي',
      'المعلم السقراطي الذكي والسبورة الناطقة',
      'استيراد مباشر من شيتات نظام نور',
      'العلامة المدرسية الخاصة (White-Label) وشعار المدرسة',
      'حوكمة استهلاك الذكاء الاصطناعي (AI Quota)',
      'تقارير رادار الفجوات والخطط العلاجية',
      'حصص البث المباشر والدعم الفني المخصص',
    ],
    color: 'from-amber-600 to-yellow-500',
    border: 'border-amber-300 dark:border-amber-700',
    bg: 'bg-amber-50/60 dark:bg-amber-950/30',
    isPopular: false,
  },
  {
    id: 'tier_custom',
    name: 'الباقة المخصصة للمجمعات',
    badge: 'مرونة تامة',
    tagline: 'تصميم عقد مخصص وفق متطلبات المدارس الكبرى والمجمعات التعليمية والمراكز الرائدة.',
    basePricePerStudent: 90,
    paths: ['تحديد مخصص حسب متطلبات المدرسة'],
    modules: ['اختيار مرن من بين وحدات المنصة الـ 11 حسب حاجة كل مرحلة'],
    color: 'from-emerald-600 to-teal-600',
    border: 'border-emerald-200 dark:border-emerald-800',
    bg: 'bg-emerald-50/50 dark:bg-emerald-950/20',
    isPopular: false,
  },
];

export type SchoolPricingTier = (typeof SCHOOL_PRICING_TIERS)[number];

export interface SchoolPricingSummary {
  pricePerStudent: number;
  totalContract: number;
  retailCost: number;
  totalSavings: number;
  savingsPercent: number;
}

export function computeSchoolPricingSummary(
  selectedTier: SchoolPricingTier,
  studentCount: number,
  billingCycle: 'annual' | 'term',
): SchoolPricingSummary {
  let rate = selectedTier.basePricePerStudent;

  if (studentCount >= 1000) {
    rate *= 0.70;
  } else if (studentCount >= 500) {
    rate *= 0.80;
  } else if (studentCount >= 200) {
    rate *= 0.90;
  }

  if (billingCycle === 'annual') {
    rate *= 0.85;
  }

  const pricePerStudent = Math.round(rate);
  const totalContract = pricePerStudent * studentCount;
  const retailCost = studentCount * 420;
  const totalSavings = Math.max(0, retailCost - totalContract);
  const savingsPercent = Math.round((totalSavings / retailCost) * 100);

  return {
    pricePerStudent,
    totalContract,
    retailCost,
    totalSavings,
    savingsPercent,
  };
}

export function formatSchoolMoney(amount: number): string {
  return new Intl.NumberFormat('ar-SA', {
    style: 'currency',
    currency: 'SAR',
    maximumFractionDigits: 0,
  }).format(amount);
}
