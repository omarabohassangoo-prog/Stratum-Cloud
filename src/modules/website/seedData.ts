import type {
  BlogArticleRecord,
  CareerJobRecord,
  ErrorTemplateRecord,
  FaqItemRecord,
  LocalizedText,
  PageRecord,
  PageTemplate,
  TestimonialRecord,
  WebsiteDataState,
} from './types.ts';

const L = (en: string, ar: string): LocalizedText => ({ en, ar });

interface CorePageSeed {
  slug: string;
  path: string;
  category: PageRecord['category'];
  template: PageTemplate;
  title: LocalizedText;
  description: LocalizedText;
  keyword: string;
  schemaType: PageRecord['seo']['schemaType'];
  allowAds?: boolean;
  sections?: PageRecord['blocks'];
}

const CORE_PAGE_SEEDS: CorePageSeed[] = [
  {
    slug: 'home',
    path: '/',
    category: 'core',
    template: 'home',
    title: L(
      'Stratum Cloud – Enterprise Cloud Services & API Governance',
      'ستراتوم كلاود – منصة الخدمات السحابية المؤسسية وحوكمة الواجهات'
    ),
    description: L(
      'Modular enterprise cloud platform uniting 75 independent service APIs, immutable environment governance, bilingual RTL/LTR administration, and live health probes.',
      'منصة سحابية مؤسسية معيارية تجمع 75 خدمة مستقلة عبر واجهات API، مع حوكمة بيئية غير قابلة للتعديل ولوحة إدارة ثنائية اللغة وفحوصات جاهزية مباشرة.'
    ),
    keyword: 'enterprise cloud platform',
    schemaType: 'WebSite',
    allowAds: true,
    sections: [
      {
        id: 'home-capabilities',
        type: 'grid',
        heading: L('Built for Regulated, High-Scale Operations', 'مصممة للعمليات المؤسسية عالية الاعتمادية'),
        body: L(
          'Every service runs behind a versioned API contract with strict configuration isolation and transparent operational state.',
          'تعمل كل خدمة خلف عقد API مُصدَر مع عزل صارم للإعدادات وشفافية كاملة لحالة التشغيل الفعلية.'
        ),
        items: [
          {
            title: L('75 Independent Service APIs', '75 واجهة خدمة مستقلة'),
            description: L(
              'Mounted at /api/v1/<slug> with OpenAPI 3.1 contracts, per-service rate limits, idempotency replay, and circuit breakers.',
              'مرتبطة على /api/v1/<slug> مع عقود OpenAPI 3.1 وتحديد معدل الطلبات ومنع التكرار وقواطع الدائرة.'
            ),
            href: '/services',
          },
          {
            title: L('Immutable Environment Engine', 'محرك بيئة غير قابل للتعديل'),
            description: L(
              'Parse, validate, version, mask secrets, and roll back 624 configuration variables with AES-256-GCM encrypted history.',
              'قراءة وتحقق وإصدار وحجب الأسرار والتراجع عن 624 متغيراً بيئياً مع سجل مشفر بمعيار AES-256-GCM.'
            ),
            href: '/platform',
          },
          {
            title: L('Native Arabic RTL & English LTR', 'دعم أصيل للعربية RTL والإنجليزية LTR'),
            description: L(
              'Dynamic three-tier content resolution across database records, global settings, and modular locale files.',
              'نظام حل محتوى ثلاثي المستويات بين قاعدة البيانات والإعدادات العامة وملفات الترجمة المعيارية.'
            ),
            href: '/features',
          },
          {
            title: L('Honest Real-Time Probes', 'فحوصات جاهزية حقيقية ومباشرة'),
            description: L(
              'Real runtime and TCP checks report healthy, degraded, or unreachable services honestly without fabricated statuses.',
              'فحوصات فعلية للتشغيل والاتصال تعرض حالة كل خدمة بصدق دون أي حالات وهمية.'
            ),
            href: '/status',
          },
          {
            title: L('Privacy-First Analytics & Consent', 'تحليلات تحترم الخصوصية والموافقة'),
            description: L(
              'Respects Do Not Track, anonymizes IPs, strips PII and credentials, and gates optional cookies behind explicit consent.',
              'تحترم إشارة Do Not Track وتخفي عناوين IP وتمنع جمع أي بيانات شخصية أو أسرار.'
            ),
            href: '/privacy',
          },
          {
            title: L('Enterprise SEO & Compliance', 'تحسين محركات البحث والامتثال'),
            description: L(
              'Dynamic XML sitemaps, hreflang, Schema.org JSON-LD, redirect rules, robots.txt, and policy-compliant AdSense controls.',
              'خرائط XML ديناميكية ووسوم hreflang وبيانات منظمة وتحويلات آمنة وضوابط AdSense متوافقة مع السياسات.'
            ),
            href: '/security',
          },
        ],
      },
      {
        id: 'home-status',
        type: 'status_board',
        heading: L('Live Platform Health', 'حالة المنصة المباشرة'),
        body: L(
          'Pulled directly from the Service Management Application with zero secret exposure.',
          'مُحدّثة مباشرة من تطبيق إدارة الخدمات دون كشف أي أسرار.'
        ),
      },
      {
        id: 'home-ad-mid',
        type: 'ad_slot',
        adPlacementId: 'home-content-bottom',
      },
      {
        id: 'home-articles',
        type: 'article_list',
        heading: L('Latest from Engineering', 'أحدث مقالات الهندسة'),
      },
      {
        id: 'home-faq',
        type: 'faq_list',
        heading: L('Frequently Asked Questions', 'الأسئلة الشائعة'),
      },
    ],
  },
  {
    slug: 'about',
    path: '/about',
    category: 'company',
    template: 'marketing',
    title: L('About Us – Stratum Cloud', 'من نحن – ستراتوم كلاود'),
    description: L('Learn how Stratum Cloud architects reliable, transparent, multilingual cloud infrastructure for global engineering teams.', 'تعرف على كيفية بناء ستراتوم كلاود لبنية سحابية موثوقة وشفافة ومتعددة اللغات.'),
    keyword: 'about stratum cloud',
    schemaType: 'Organization',
    allowAds: false,
  },
  {
    slug: 'features',
    path: '/features',
    category: 'product',
    template: 'marketing',
    title: L('Platform Features – Stratum Cloud', 'مزايا المنصة – ستراتوم كلاود'),
    description: L('Explore modular service APIs, configuration snapshots, RBAC, circuit breakers, SEO automation, and privacy-aware analytics.', 'استكشف واجهات الخدمات المعيارية ولقطات الإعدادات وصلاحيات RBAC والتحليلات الآمنة.'),
    keyword: 'cloud platform features',
    schemaType: 'WebPage',
    allowAds: true,
  },
  {
    slug: 'platform',
    path: '/platform',
    category: 'product',
    template: 'marketing',
    title: L('Platform Overview – Stratum Cloud', 'نظرة عامة على المنصة – ستراتوم كلاود'),
    description: L('Unified architecture combining environment management, service orchestration, API gateway, and public web governance.', 'بنية موحدة تجمع إدارة البيئة وتنسيق الخدمات وبوابة API وحوكمة الموقع العام.'),
    keyword: 'cloud platform overview',
    schemaType: 'SoftwareApplication',
    allowAds: false,
  },
  {
    slug: 'services',
    path: '/services',
    category: 'product',
    template: 'services',
    title: L('Cloud Services Catalog – 75 Modular APIs', 'دليل الخدمات السحابية – 75 واجهة معيارية'),
    description: L('Browse all 75 enterprise service categories covering auth, storage, queues, cache, observability, security, and deployment.', 'تصفح جميع فئات الخدمات الـ 75 من المصادقة والتخزين والطوابير إلى المراقبة والأمان والنشر.'),
    keyword: 'cloud services catalog',
    schemaType: 'Service',
    allowAds: true,
  },
  {
    slug: 'solutions',
    path: '/solutions',
    category: 'product',
    template: 'marketing',
    title: L('Industry Solutions – Stratum Cloud', 'حلول القطاعات – ستراتوم كلاود'),
    description: L('Tailored cloud governance blueprints for fintech, healthcare, e-commerce, SaaS, and government workloads.', 'حلول سحابية مخصصة للتقنية المالية والرعاية الصحية والتجارة الإلكترونية والمنصات الحكومية.'),
    keyword: 'enterprise cloud solutions',
    schemaType: 'WebPage',
    allowAds: false,
  },
  {
    slug: 'products',
    path: '/products',
    category: 'product',
    template: 'marketing',
    title: L('Products Suite – Stratum Cloud', 'حزمة المنتجات – ستراتوم كلاود'),
    description: L('Stratum Core Engine, API Gateway, Governance Console, Public Web CMS, SEO Engine, and Privacy Analytics.', 'محرك ستراتوم الأساسي وبوابة API ولوحة الحوكمة ونظام إدارة المحتوى وتحسين محركات البحث.'),
    keyword: 'cloud products',
    schemaType: 'Product',
    allowAds: false,
  },
  {
    slug: 'pricing',
    path: '/pricing',
    category: 'product',
    template: 'pricing',
    title: L('Pricing – Stratum Cloud', 'الأسعار – ستراتوم كلاود'),
    description: L('Transparent pricing tiers for startups, scaling engineering teams, and regulated global enterprises.', 'باقات أسعار شفافة للشركات الناشئة والفرق النامية والمؤسسات العالمية المنظمة.'),
    keyword: 'cloud pricing',
    schemaType: 'Product',
    allowAds: false,
  },
  {
    slug: 'plans',
    path: '/plans',
    category: 'product',
    template: 'pricing',
    title: L('Plans & Subscriptions – Stratum Cloud', 'الباقات والاشتراكات – ستراتوم كلاود'),
    description: L('Compare Starter, Growth, and Enterprise subscription plans including SLA, RBAC, and dedicated deployment options.', 'قارن بين باقات البداية والنمو والمؤسسات مع اتفاقيات مستوى الخدمة وخيارات النشر.'),
    keyword: 'cloud subscription plans',
    schemaType: 'WebPage',
    allowAds: false,
  },
  {
    slug: 'trial',
    path: '/trial',
    category: 'product',
    template: 'marketing',
    title: L('Start Your Free Trial – Stratum Cloud', 'ابدأ تجربتك المجانية – ستراتوم كلاود'),
    description: L('Launch a sandboxed Stratum Cloud workspace with full bilingual admin access and API gateway testing.', 'أطلق بيئة عمل تجريبية متكاملة مع وصول كامل للوحة الإدارة وبوابة API.'),
    keyword: 'free cloud trial',
    schemaType: 'WebPage',
    allowAds: false,
  },
  {
    slug: 'enterprise',
    path: '/enterprise',
    category: 'product',
    template: 'marketing',
    title: L('Enterprise Solutions – Stratum Cloud', 'حلول المؤسسات – ستراتوم كلاود'),
    description: L('Dedicated isolation, custom compliance controls, multi-region readiness, and 24/7 engineering support.', 'عزل مخصص وضوابط امتثال متقدمة وجاهزية متعددة المناطق ودعم هندسي على مدار الساعة.'),
    keyword: 'enterprise cloud governance',
    schemaType: 'Service',
    allowAds: false,
  },
  {
    slug: 'customers',
    path: '/customers',
    category: 'company',
    template: 'marketing',
    title: L('Customer Success – Stratum Cloud', 'نجاح العملاء – ستراتوم كلاود'),
    description: L('How platform teams standardize service configuration and eliminate secret drift with Stratum Cloud.', 'كيف توحد فرق المنصات إعدادات الخدمات وتمنع تسرب الأسرار مع ستراتوم كلاود.'),
    keyword: 'customer success',
    schemaType: 'WebPage',
    allowAds: false,
  },
  {
    slug: 'case-studies',
    path: '/case-studies',
    category: 'content',
    template: 'blog',
    title: L('Case Studies – Stratum Cloud', 'دراسات الحالة – ستراتوم كلاود'),
    description: L('Architecture deep-dives from organizations running modular enterprise cloud stacks.', 'دراسات معمارية مفصلة لمؤسسات تشغل بنية سحابية معيارية.'),
    keyword: 'cloud case studies',
    schemaType: 'WebPage',
    allowAds: true,
  },
  {
    slug: 'reviews',
    path: '/reviews',
    category: 'company',
    template: 'marketing',
    title: L('Customer Reviews – Stratum Cloud', 'تقييمات العملاء – ستراتوم كلاود'),
    description: L('Verified engineering feedback on operational clarity, RTL quality, and API reliability.', 'آراء الفرق الهندسية حول وضوح التشغيل ودعم العربية واعتمادية الواجهات.'),
    keyword: 'customer reviews',
    schemaType: 'WebPage',
    allowAds: false,
  },
  {
    slug: 'testimonials',
    path: '/testimonials',
    category: 'company',
    template: 'marketing',
    title: L('Testimonials – Stratum Cloud', 'شهادات العملاء – ستراتوم كلاود'),
    description: L('Quotes from CTOs, SRE leads, and security architects adopting Stratum Cloud.', 'شهادات قادة التقنية ومهندسي الاعتمادية ومعماريي الأمن.'),
    keyword: 'testimonials',
    schemaType: 'WebPage',
    allowAds: false,
  },
  {
    slug: 'partners',
    path: '/partners',
    category: 'company',
    template: 'marketing',
    title: L('Partners Ecosystem – Stratum Cloud', 'منظومة الشركاء – ستراتوم كلاود'),
    description: L('Cloud infrastructure, observability, security, and consulting partners integrated with Stratum Cloud.', 'شركاء البنية التحتية والمراقبة والأمان والاستشارات.'),
    keyword: 'cloud partners',
    schemaType: 'WebPage',
    allowAds: false,
  },
  {
    slug: 'integrations',
    path: '/integrations',
    category: 'product',
    template: 'services',
    title: L('Integrations – Stratum Cloud', 'التكاملات – ستراتوم كلاود'),
    description: L('Connect PostgreSQL, Redis, S3, SMTP, Stripe, Prometheus, OpenTelemetry, and OAuth providers safely.', 'اربط PostgreSQL وRedis وS3 وSMTP وStripe وPrometheus وOpenTelemetry ومزودي OAuth بأمان.'),
    keyword: 'cloud integrations',
    schemaType: 'WebPage',
    allowAds: false,
  },
  {
    slug: 'api-overview',
    path: '/api-overview',
    category: 'developers',
    template: 'documentation',
    title: L('API Overview – Stratum Cloud', 'نظرة عامة على API – ستراتوم كلاود'),
    description: L('Versioned /api/v1 architecture, authentication schemes, correlation IDs, idempotency, and error envelope.', 'بنية /api/v1 المصدارة وآليات المصادقة ومعرفات التتبع ومنع التكرار ومعالجة الأخطاء.'),
    keyword: 'api overview',
    schemaType: 'WebPage',
    allowAds: true,
  },
  {
    slug: 'developers',
    path: '/developers',
    category: 'developers',
    template: 'documentation',
    title: L('Developer Portal – Stratum Cloud', 'بوابة المطورين – ستراتوم كلاود'),
    description: L('Quickstarts, SDK patterns, OpenAPI 3.1 contracts, webhook guidelines, and event bus recipes.', 'أدلة البدء السريع وأنماط SDK وعقود OpenAPI 3.1 وإرشادات Webhooks والأحداث.'),
    keyword: 'developer portal',
    schemaType: 'WebPage',
    allowAds: true,
  },
  {
    slug: 'api-docs',
    path: '/api-docs',
    category: 'developers',
    template: 'documentation',
    title: L('API Documentation – Stratum Cloud', 'توثيق API – ستراتوم كلاود'),
    description: L('Complete reference for public website, SEO, analytics, consent, AdSense, maintenance, and 75 service APIs.', 'المرجع الكامل لواجهات الموقع العام وSEO والتحليلات والموافقة والصيانة والخدمات الـ 75.'),
    keyword: 'api documentation',
    schemaType: 'WebPage',
    allowAds: true,
  },
  {
    slug: 'docs',
    path: '/docs',
    category: 'developers',
    template: 'documentation',
    title: L('Documentation Center – Stratum Cloud', 'مركز التوثيق – ستراتوم كلاود'),
    description: L('Architecture manuals, deployment blueprints, security hardening guides, and bilingual localization docs.', 'أدلة المعمارية ومخططات النشر وتأمين الأنظمة والتوطين ثنائي اللغة.'),
    keyword: 'documentation center',
    schemaType: 'WebPage',
    allowAds: true,
  },
  {
    slug: 'knowledge-base',
    path: '/knowledge-base',
    category: 'developers',
    template: 'documentation',
    title: L('Knowledge Base – Stratum Cloud', 'قاعدة المعرفة – ستراتوم كلاود'),
    description: L('Troubleshooting playbooks, configuration references, and operational checklists.', 'أدلة استكشاف الأخطاء ومراجع الإعدادات وقوائم التحقق التشغيلية.'),
    keyword: 'knowledge base',
    schemaType: 'WebPage',
    allowAds: true,
  },
  {
    slug: 'tutorials',
    path: '/tutorials',
    category: 'developers',
    template: 'blog',
    title: L('Tutorials – Stratum Cloud', 'الدروس التطبيقية – ستراتوم كلاود'),
    description: L('Step-by-step hands-on guides for configuring APIs, maintenance windows, and dynamic pages.', 'خطوات عملية لضبط الواجهات ونوافذ الصيانة والصفحات الديناميكية.'),
    keyword: 'cloud tutorials',
    schemaType: 'WebPage',
    allowAds: true,
  },
  {
    slug: 'guides',
    path: '/guides',
    category: 'developers',
    template: 'blog',
    title: L('Engineering Guides – Stratum Cloud', 'الأدلة الهندسية – ستراتوم كلاود'),
    description: L('Best practices for zero-downtime rollbacks, circuit breakers, and GDPR-ready analytics.', 'أفضل الممارسات للتراجع الآمن وقواطع الدائرة والتحليلات المتوافقة مع الخصوصية.'),
    keyword: 'engineering guides',
    schemaType: 'WebPage',
    allowAds: true,
  },
  {
    slug: 'blog',
    path: '/blog',
    category: 'content',
    template: 'blog',
    title: L('Blog – Stratum Cloud', 'المدونة – ستراتوم كلاود'),
    description: L('Engineering essays, platform releases, security advisories, and multilingual design notes.', 'مقالات هندسية وتحديثات المنصة وإرشادات الأمان وتصميم الواجهات متعددة اللغات.'),
    keyword: 'cloud engineering blog',
    schemaType: 'BlogPosting',
    allowAds: true,
  },
  {
    slug: 'blog-categories',
    path: '/blog/categories',
    category: 'content',
    template: 'blog',
    title: L('Blog Categories – Stratum Cloud', 'تصنيفات المدونة – ستراتوم كلاود'),
    description: L('Browse engineering articles organized by architecture, security, SEO, and reliability.', 'تصفح المقالات حسب المعمارية والأمان وتحسين محركات البحث والاعتمادية.'),
    keyword: 'blog categories',
    schemaType: 'WebPage',
    allowAds: true,
  },
  {
    slug: 'blog-tags',
    path: '/blog/tags',
    category: 'content',
    template: 'blog',
    title: L('Blog Tags – Stratum Cloud', 'وسوم المدونة – ستراتوم كلاود'),
    description: L('Discover articles by technical topic including OpenAPI, RTL, privacy, and resilience.', 'اكتشف المقالات حسب الموضوعات التقنية مثل OpenAPI وRTL والخصوصية.'),
    keyword: 'blog tags',
    schemaType: 'WebPage',
    allowAds: true,
  },
  {
    slug: 'news',
    path: '/news',
    category: 'content',
    template: 'blog',
    title: L('News & Releases – Stratum Cloud', 'الأخبار والإصدارات – ستراتوم كلاود'),
    description: L('Official product announcements, platform milestones, and release notes.', 'الإعلانات الرسمية وإنجازات المنصة وملاحظات الإصدارات.'),
    keyword: 'cloud news',
    schemaType: 'Article',
    allowAds: true,
  },
  {
    slug: 'press',
    path: '/press',
    category: 'company',
    template: 'blog',
    title: L('Press & Media – Stratum Cloud', 'الصحافة والإعلام – ستراتوم كلاود'),
    description: L('Media kit, official statements, and press contact details for journalists.', 'الملف الإعلامي والبيانات الرسمية وبيانات التواصل للصحافة.'),
    keyword: 'press media',
    schemaType: 'WebPage',
    allowAds: false,
  },
  {
    slug: 'careers',
    path: '/careers',
    category: 'company',
    template: 'careers',
    title: L('Careers – Stratum Cloud', 'الوظائف – ستراتوم كلاود'),
    description: L('Join distributed engineering, security, product, and developer advocacy teams.', 'انضم إلى فرق الهندسة والأمان والمنتج ودعم المطورين.'),
    keyword: 'cloud careers',
    schemaType: 'JobPosting',
    allowAds: false,
  },
  {
    slug: 'contact',
    path: '/contact',
    category: 'support',
    template: 'contact',
    title: L('Contact Us – Stratum Cloud', 'تواصل معنا – ستراتوم كلاود'),
    description: L('Reach sales, solutions engineering, security, or support teams.', 'تواصل مع فرق المبيعات والهندسة والأمان أو الدعم الفني.'),
    keyword: 'contact stratum cloud',
    schemaType: 'ContactPage',
    allowAds: false,
  },
  {
    slug: 'support',
    path: '/support',
    category: 'support',
    template: 'contact',
    title: L('Support Center – Stratum Cloud', 'مركز الدعم – ستراتوم كلاود'),
    description: L('Operational support channels, incident escalation procedures, and SLA guides.', 'قنوات الدعم التشغيلي وإجراءات تصعيد الحوادث وأدلة اتفاقيات الخدمة.'),
    keyword: 'support center',
    schemaType: 'WebPage',
    allowAds: false,
  },
  {
    slug: 'help',
    path: '/help',
    category: 'support',
    template: 'faq',
    title: L('Help Center – Stratum Cloud', 'مركز المساعدة – ستراتوم كلاود'),
    description: L('Self-service answers for setup, authentication, billing, SEO, and maintenance.', 'إجابات سريعة للإعداد والمصادقة والفوترة وSEO والصيانة.'),
    keyword: 'help center',
    schemaType: 'FAQPage',
    allowAds: true,
  },
  {
    slug: 'faq',
    path: '/faq',
    category: 'support',
    template: 'faq',
    title: L('Frequently Asked Questions – Stratum Cloud', 'الأسئلة الشائعة – ستراتوم كلاود'),
    description: L('Clear answers covering architecture, security, multilingual content, and integrations.', 'إجابات واضحة حول المعمارية والأمان والمحتوى متعدد اللغات والتكاملات.'),
    keyword: 'cloud faq',
    schemaType: 'FAQPage',
    allowAds: true,
  },
  {
    slug: 'community',
    path: '/community',
    category: 'support',
    template: 'marketing',
    title: L('Community – Stratum Cloud', 'المجتمع – ستراتوم كلاود'),
    description: L('Collaborate with cloud architects, share modules, and track open RFC discussions.', 'تعاون مع معماريي السحابة وشارك الوحدات وتابع النقاشات التقنية.'),
    keyword: 'developer community',
    schemaType: 'WebPage',
    allowAds: false,
  },
  {
    slug: 'status',
    path: '/status',
    category: 'support',
    template: 'status',
    title: L('System Status – Stratum Cloud', 'حالة النظام – ستراتوم كلاود'),
    description: L('Live availability, maintenance windows, and honest health checks sourced from the Service Manager.', 'التوافر المباشر ونوافذ الصيانة وفحوصات الجاهزية الفعلية من مدير الخدمات.'),
    keyword: 'system status',
    schemaType: 'WebPage',
    allowAds: false,
  },
  {
    slug: 'security',
    path: '/security',
    category: 'company',
    template: 'marketing',
    title: L('Security Center – Stratum Cloud', 'مركز الأمان – ستراتوم كلاود'),
    description: L('Encryption standards (AES-256-GCM, scrypt), RBAC isolation, secret masking, and responsible disclosure.', 'معايير التشفير وعزل الصلاحيات وحجب الأسرار والإفصاح المسؤول.'),
    keyword: 'cloud security center',
    schemaType: 'WebPage',
    allowAds: false,
  },
  {
    slug: 'privacy',
    path: '/privacy',
    category: 'legal',
    template: 'legal',
    title: L('Privacy Policy – Stratum Cloud', 'سياسة الخصوصية – ستراتوم كلاود'),
    description: L('How we minimize data collection, anonymize analytics, honor DNT, and protect user rights.', 'كيف نقلص جمع البيانات ونحجب الهوية في التحليلات ونحترم حقوق المستخدمين.'),
    keyword: 'privacy policy',
    schemaType: 'WebPage',
    allowAds: false,
  },
  {
    slug: 'terms',
    path: '/terms',
    category: 'legal',
    template: 'legal',
    title: L('Terms of Service – Stratum Cloud', 'شروط الخدمة – ستراتوم كلاود'),
    description: L('Terms governing access to Stratum Cloud platform services, APIs, and accounts.', 'الشروط المنظمة لاستخدام خدمات ستراتوم كلاود وواجهاتها وحساباتها.'),
    keyword: 'terms of service',
    schemaType: 'WebPage',
    allowAds: false,
  },
  {
    slug: 'cookies',
    path: '/cookies',
    category: 'legal',
    template: 'legal',
    title: L('Cookie Policy – Stratum Cloud', 'سياسة ملفات الارتباط – ستراتوم كلاود'),
    description: L('Details on essential, analytics, and advertising cookies with consent management controls.', 'تفاصيل ملفات الارتباط الأساسية والتحليلية والإعلانية مع أدوات التحكم بالموافقة.'),
    keyword: 'cookie policy',
    schemaType: 'WebPage',
    allowAds: false,
  },
  {
    slug: 'acceptable-use',
    path: '/acceptable-use',
    category: 'legal',
    template: 'legal',
    title: L('Acceptable Use Policy – Stratum Cloud', 'سياسة الاستخدام المقبول – ستراتوم كلاود'),
    description: L('Standards prohibiting abuse, invalid traffic, unauthorized scanning, and harmful payloads.', 'المعايير التي تمنع إساءة الاستخدام أو الزيارات الوهمية أو الفحص غير المصرح به.'),
    keyword: 'acceptable use policy',
    schemaType: 'WebPage',
    allowAds: false,
  },
  {
    slug: 'dpa',
    path: '/dpa',
    category: 'legal',
    template: 'legal',
    title: L('Data Processing Agreement – Stratum Cloud', 'اتفاقية معالجة البيانات – ستراتوم كلاود'),
    description: L('Data processing commitments, retention controls, security safeguards, and subprocessor transparency.', 'التزامات معالجة البيانات وضوابط الاحتفاظ والضمانات الأمنية.'),
    keyword: 'data processing agreement',
    schemaType: 'WebPage',
    allowAds: false,
  },
  {
    slug: 'accessibility',
    path: '/accessibility',
    category: 'legal',
    template: 'legal',
    title: L('Accessibility Statement – Stratum Cloud', 'بيان إمكانية الوصول – ستراتوم كلاود'),
    description: L('Our commitment to keyboard navigation, screen reader semantics, contrast, and reduced motion.', 'التزامنا بالتصفح بلوحة المفاتيح ودعم قارئات الشاشة والتباين وتقليل الحركة.'),
    keyword: 'accessibility statement',
    schemaType: 'WebPage',
    allowAds: false,
  },
  {
    slug: 'sitemap',
    path: '/sitemap',
    category: 'core',
    template: 'sitemap',
    title: L('HTML Sitemap – Stratum Cloud', 'خريطة الموقع – ستراتوم كلاود'),
    description: L('Complete index of all published public website pages, resources, and legal documentation.', 'فهرس شامل لجميع صفحات الموقع العام المنشورة والموارد والوثائق القانونية.'),
    keyword: 'html sitemap',
    schemaType: 'WebPage',
    allowAds: false,
  },
];

function buildDefaultBlocks(seed: CorePageSeed): PageRecord['blocks'] {
  if (seed.sections && seed.sections.length > 0) return seed.sections;
  if (seed.template === 'pricing') {
    return [
      {
        id: `${seed.slug}-tiers`,
        type: 'pricing_tiers',
        heading: L('Clear, Predictable Plans', 'باقات واضحة وقابلة للتوقع'),
        items: [
          {
            title: L('Starter', 'البداية'),
            description: L('For individual builders validating modular APIs.', 'للمطورين الأفراد لاختبار الواجهات المعيارية.'),
            price: '$0 / mo',
            features: [
              L('Full Environment Engine & Validation', 'محرك بيئة كامل والتحقق من الإعدادات'),
              L('15 Integrated Service APIs', '15 واجهة خدمة متكاملة'),
              L('Arabic RTL & English LTR UI', 'واجهة عربية RTL وإنجليزية LTR'),
            ],
            href: '/auth/register',
          },
          {
            title: L('Growth', 'النمو'),
            description: L('For product teams managing multi-environment platforms.', 'لفرق المنتجات التي تدير بيئات متعددة.'),
            price: '$149 / mo',
            features: [
              L('All 75 Service Registry Blueprints', 'جميع مخططات الخدمات الـ 75'),
              L('Dynamic CMS, SEO & Privacy Analytics', 'نظام محتوى ديناميكي وSEO وتحليلات'),
              L('Encrypted Backups & Audit History', 'نسخ احتياطي مشفر وسجل تدقيق'),
            ],
            href: '/trial',
          },
          {
            title: L('Enterprise', 'المؤسسات'),
            description: L('Dedicated isolation, RBAC governance, and SLA support.', 'عزل مخصص وحوكمة صلاحيات ودعم SLA.'),
            price: 'Custom',
            features: [
              L('Custom SSO / SAML / OAuth Policies', 'سياسات SSO وOAuth مخصصة'),
              L('Maintenance Windows & Admin Bypass', 'نوافذ صيانة مع تجاوز للمسؤولين'),
              L('Dedicated Solutions Engineering', 'مهندسو حلول مخصصون'),
            ],
            href: '/contact',
          },
        ],
      },
    ];
  }
  if (seed.template === 'faq') {
    return [{ id: `${seed.slug}-faq`, type: 'faq_list', heading: seed.title }];
  }
  if (seed.template === 'status') {
    return [{ id: `${seed.slug}-status`, type: 'status_board', heading: seed.title }];
  }
  if (seed.template === 'contact') {
    return [{ id: `${seed.slug}-contact`, type: 'contact_form', heading: seed.title }];
  }
  if (seed.template === 'blog') {
    return [{ id: `${seed.slug}-articles`, type: 'article_list', heading: seed.title }];
  }
  if (seed.template === 'careers') {
    return [{ id: `${seed.slug}-jobs`, type: 'jobs_list', heading: seed.title }];
  }
  if (seed.template === 'sitemap') {
    return [{ id: `${seed.slug}-sitemap`, type: 'sitemap_tree', heading: seed.title }];
  }
  return [
    {
      id: `${seed.slug}-rich`,
      type: 'rich_text',
      heading: seed.title,
      body: seed.description,
      items: [
        {
          title: L('Architecture & Governance', 'المعمارية والحوكمة'),
          description: L(
            'Delivered dynamically through the Website Content Engine with database priority, settings inheritance, and structured Arabic/English translation fallbacks.',
            'يُقدَّم هذا المحتوى ديناميكياً عبر محرك محتوى الموقع بأولوية قاعدة البيانات ثم الإعدادات العامة ثم ملفات الترجمة العربية والإنجليزية.'
          ),
        },
        {
          title: L('Security & Transparency', 'الأمان والشفافية'),
          description: L(
            'All operational metrics and integration states reflect real platform checks. External providers remain clearly marked until valid credentials are supplied.',
            'تعكس جميع المؤشرات وحالات التكامل فحوصات المنصة الفعلية دون أي ادعاء بتفعيل خدمات خارجية غير مهيأة.'
          ),
        },
      ],
    },
  ];
}

export function createSeedPages(): PageRecord[] {
  const now = new Date().toISOString();
  return CORE_PAGE_SEEDS.map((seed) => {
    const blocks = buildDefaultBlocks(seed);
    return {
      id: `page_${seed.slug}`,
      slug: seed.slug,
      path: seed.path,
      category: seed.category,
      template: seed.template,
      status: 'published',
      title: seed.title,
      description: seed.description,
      blocks,
      seo: {
        title: seed.title,
        description: seed.description,
        focusKeyword: seed.keyword,
        canonicalPath: seed.path,
        robots: 'index, follow',
        schemaType: seed.schemaType,
        indexable: true,
      },
      version: 1,
      versions: [
        {
          version: 1,
          savedAt: now,
          savedBy: 'system',
          status: 'published',
          title: seed.title,
          description: seed.description,
          blocks,
        },
      ],
      allowAds: Boolean(seed.allowAds),
      updatedAt: now,
      updatedBy: 'system',
    };
  });
}

export const SEED_ARTICLES: BlogArticleRecord[] = [
  {
    id: 'art_1',
    slug: 'immutable-env-snapshots-explained',
    kind: 'blog',
    category: 'architecture',
    tags: ['configuration', 'security', 'typescript'],
    title: L(
      'Why Immutable Configuration Snapshots Prevent Production Drift',
      'لماذا تمنع لقطات الإعدادات غير القابلة للتعديل انحراف بيئة الإنتاج'
    ),
    excerpt: L(
      'Replacing runtime process.env mutation with deeply frozen snapshots, schema validation, and AES-256-GCM encrypted rollback history.',
      'استبدال تعديل process.env المباشر بلقطات مجمدة مع تحقق صارم وسجل تراجع مشفر.'
    ),
    body: L(
      'Mutating environment variables directly at runtime makes incidents difficult to diagnose and impossible to replay. Stratum Cloud parses .env files while preserving comments and sections, validates every change against typed rules, writes atomically to disk, and publishes a new frozen snapshot version so every service sees a consistent state.',
      'يؤدي تعديل متغيرات البيئة مباشرة أثناء التشغيل إلى صعوبة تتبع الحوادث. تقوم ستراتوم كلاود بتحليل ملفات .env مع الحفاظ على التعليقات والأقسام والتحقق من كل تغيير والكتابة الذرية على القرص وإصدار لقطة مجمدة جديدة.'
    ),
    author: 'Platform Architecture Team',
    publishedAt: '2026-12-18T10:00:00.000Z',
    readTimeMinutes: 6,
    status: 'published',
  },
  {
    id: 'art_2',
    slug: 'bilingual-rtl-ltr-enterprise-ux',
    kind: 'guide',
    category: 'localization',
    tags: ['rtl', 'arabic', 'accessibility'],
    title: L(
      'Designing Seamless Arabic (RTL) and English (LTR) Enterprise Consoles',
      'تصميم لوحات إدارة مؤسسية متكاملة بالعربية (RTL) والإنجليزية (LTR)'
    ),
    excerpt: L(
      'Logical CSS properties, dynamic content resolution priority, and bidirectional code formatting for global cloud teams.',
      'الخصائص المنطقية في CSS وأولوية حل المحتوى الديناميكي وتنسيق الأكواد ثنائي الاتجاه.'
    ),
    body: L(
      'True bilingual software goes beyond translating strings. Using CSS logical properties (ms-*, me-*, ps-*, pe-*, text-start, border-e), explicit dir="ltr" isolation for API paths and environment keys, and paired IBM Plex Sans Arabic + Plus Jakarta Sans typography guarantees balanced legibility across both directions.',
      'تتجاوز البرمجيات ثنائية اللغة مجرد ترجمة النصوص لتشمل خصائص CSS المنطقية وعزل مسارات API والمفاتيح التقنية باتجاه LTR واستخدام خطوط متناسقة لكل من العربية والإنجليزية.'
    ),
    author: 'Design Systems Team',
    publishedAt: '2026-12-12T09:00:00.000Z',
    readTimeMinutes: 5,
    status: 'published',
  },
  {
    id: 'art_3',
    slug: 'api-gateway-circuit-breakers',
    kind: 'tutorial',
    category: 'reliability',
    tags: ['openapi', 'resilience', 'gateway'],
    title: L(
      'Protecting 75 Independent Service APIs with Circuit Breakers and Idempotency',
      'حماية 75 واجهة خدمة مستقلة عبر قواطع الدائرة ومنع تكرار العمليات'
    ),
    excerpt: L(
      'How the Stratum API Gateway isolates upstream failures, enforces correlation IDs, and replays idempotent mutations safely.',
      'كيف تعزل بوابة Stratum API أعطال الخدمات وتمرر معرفات التتبع وتمنع تكرار الطلبات.'
    ),
    body: L(
      'Each service application exposes versioned endpoints under /api/v1/<slug> with its own OpenAPI 3.1 document, health probe, and circuit breaker state machine (CLOSED, OPEN, HALF_OPEN). Mutating requests carrying an Idempotency-Key header are safely deduplicated within a configurable TTL window.',
      'توفر كل خدمة نقاط نهاية مصدارة تحت /api/v1/<slug> مع وثيقة OpenAPI 3.1 وفحص جاهزية وقاطع دائرة مستقل. كما تتم معالجة الطلبات الحاملة لرأس Idempotency-Key دون تكرار.'
    ),
    author: 'SRE Team',
    publishedAt: '2026-12-08T12:00:00.000Z',
    readTimeMinutes: 7,
    status: 'published',
  },
  {
    id: 'art_4',
    slug: 'stratum-public-web-release',
    kind: 'news',
    category: 'releases',
    tags: ['release', 'seo', 'privacy'],
    title: L(
      'Stratum Cloud Introduces Unified Public Web CMS, SEO Engine & Privacy Analytics',
      'ستراتوم كلاود تطلق نظام الموقع العام ومحرك SEO والتحليلات الصديقة للخصوصية'
    ),
    excerpt: L(
      'Manage 46+ core pages, 19 authentication workflows, 23 safe error templates, maintenance windows, and compliant AdSense rules from one console.',
      'أدر أكثر من 46 صفحة عامة و19 تدفق مصادقة و23 قالب خطأ آمن ونوافذ الصيانة وضوابط AdSense.'
    ),
    body: L(
      'Organizations can now publish dynamic bilingual pages without code deployments, inspect honest SEO audit reports, enforce consent-gated first-party analytics, and manage global or service-specific maintenance windows with administrator bypass.',
      'يمكن للمؤسسات الآن نشر صفحات ديناميكية ثنائية اللغة دون تعديل الكود، ومراجعة تقارير SEO، وتفعيل تحليلات الطرف الأول المرتبطة بالموافقة، وإدارة نوافذ الصيانة.'
    ),
    author: 'Product Communications',
    publishedAt: '2026-12-25T08:00:00.000Z',
    readTimeMinutes: 4,
    status: 'published',
  },
  {
    id: 'art_5',
    slug: 'fintech-config-governance-case-study',
    kind: 'case_study',
    category: 'customers',
    tags: ['fintech', 'security', 'compliance'],
    title: L(
      'How a Regional Payments Team Eliminated Secret Exposure Incidents',
      'كيف قضى فريق مدفوعات إقليمي على حوادث تسرب الأسرار'
    ),
    excerpt: L(
      'Consolidating 600+ environment keys behind masked UI views, encrypted backups, and strict RBAC roles.',
      'توحيد أكثر من 600 متغير بيئي خلف واجهات محجوبة ونسخ احتياطي مشفر وصلاحيات صارمة.'
    ),
    body: L(
      'By adopting Stratum Cloud secret classification and automatic redaction on logs, event buses, and queue payloads, audit teams gained full change visibility while zero plaintext secrets reached client bundles or log archives.',
      'من خلال تصنيف الأسرار والحجب التلقائي في السجلات والأحداث والطوابير، حصلت فرق التدقيق على رؤية كاملة للتغييرات دون وصول أي أسرار نصية إلى الواجهات أو الأرشيف.'
    ),
    author: 'Customer Engineering',
    publishedAt: '2026-12-01T14:00:00.000Z',
    readTimeMinutes: 5,
    status: 'published',
  },
];

export const SEED_JOBS: CareerJobRecord[] = [
  {
    id: 'job_1',
    slug: 'staff-platform-engineer',
    department: L('Platform Engineering', 'هندسة المنصة'),
    location: L('Remote (EMEA / Global)', 'عن بُعد (عالمي)'),
    employmentType: 'Full-time',
    title: L('Staff TypeScript Platform Engineer', 'مهندس منصة TypeScript رئيسي'),
    summary: L(
      'Architect resilient service gateways, immutable config pipelines, and distributed runtime adapters.',
      'تصميم بوابات خدمات عالية الاعتمادية وخطوط إعدادات غير قابلة للتعديل.'
    ),
    requirements: [
      L('Deep expertise in TypeScript, Node.js, and Express API design', 'خبرة عميقة في TypeScript وNode.js وتصميم واجهات Express'),
      L('Experience with RBAC, cryptography, and observability', 'خبرة في أنظمة الصلاحيات والتشفير والمراقبة'),
    ],
    status: 'published',
    postedAt: '2026-12-15',
  },
  {
    id: 'job_2',
    slug: 'senior-frontend-localization-engineer',
    department: L('Web Experience', 'تجربة الويب'),
    location: L('Dubai / Remote', 'دبي / عن بُعد'),
    employmentType: 'Full-time',
    title: L('Senior React & RTL Localization Engineer', 'مهندس واجهات React وتوطين RTL أول'),
    summary: L(
      'Lead our bilingual design system, Core Web Vitals optimization, and accessible public web architecture.',
      'قيادة نظام التصميم ثنائي اللغة وتحسين أداء الويب وإمكانية الوصول.'
    ),
    requirements: [
      L('Strong mastery of React 19, Tailwind CSS, and WCAG accessibility', 'إتقان React 19 وTailwind CSS ومعايير الوصول WCAG'),
      L('Proven track record building Arabic RTL & English LTR applications', 'سجل مثبت في بناء تطبيقات عربية RTL وإنجليزية LTR'),
    ],
    status: 'published',
    postedAt: '2026-12-20',
  },
];

export const SEED_FAQS: FaqItemRecord[] = [
  {
    id: 'faq_1',
    category: 'architecture',
    question: L(
      'Does the public website hardcode text or load it dynamically?',
      'هل يعتمد الموقع العام على نصوص ثابتة أم على تسليم محتوى ديناميكي؟'
    ),
    answer: L(
      'Every page resolves content through a four-tier priority chain: published database records first, global application settings second, structured ar/en translation files third, and safe defaults last. Empty database fields never overwrite valid translations.',
      'تُحل كل صفحة وفق أربع أولويات: محتوى قاعدة البيانات المنشور أولاً، ثم الإعدادات العامة، ثم ملفات الترجمة العربية/الإنجليزية، ثم القيم الافتراضية دون استبدال أي نص صالح بحقل فارغ.'
    ),
    order: 1,
    published: true,
  },
  {
    id: 'faq_2',
    category: 'security',
    question: L(
      'Where are Google AdSense ads strictly prohibited?',
      'أين يُمنع عرض إعلانات Google AdSense بشكل صارم؟'
    ),
    answer: L(
      'The server-side Ad Placement Engine strictly blocks ads on login, registration, password reset, payment, private dashboard, admin, error, maintenance, and restricted pages. Ads also require explicit user consent and remain disabled until publisher verification.',
      'يمنع محرك المواضع الإعلانية عرض الإعلانات على صفحات تسجيل الدخول والتسجيل واستعادة كلمة المرور والدفع ولوحات التحكم والإدارة والأخطاء والصيانة، كما يشترط موافقة المستخدم والتحقق من حساب الناشر.'
    ),
    order: 2,
    published: true,
  },
  {
    id: 'faq_3',
    category: 'integrations',
    question: L(
      'Are Google Analytics, Search Console, or external OAuth connected by default?',
      'هل Google Analytics أو Search Console أو OAuth متصلة افتراضياً؟'
    ),
    answer: L(
      'No. First-party privacy-aware analytics work out of the box, while external services (GA4, GTM, Search Console, SMTP, SMS, Stripe, OAuth, AdSense verification) are honestly marked as pending configuration until valid credentials are supplied.',
      'لا. تعمل تحليلات الطرف الأول الصديقة للخصوصية مباشرة، بينما تُعرض الخدمات الخارجية بصدق كغير مهيأة إلى أن يتم تزويدها ببيانات اعتماد صالحة.'
    ),
    order: 3,
    published: true,
  },
];

export const SEED_TESTIMONIALS: TestimonialRecord[] = [
  {
    id: 'test_1',
    author: 'Tariq Al-Mansoor',
    role: L('VP of Platform Engineering', 'نائب رئيس هندسة المنصة'),
    company: 'GulfPay Systems',
    rating: 5,
    quote: L(
      'Honest health checks and masked secret diffs immediately cut our incident triage time in half.',
      'ساعدتنا فحوصات الجاهزية الصادقة وحجب الأسرار في تقليص زمن معالجة الحوادث إلى النصف.'
    ),
    featured: true,
  },
  {
    id: 'test_2',
    author: 'Elena Novak',
    role: L('Head of Security Architecture', 'رئيسة معمارية الأمان'),
    company: 'NordicCloud AG',
    rating: 5,
    quote: L(
      'Finally a bilingual admin console and public portal that enforces RBAC and zero-ad boundaries at the API layer.',
      'أخيراً منصة ثنائية اللغة تفرض الصلاحيات وحجب الإعلانات الحساسة على مستوى الـ API.'
    ),
    featured: true,
  },
];

export const SEED_ERROR_TEMPLATES: ErrorTemplateRecord[] = [
  { code: '400', httpStatus: 400, category: 'client', title: L('Bad Request', 'طلب غير صالح'), description: L('The server could not understand your request due to invalid syntax or parameters.', 'تعذر على الخادم فهم الطلب بسبب صيغة أو معاملات غير صالحة.'), recovery: L('Review your input and try again.', 'تحقق من البيانات المدخلة وحاول مرة أخرى.'), primaryAction: 'retry' },
  { code: '401', httpStatus: 401, category: 'client', title: L('Unauthorized', 'غير مصرح'), description: L('Authentication is required to access this resource.', 'يلزم تسجيل الدخول للوصول إلى هذا المورد.'), recovery: L('Sign in with valid credentials to continue.', 'سجّل الدخول ببيانات صالحة للمتابعة.'), primaryAction: 'sign_in' },
  { code: '403', httpStatus: 403, category: 'client', title: L('Forbidden', 'الوصول مرفوض'), description: L('You do not have permission to view or modify this resource.', 'ليست لديك الصلاحية لعرض أو تعديل هذا المورد.'), recovery: L('Contact an administrator if you require elevated access.', 'تواصل مع المسؤول إذا كنت بحاجة لصلاحيات إضافية.'), primaryAction: 'home' },
  { code: '404', httpStatus: 404, category: 'client', title: L('Page Not Found', 'الصفحة غير موجودة'), description: L('The requested page may have moved, been archived, or never existed.', 'ربما تم نقل الصفحة المطلوبة أو أرشفتها أو أنها غير موجودة.'), recovery: L('Navigate back home or browse the sitemap.', 'ارجع إلى الرئيسية أو تصفح خريطة الموقع.'), primaryAction: 'home' },
  { code: '405', httpStatus: 405, category: 'client', title: L('Method Not Allowed', 'الطريقة غير مسموحة'), description: L('This HTTP method is not supported on the target endpoint.', 'طريقة HTTP المستخدمة غير مدعومة لهذا المسار.'), recovery: L('Return home or review the API documentation.', 'عد للرئيسية أو راجع توثيق API.'), primaryAction: 'home' },
  { code: '408', httpStatus: 408, category: 'client', title: L('Request Timeout', 'انتهت مهلة الطلب'), description: L('The server timed out waiting for the request to complete.', 'انتهت مهلة انتظار الخادم لإتمام الطلب.'), recovery: L('Check your connection and retry the action.', 'تحقق من اتصالك وأعد المحاولة.'), primaryAction: 'retry' },
  { code: '409', httpStatus: 409, category: 'client', title: L('Conflict', 'تعارض في الطلب'), description: L('The request conflicts with the current state of the resource.', 'يتعارض الطلب مع الحالة الحالية للمورد.'), recovery: L('Refresh the latest data and try again.', 'حدّث البيانات وحاول مرة أخرى.'), primaryAction: 'retry' },
  { code: '410', httpStatus: 410, category: 'client', title: L('Content Gone', 'المحتوى محذوف نهائياً'), description: L('This resource has been permanently removed and is no longer available.', 'تمت إزالة هذا المورد نهائياً ولم يعد متاحاً.'), recovery: L('Return to the homepage or search published content.', 'عد إلى الرئيسية أو ابحث في المحتوى المنشور.'), primaryAction: 'home' },
  { code: '413', httpStatus: 413, category: 'client', title: L('Payload Too Large', 'حجم البيانات كبير جداً'), description: L('The submitted payload exceeds the allowed size limit.', 'يتجاوز حجم البيانات المرسلة الحد الأقصى المسموح به.'), recovery: L('Reduce the file or request size and resubmit.', 'قلّل حجم الملف أو الطلب وأعد الإرسال.'), primaryAction: 'retry' },
  { code: '414', httpStatus: 414, category: 'client', title: L('URI Too Long', 'الرابط طويل جداً'), description: L('The requested URL exceeds maximum supported length.', 'يتجاوز طول الرابط الحد الأقصى المدعوم.'), recovery: L('Shorten query parameters and navigate again.', 'اختصر معاملات الرابط وأعد المحاولة.'), primaryAction: 'home' },
  { code: '415', httpStatus: 415, category: 'client', title: L('Unsupported Media Type', 'نوع محتوى غير مدعوم'), description: L('The server does not accept the provided content format.', 'لا يقبل الخادم تنسيق المحتوى المرسل.'), recovery: L('Use JSON or a supported upload format.', 'استخدم صيغة JSON أو تنسيقاً مدعوماً.'), primaryAction: 'retry' },
  { code: '422', httpStatus: 422, category: 'client', title: L('Unprocessable Entity', 'بيانات غير قابلة للمعالجة'), description: L('The request was well-formed but failed validation rules.', 'الطلب صحيح الصيغة لكنه لم يجتز قواعد التحقق.'), recovery: L('Correct the highlighted validation errors and resubmit.', 'صحّح أخطاء التحقق وأعد المحاولة.'), primaryAction: 'retry' },
  { code: '429', httpStatus: 429, category: 'client', title: L('Too Many Requests', 'طلبات كثيرة جداً'), description: L('Rate limit exceeded. Please slow down before trying again.', 'تم تجاوز حد الطلبات المسموح به. يرجى الانتظار قليلاً.'), recovery: L('Wait a moment and retry your request.', 'انتظر لحظات ثم أعد المحاولة.'), primaryAction: 'retry' },
  { code: '500', httpStatus: 500, category: 'server', title: L('Internal Server Error', 'خطأ داخلي في الخادم'), description: L('An unexpected error occurred while processing your request.', 'حدث خطأ غير متوقع أثناء معالجة الطلب.'), recovery: L('Try again or share your reference ID with support.', 'أعد المحاولة أو زوّد فريق الدعم بمعرّف الطلب.'), primaryAction: 'support' },
  { code: '501', httpStatus: 501, category: 'server', title: L('Not Implemented', 'غير منفّذ'), description: L('This capability is not yet implemented on this server.', 'هذه الميزة غير منفذة بعد على هذا الخادم.'), recovery: L('Check our platform roadmap or return home.', 'تصفح حالة النظام أو عد للرئيسية.'), primaryAction: 'status' },
  { code: '502', httpStatus: 502, category: 'server', title: L('Bad Gateway', 'بوابة غير صالحة'), description: L('An upstream service returned an invalid response.', 'أعادت خدمة داخلية استجابة غير صالحة.'), recovery: L('Check system status and try again shortly.', 'تحقق من حالة النظام وأعد المحاولة قريباً.'), primaryAction: 'status' },
  { code: '503', httpStatus: 503, category: 'server', title: L('Service Unavailable', 'الخدمة غير متاحة مؤقتاً'), description: L('The service is temporarily unavailable due to maintenance or load.', 'الخدمة غير متاحة مؤقتاً بسبب الصيانة أو الضغط.'), recovery: L('Visit the status page for live updates.', 'راجع صفحة حالة النظام للتحديثات المباشرة.'), primaryAction: 'status' },
  { code: '504', httpStatus: 504, category: 'server', title: L('Gateway Timeout', 'انتهت مهلة البوابة'), description: L('An upstream dependency did not respond in time.', 'لم تستجب إحدى الخدمات المرتبطة في الوقت المحدد.'), recovery: L('Retry shortly or inspect system status.', 'أعد المحاولة بعد قليل أو راجع حالة النظام.'), primaryAction: 'status' },
  { code: 'network-error', category: 'runtime', title: L('Network Error', 'خطأ في الشبكة'), description: L('Unable to reach the platform API from your browser.', 'تعذر الوصول إلى واجهة المنصة من متصفحك.'), recovery: L('Verify your internet connection and retry.', 'تحقق من اتصالك بالإنترنت وأعد المحاولة.'), primaryAction: 'retry' },
  { code: 'connection-lost', category: 'runtime', title: L('Connection Lost', 'انقطع الاتصال'), description: L('Your live connection to the platform was interrupted.', 'انقطع اتصالك المباشر بالمنصة.'), recovery: L('Reconnect automatically once network returns.', 'أعد الاتصال فور عودة الشبكة.'), primaryAction: 'retry' },
  { code: 'browser-not-supported', category: 'runtime', title: L('Browser Not Supported', 'المتصفح غير مدعوم'), description: L('Your current browser lacks required modern security features.', 'متصفحك الحالي يفتقر لمزايا الأمان الحديثة المطلوبة.'), recovery: L('Upgrade to a current version of Chrome, Safari, Edge, or Firefox.', 'حدّث متصفحك إلى إصدار حديث.'), primaryAction: 'home' },
  { code: 'javascript-disabled', category: 'runtime', title: L('JavaScript Disabled', 'تم تعطيل JavaScript'), description: L('Interactive dashboards and authentication forms require JavaScript.', 'تتطلب لوحات الإدارة ونماذج المصادقة تفعيل JavaScript.'), recovery: L('Enable JavaScript in your browser settings and reload.', 'فعّل JavaScript في إعدادات المتصفح وأعد التحميل.'), primaryAction: 'retry' },
  { code: 'init-failed', category: 'runtime', title: L('Application Initialization Failed', 'فشل تهيئة التطبيق'), description: L('The application could not load required startup metadata.', 'تعذر على التطبيق تحميل بيانات البدء المطلوبة.'), recovery: L('Refresh the page or contact support with the reference ID.', 'أعد تحميل الصفحة أو تواصل مع الدعم.'), primaryAction: 'support' },
];

export function createInitialWebsiteState(): WebsiteDataState {
  const now = new Date().toISOString();
  return {
    settings: {
      siteName: L('Stratum Cloud', 'ستراتوم كلاود'),
      tagline: L('Modular Enterprise Cloud Infrastructure', 'بنية سحابية مؤسسية معيارية'),
      logoText: 'Stratum Cloud',
      faviconUrl: '/favicon.ico',
      contactEmail: 'hello@stratum.cloud',
      supportEmail: 'support@stratum.cloud',
      salesEmail: 'sales@stratum.cloud',
      phone: '+1 (415) 555-0194',
      address: L('San Francisco, CA & Dubai Internet City', 'سان فرانسيسكو ومدينة دبي للإنترنت'),
      socialLinks: {
        github: 'https://github.com',
        linkedin: 'https://linkedin.com',
        x: 'https://x.com',
      },
      defaultLanguage: 'ar',
      supportedLanguages: ['ar', 'en'],
      siteBaseUrl: process.env.APP_URL || 'http://localhost:3000',
      themeDefault: 'light',
      headerShowStatus: true,
      headerShowAdminLink: true,
      footerLegalNote: L(
        '© 2026 Stratum Cloud. Built on modular open architecture.',
        '© 2026 ستراتوم كلاود. مبنية على معمارية معيارية مفتوحة.'
      ),
      authSettings: {
        registrationEnabled: true,
        requireEmailVerification: true,
        mfaRecommended: true,
        lockoutAttempts: 5,
        lockoutWindowMinutes: 15,
        oauthConfigured: false,
        captchaMode: 'risk_based',
      },
      errorSettings: {
        showCorrelationId: true,
        supportUrl: '/support',
        statusUrl: '/status',
      },
      performanceSettings: {
        publicCacheSeconds: 60,
        lazyImagesEnabled: true,
        compressionEnabled: true,
        prefetchEnabled: true,
      },
    },
    navigation: {
      header: [
        { id: 'nav_platform', label: L('Platform', 'المنصة'), href: '/platform', order: 1 },
        { id: 'nav_services', label: L('Services', 'الخدمات'), href: '/services', order: 2 },
        { id: 'nav_pricing', label: L('Pricing', 'الأسعار'), href: '/pricing', order: 3 },
        { id: 'nav_docs', label: L('Docs', 'التوثيق'), href: '/docs', order: 4 },
        { id: 'nav_blog', label: L('Blog', 'المدونة'), href: '/blog', order: 5 },
        { id: 'nav_status', label: L('Status', 'الحالة'), href: '/status', order: 6 },
      ],
      footer: [
        {
          id: 'foot_platform',
          heading: L('Platform', 'المنصة'),
          links: [
            { id: 'fp_1', label: L('Platform Overview', 'نظرة عامة'), href: '/platform', order: 1 },
            { id: 'fp_2', label: L('Features', 'المزايا'), href: '/features', order: 2 },
            { id: 'fp_3', label: L('Services', 'الخدمات'), href: '/services', order: 3 },
            { id: 'fp_4', label: L('Solutions', 'الحلول'), href: '/solutions', order: 4 },
            { id: 'fp_5', label: L('Pricing', 'الأسعار'), href: '/pricing', order: 5 },
            { id: 'fp_6', label: L('Enterprise', 'المؤسسات'), href: '/enterprise', order: 6 },
          ],
        },
        {
          id: 'foot_developers',
          heading: L('Developers', 'المطورون'),
          links: [
            { id: 'fd_1', label: L('Developer Portal', 'بوابة المطورين'), href: '/developers', order: 1 },
            { id: 'fd_2', label: L('API Overview', 'نظرة عامة API'), href: '/api-overview', order: 2 },
            { id: 'fd_3', label: L('API Documentation', 'توثيق API'), href: '/api-docs', order: 3 },
            { id: 'fd_4', label: L('Knowledge Base', 'قاعدة المعرفة'), href: '/knowledge-base', order: 4 },
            { id: 'fd_5', label: L('Tutorials', 'الدروس'), href: '/tutorials', order: 5 },
            { id: 'fd_6', label: L('Guides', 'الأدلة'), href: '/guides', order: 6 },
          ],
        },
        {
          id: 'foot_company',
          heading: L('Company', 'الشركة'),
          links: [
            { id: 'fc_1', label: L('About Us', 'من نحن'), href: '/about', order: 1 },
            { id: 'fc_2', label: L('Blog', 'المدونة'), href: '/blog', order: 2 },
            { id: 'fc_3', label: L('News', 'الأخبار'), href: '/news', order: 3 },
            { id: 'fc_4', label: L('Case Studies', 'دراسات الحالة'), href: '/case-studies', order: 4 },
            { id: 'fc_5', label: L('Careers', 'الوظائف'), href: '/careers', order: 5 },
            { id: 'fc_6', label: L('Contact Us', 'تواصل معنا'), href: '/contact', order: 6 },
          ],
        },
        {
          id: 'foot_legal',
          heading: L('Trust & Legal', 'الثقة والقانونية'),
          links: [
            { id: 'fl_1', label: L('Security Center', 'مركز الأمان'), href: '/security', order: 1 },
            { id: 'fl_2', label: L('Privacy Policy', 'الخصوصية'), href: '/privacy', order: 2 },
            { id: 'fl_3', label: L('Terms of Service', 'الشروط'), href: '/terms', order: 3 },
            { id: 'fl_4', label: L('Cookie Policy', 'ملفات الارتباط'), href: '/cookies', order: 4 },
            { id: 'fl_5', label: L('DPA', 'اتفاقية البيانات'), href: '/dpa', order: 5 },
            { id: 'fl_6', label: L('Sitemap', 'خريطة الموقع'), href: '/sitemap', order: 6 },
          ],
        },
      ],
    },
    pages: createSeedPages(),
    articles: SEED_ARTICLES,
    jobs: SEED_JOBS,
    faqs: SEED_FAQS,
    testimonials: SEED_TESTIMONIALS,
    media: [
      {
        id: 'med_hero',
        title: 'Cloud Architecture Hero',
        url: '/assets/images/cloud_architecture_hero_1798215830812.jpg',
        alt: L(
          'Abstract modular cloud infrastructure layers with hairline connections',
          'طبقات بنية سحابية معيارية مجردة بخطوط اتصال دقيقة'
        ),
        mimeType: 'image/jpeg',
        width: 1408,
        height: 768,
        uploadedAt: now,
      },
    ],
    seo: {
      defaultTitle: L(
        'Stratum Cloud – Enterprise Cloud Services & API Governance',
        'ستراتوم كلاود – منصة الخدمات السحابية المؤسسية وحوكمة الواجهات'
      ),
      defaultDescription: L(
        'Modular enterprise cloud platform uniting 75 independent service APIs, immutable environment governance, and bilingual RTL/LTR administration.',
        'منصة سحابية مؤسسية معيارية تجمع 75 خدمة مستقلة مع حوكمة بيئية غير قابلة للتعديل ولوحة إدارة ثنائية اللغة.'
      ),
      titleSuffix: ' | Stratum Cloud',
      robotsTxt: [
        'User-agent: *',
        'Allow: /',
        'Disallow: /admin',
        'Disallow: /auth/',
        'Disallow: /api/',
        'Disallow: /error/',
        'Disallow: /maintenance',
        '',
        'Sitemap: /sitemap.xml',
        '',
      ].join('\n'),
      defaultOgImage: '/assets/images/cloud_architecture_hero_1798215830812.jpg',
      twitterHandle: '@stratumcloud',
      googleSearchConsoleConnected: false,
      googleSearchConsoleProperty: '',
      enableHreflang: true,
      sitemapIncludeBlog: true,
      sitemapIncludeCareers: true,
    },
    redirects: [
      {
        id: 'red_1',
        fromPath: '/home',
        toPath: '/',
        statusCode: 301,
        enabled: true,
        hits: 0,
        createdAt: now,
      },
      {
        id: 'red_2',
        fromPath: '/documentation',
        toPath: '/docs',
        statusCode: 301,
        enabled: true,
        hits: 0,
        createdAt: now,
      },
      {
        id: 'red_3',
        fromPath: '/login',
        toPath: '/auth/login',
        statusCode: 302,
        enabled: true,
        hits: 0,
        createdAt: now,
      },
    ],
    analytics: {
      firstPartyEnabled: true,
      respectDoNotTrack: true,
      anonymizeIp: true,
      retentionDays: 90,
      ga4MeasurementId: '',
      gtmContainerId: '',
      ga4Connected: false,
      gtmConnected: false,
      searchConsoleConnected: false,
    },
    adsense: {
      enabled: false,
      autoAdsEnabled: false,
      publisherId: '',
      adClient: '',
      adsTxtContent: '# Configure your verified Google AdSense publisher ID before publishing ads.txt\n',
      accountApprovalStatus: 'not_configured',
      requireCmpConsent: true,
      units: [
        {
          id: 'unit_content_responsive',
          name: 'Content Responsive Banner',
          slotId: '',
          format: 'auto',
          responsive: true,
          enabled: false,
        },
        {
          id: 'unit_article_inline',
          name: 'Article In-Content Unit',
          slotId: '',
          format: 'in_article',
          responsive: true,
          enabled: false,
        },
      ],
      placements: [
        {
          id: 'home-content-bottom',
          pageType: 'home',
          position: 'content_bottom',
          adUnitId: 'unit_content_responsive',
          devices: ['desktop', 'tablet', 'mobile'],
          languages: ['ar', 'en'],
          enabled: false,
          requiresConsent: true,
          maxAdsPerPage: 1,
        },
        {
          id: 'blog-article-inline',
          pageType: 'blog',
          position: 'article_inline',
          adUnitId: 'unit_article_inline',
          devices: ['desktop', 'tablet', 'mobile'],
          languages: ['ar', 'en'],
          enabled: false,
          requiresConsent: true,
          maxAdsPerPage: 2,
        },
        {
          id: 'docs-content-bottom',
          pageType: 'documentation',
          position: 'content_bottom',
          adUnitId: 'unit_content_responsive',
          devices: ['desktop', 'tablet'],
          languages: ['ar', 'en'],
          enabled: false,
          requiresConsent: true,
          maxAdsPerPage: 1,
        },
      ],
      forbiddenPageTypes: [
        'login',
        'register',
        'password_reset',
        'auth',
        'payment',
        'checkout',
        'dashboard',
        'admin',
        'error',
        'maintenance',
        'restricted',
        'legal',
        'status',
      ],
    },
    maintenance: {
      globalActive: false,
      emergencyActive: false,
      variant: 'scheduled',
      title: L('Scheduled Platform Maintenance', 'صيانة مجدولة للمنصة'),
      message: L(
        'We are performing routine infrastructure upgrades. Administrator access remains available.',
        'نقوم حالياً بإجراء تحديثات مجدولة على البنية التحتية. يظل دخول المسؤولين متاحاً.'
      ),
      startAt: new Date(Date.now() + 7 * 86400_000).toISOString(),
      endAt: new Date(Date.now() + 7 * 86400_000 + 2 * 3600_000).toISOString(),
      estimatedCompletion: new Date(Date.now() + 7 * 86400_000 + 2 * 3600_000).toISOString(),
      progressPercent: 0,
      allowAdminBypass: true,
      affectedServiceIds: [],
      serviceMaintenance: {},
      updates: [
        {
          id: 'upd_init',
          timestamp: now,
          status: 'monitoring',
          message: L('All public systems are operating normally.', 'جميع الأنظمة العامة تعمل بشكل طبيعي.'),
        },
      ],
      history: [
        {
          id: 'mh_1',
          variant: 'system_upgrade',
          title: L('Gateway v1 Rollout', 'إطلاق بوابة الإصدار الأول'),
          startedAt: '2026-12-10T02:00:00.000Z',
          endedAt: '2026-12-10T02:28:00.000Z',
          summary: L('Zero-downtime rollout of 75 independent /api/v1 service routers.', 'إطلاق 75 واجهة خدمة مستقلة دون توقف.'),
        },
      ],
    },
    errorTemplates: SEED_ERROR_TEMPLATES,
    auditLog: [
      {
        id: 'aud_init',
        timestamp: now,
        actor: 'system',
        role: 'super_admin',
        area: 'pages',
        action: 'SEED_INITIALIZED',
        target: 'website_state',
        summary: 'Initialized 44+ core pages, 23 error templates, SEO, privacy analytics, AdSense rules, and maintenance manager.',
      },
    ],
    contactSubmissions: [],
  };
}
