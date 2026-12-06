import type { ComparisonCategory } from "./comparisonTaxonomy.js";

export type DirectoryGroup =
  | "places"
  | "software"
  | "ai_web"
  | "books_learning"
  | "hardware"
  | "work_finance";

export type DirectoryMatchup = {
  entityA: string;
  entityB: string;
  slug: string;
  query: string;
  angle: string;
};

export type DirectoryCategory = {
  slug: string;
  name: string;
  group: DirectoryGroup;
  taxonomyCategory: ComparisonCategory;
  headline: string;
  summary: string;
  criteriaFocus: string[];
  trustedSources: string[];
  faqs: Array<{ question: string; answer: string }>;
  matchups: DirectoryMatchup[];
};

const toSlugPart = (value: string) =>
  value
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/\+/g, "plus")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

export const buildMatchupSlug = (entityA: string, entityB: string): string =>
  `${toSlugPart(entityA)}-vs-${toSlugPart(entityB)}`;

const pair = (
  entityA: string,
  entityB: string,
  angle: string,
  querySuffix?: string,
): DirectoryMatchup => ({
  entityA,
  entityB,
  slug: buildMatchupSlug(entityA, entityB),
  query: querySuffix ? `${entityA} vs ${entityB} ${querySuffix}` : `${entityA} vs ${entityB}`,
  angle,
});

export const DIRECTORY_GROUPS: Array<{ id: DirectoryGroup; label: string }> = [
  { id: "places", label: "Cities, Countries & Places" },
  { id: "software", label: "Frameworks, Databases & Dev" },
  { id: "ai_web", label: "AI Models, Websites & SaaS" },
  { id: "books_learning", label: "Books, Courses & Universities" },
  { id: "hardware", label: "Phones, Laptops, TVs & Cars" },
  { id: "work_finance", label: "Protocols, Methods, Finance & Health" },
];

export const COMPARISON_DIRECTORY: readonly DirectoryCategory[] = [
  {
    slug: "cities",
    name: "Cities & Destinations",
    group: "places",
    taxonomyCategory: "place",
    headline: "City vs City Comparisons",
    summary:
      "Compare major cities side by side across cost of living, housing, safety, public transit, remote-work ecosystems, and local visa rules backed by official statistics.",
    criteriaFocus: ["Cost of Living", "Job & Ecosystem Fit", "Quality of Life", "Public Transit"],
    trustedSources: ["Municipal statistics", "Numbeo & OECD indices", "Official visa & residency portals"],
    faqs: [
      {
        question: "How does SideBy compare two cities fairly?",
        answer:
          "SideBy evaluates cost of living, housing indices, safety metrics, public transit access, climate, and visa or business setup constraints using cited public sources.",
      },
      {
        question: "Can I weight cities for remote work or relocating with family?",
        answer:
          "Yes. Add your relocation goal (such as 'for remote work' or 'for raising a family') and adjust dimension weights inside the Research Studio.",
      },
    ],
    matchups: [
      pair("Lisbon", "Barcelona", "Remote work, rent, beaches, and EU visas", "for remote work"),
      pair("Tokyo", "Seoul", "Tech hubs, transit efficiency, and city life", "for digital nomads"),
      pair("Austin", "Denver", "US startup costs, taxes, and outdoor lifestyle", "for startups"),
      pair("New York", "San Francisco", "Tech salaries vs housing costs and commute", "for software engineers"),
      pair("London", "Amsterdam", "European finance, startups, and livability", "for tech careers"),
      pair("Singapore", "Dubai", "Tax regimes, expat rules, and business setup", "for founders"),
      pair("Berlin", "Munich", "Culture, startup scenes, and monthly expenses", "for living costs"),
      pair("Baku", "Tbilisi", "Caucasus living costs, visas, and remote infrastructure", "for remote work"),
    ],
  },
  {
    slug: "countries",
    name: "Countries & Relocation",
    group: "places",
    taxonomyCategory: "place",
    headline: "Country vs Country Comparisons",
    summary:
      "Evaluate countries for relocation, retirement, digital nomad residencies, healthcare, taxation, and travel using official government and statistical sources.",
    criteriaFocus: ["Cost & Tax Burden", "Residency & Visas", "Healthcare & Safety", "Infrastructure"],
    trustedSources: ["National statistics bureaus", "Government immigration guides", "World Bank & OECD data"],
    faqs: [
      {
        question: "Are visa and residency facts cited to primary sources?",
        answer:
          "Every eligibility rule and tax claim traces back to cited links so you can confirm current immigration laws before applying.",
      },
    ],
    matchups: [
      pair("Portugal", "Spain", "Digital nomad visas, cost, and residency paths", "for remote work"),
      pair("Japan", "South Korea", "Travel, safety, infrastructure, and living pace", "for first-time visitors"),
      pair("Germany", "Netherlands", "Skilled worker visas, salaries, and housing", "for relocating"),
      pair("Canada", "Australia", "Skilled immigration, wages, and climate", "for long-term residence"),
      pair("Switzerland", "Norway", "Purchasing power, taxes, and social benefits", "for living costs"),
      pair("Thailand", "Vietnam", "Expat affordability, internet speed, and visas", "for digital nomads"),
    ],
  },
  {
    slug: "frameworks",
    name: "Software Frameworks",
    group: "software",
    taxonomyCategory: "software",
    headline: "Framework vs Framework Comparisons",
    summary:
      "Inspect frontend, backend, and mobile frameworks across runtime performance, ecosystem depth, TypeScript support, SSR/edge readiness, and team learning curve.",
    criteriaFocus: ["Performance & Bundle", "Developer Experience", "Ecosystem & Hiring", "Long-Term Maintenance"],
    trustedSources: ["Official framework docs", "GitHub release notes", "Independent benchmarks"],
    faqs: [
      {
        question: "Which framework metrics matter most for production web apps?",
        answer:
          "Bundle size, server rendering support, upgrade stability, TypeScript ergonomics, and third-party library coverage weigh heavily alongside raw benchmark speed.",
      },
    ],
    matchups: [
      pair("React", "Vue", "Component architecture, hiring market, and ergonomics", "for web apps"),
      pair("Next.js", "Remix", "App Router, loaders, caching, and deployment fit", "for an ecommerce site"),
      pair("Angular", "Svelte", "Enterprise structure vs compiler simplicity", "for frontend teams"),
      pair("Astro", "Next.js", "Content-first zero-JS islands vs full-stack React", "for marketing and docs sites"),
      pair("Django", "FastAPI", "Batteries-included monoliths vs async OpenAPI speed", "for Python backends"),
      pair("SwiftUI", "UIKit", "Declarative state speed vs fine-grained iOS control", "for iOS development"),
      pair("Flutter", "React Native", "Single rendering engine vs native bridge ecosystem", "for cross-platform mobile"),
      pair("Laravel", "Ruby on Rails", "PHP DX vs Ruby convention speed for SaaS", "for solo founders"),
    ],
  },
  {
    slug: "languages",
    name: "Programming Languages",
    group: "software",
    taxonomyCategory: "software",
    headline: "Programming Language Comparisons",
    summary:
      "Compare systems, backend, data science, and mobile languages by concurrency model, type safety, ecosystem libraries, execution speed, and hiring availability.",
    criteriaFocus: ["Runtime Speed", "Type Safety", "Concurrency", "Library Ecosystem"],
    trustedSources: ["Language specifications", "Compiler benchmarks", "Package registry stats"],
    faqs: [
      {
        question: "Can SideBy compare languages for a specific workload?",
        answer:
          "Yes — appending context such as 'for microservices' or 'for CLI tools' tailors scoring to memory footprint, binary distribution, and library maturity.",
      },
    ],
    matchups: [
      pair("Python", "Go", "Developer velocity vs compiled concurrency", "for backend APIs"),
      pair("TypeScript", "JavaScript", "Type-system safety vs zero-build simplicity", "for production web apps"),
      pair("Rust", "C++", "Memory safety ownership model vs legacy ecosystem", "for systems programming"),
      pair("Swift", "Kotlin", "Apple ecosystem vs Android & KMP portability", "for mobile apps"),
      pair("Go", "Rust", "Simplicity in cloud services vs zero-cost abstractions", "for infrastructure"),
      pair("Java", "C#", "JVM ecosystem maturity vs .NET runtime performance", "for enterprise backends"),
    ],
  },
  {
    slug: "databases",
    name: "Databases & Vector Stores",
    group: "software",
    taxonomyCategory: "software",
    headline: "Database vs Database Comparisons",
    summary:
      "Compare OLTP SQL databases, serverless Postgres hosts, key-value stores, analytics engines, and vector search systems with clear tradeoffs.",
    criteriaFocus: ["ACID & Consistency", "Scaling & Branching", "Pricing & Free Tiers", "Vector & JSON Support"],
    trustedSources: ["Database engine docs", "Pricing calculators", "Architecture blogs"],
    faqs: [
      {
        question: "How does SideBy evaluate managed vs self-hosted databases?",
        answer:
          "Comparisons score connection pooling, serverless pricing cliffs, backup guarantees, and query performance side by side.",
      },
    ],
    matchups: [
      pair("PostgreSQL", "MySQL", "Extensibility and pgvector vs read replication", "for SaaS backends"),
      pair("Supabase", "Firebase", "Relational SQL + RLS vs NoSQL real-time sync", "for mobile and web apps"),
      pair("Neon", "Supabase", "Serverless Postgres branching vs full BaaS suite", "for modern Postgres"),
      pair("MongoDB", "PostgreSQL", "Document flexibility vs JSONB relational integrity", "for product teams"),
      pair("Redis", "Memcached", "Rich data structures and persistence vs raw caching", "for caching"),
      pair("DuckDB", "ClickHouse", "Embedded OLAP analytics vs distributed clusters", "for analytics"),
      pair("pgvector", "Pinecone", "Co-located Postgres vectors vs managed vector cloud", "for RAG apps"),
    ],
  },
  {
    slug: "cloud-hosting",
    name: "Cloud & Hosting Platforms",
    group: "software",
    taxonomyCategory: "developer_tool",
    headline: "Cloud & Hosting Comparisons",
    summary:
      "Benchmark serverless platforms, PaaS providers, edge networks, and hyperscalers by cold starts, pricing transparency, DX, and lock-in risk.",
    criteriaFocus: ["Usage Pricing", "Deployment DX", "Edge & Cold Starts", "Compliance & SLAs"],
    trustedSources: ["Provider pricing pages", "SLA docs", "Independent latency tests"],
    faqs: [
      {
        question: "Why compare hosting platforms on total cost?",
        answer:
          "Egress bandwidth, function execution GB-seconds, and seat pricing frequently outweigh base plan fees once traffic scales.",
      },
    ],
    matchups: [
      pair("Vercel", "Netlify", "Next.js optimization, edge middleware, and pricing", "for frontend deployment"),
      pair("AWS", "Google Cloud", "Managed breadth vs Kubernetes and AI ergonomics", "for startups"),
      pair("Railway", "Render", "Usage-based containers vs predictable web services", "for full-stack apps"),
      pair("Cloudflare Workers", "AWS Lambda", "V8 isolates zero cold start vs full VPC compute", "for edge APIs"),
      pair("DigitalOcean", "Hetzner", "US developer PaaS simplicity vs EU bare-metal value", "for VPS hosting"),
      pair("Fly.io", "Heroku", "Global micro-VMs vs managed add-on simplicity", "for SaaS teams"),
    ],
  },
  {
    slug: "dev-tools",
    name: "Developer Tools & Infrastructure",
    group: "software",
    taxonomyCategory: "developer_tool",
    headline: "Developer Tool Comparisons",
    summary:
      "Compare issue trackers, build tools, package managers, auth providers, observability suites, and CI/CD pipelines across developer experience and total cost.",
    criteriaFocus: ["Workflow Speed", "Pricing Tiers", "Integrations", "Observability"],
    trustedSources: ["Official documentation", "Changelog histories", "Security docs"],
    faqs: [
      {
        question: "What makes developer tool comparisons trustworthy?",
        answer:
          "SideBy pulls directly from official pricing limits, SOC2/security documentation, and current changelogs rather than outdated blog posts.",
      },
    ],
    matchups: [
      pair("Linear", "Jira", "High-speed product cycles vs enterprise workflows", "for engineering teams"),
      pair("Sentry", "Datadog", "Application error tracking vs full-stack APM cost", "for observability"),
      pair("Vite", "Webpack", "ESM instant HMR vs legacy plugin ecosystems", "for modern bundling"),
      pair("pnpm", "npm", "Content-addressable disk speed vs Node default", "for monorepos"),
      pair("GitHub Actions", "CircleCI", "Native repo workflows vs specialized build runners", "for CI/CD"),
      pair("Docker", "Podman", "Daemon architecture vs rootless container security", "for containers"),
    ],
  },
  {
    slug: "ai-models",
    name: "AI Models & Assistants",
    group: "ai_web",
    taxonomyCategory: "ai_tool",
    headline: "AI Model & Assistant Comparisons",
    summary:
      "Compare frontier LLMs and AI search assistants with verified Artificial Analysis, Design Arena, and Vals AI benchmark overlays alongside token pricing and context limits.",
    criteriaFocus: ["Reasoning & Quality", "Output Speed & Latency", "Token Pricing", "Privacy Controls"],
    trustedSources: ["Artificial Analysis", "Design Arena", "Vals AI", "Official model cards"],
    faqs: [
      {
        question: "How are AI models evaluated on SideBy?",
        answer:
          "In addition to web research and model cards, SideBy integrates live benchmark telemetry from Artificial Analysis, Design Arena, and Vals AI.",
      },
    ],
    matchups: [
      pair("ChatGPT Plus", "Claude Pro", "Multimodal breadth vs long-context writing & code", "for daily productivity"),
      pair("Perplexity", "ChatGPT", "Source-first answer search vs general workspace", "for research"),
      pair("DeepSeek", "OpenAI", "Open-weights token economics vs frontier ecosystem", "for API cost"),
      pair("Claude", "Gemini", "Agentic coding precision vs 1M+ multimodal context", "for developers"),
      pair("Midjourney", "Flux", "Artistic curation vs open prompt adherence & text", "for image generation"),
      pair("Llama", "Mistral", "Self-hosted open ecosystem vs compact European efficiency", "for private inference"),
    ],
  },
  {
    slug: "ai-coding",
    name: "AI Coding Environments",
    group: "ai_web",
    taxonomyCategory: "ai_tool",
    headline: "AI Coding Tool Comparisons",
    summary:
      "Evaluate AI IDEs and autonomous coding CLI agents on multi-file refactoring accuracy, model choice flexibility, privacy mode, and monthly seat pricing.",
    criteriaFocus: ["Repo Context", "Latency & Tab UX", "Model Flexibility", "Enterprise Privacy"],
    trustedSources: ["Product docs", "Enterprise security FAQs", "Developer benchmarks"],
    faqs: [
      {
        question: "Should teams compare AI IDEs vs CLI coding agents?",
        answer:
          "Yes — inline tab completion optimizes flow inside editors, while autonomous agents excel at multi-file fixes and verification loops.",
      },
    ],
    matchups: [
      pair("Cursor", "Windsurf", "Composer multi-file edits vs Cascade flow context", "for full-stack engineers"),
      pair("Cursor", "GitHub Copilot", "AI-native editor fork vs IDE plugin enterprise governance", "for engineering teams"),
      pair("Claude Code", "OpenAI Codex", "Terminal-native agentic loops vs cloud sandbox tasks", "for autonomous coding"),
      pair("Windsurf", "GitHub Copilot", "Pricing value vs GitHub organization security integration", "for startups"),
    ],
  },
  {
    slug: "websites",
    name: "Websites & Online Platforms",
    group: "ai_web",
    taxonomyCategory: "company_service",
    headline: "Website vs Website Comparisons",
    summary:
      "Compare high-traffic websites, creator networks, publishing platforms, knowledge bases, and community hubs across reach, monetization, moderation, and ownership.",
    criteriaFocus: ["Audience & Reach", "Creator Economics", "Data Portability", "Content Quality"],
    trustedSources: ["Platform terms & creator docs", "Fee schedules", "Independent traffic studies"],
    faqs: [
      {
        question: "Can SideBy compare any two websites or online platforms?",
        answer:
          "Yes. Enter any two websites (for example Substack vs Medium or Reddit vs Stack Overflow) to audit pricing, ownership, SEO distribution, and moderation.",
      },
    ],
    matchups: [
      pair("Substack", "Medium", "Direct subscriber ownership vs metered network discovery", "for writers"),
      pair("GitHub", "GitLab", "Open-source network effect vs integrated DevSecOps", "for code hosting"),
      pair("Reddit", "Stack Overflow", "Broad community discussions vs structured Q&A rigor", "for tech communities"),
      pair("Product Hunt", "Hacker News", "Visual launch showcases vs deep technical scrutiny", "for startup launches"),
      pair("Wikipedia", "Britannica", "Open cited updates vs peer-reviewed editorial control", "for reference research"),
      pair("Gumroad", "Lemon Squeezy", "Creator storefront simplicity vs Merchant-of-Record SaaS tax", "for digital products"),
      pair("WordPress", "Ghost", "Infinite plugin ecosystem vs fast publishing & memberships", "for content websites"),
      pair("YouTube", "Twitch", "Evergreen VOD search discovery vs live interactive chat", "for video creators"),
    ],
  },
  {
    slug: "productivity",
    name: "Productivity & Knowledge Apps",
    group: "ai_web",
    taxonomyCategory: "company_service",
    headline: "Productivity App Comparisons",
    summary:
      "Compare note-taking, workspace wikis, task managers, and async communication apps by offline support, local Markdown portability, database power, and team pricing.",
    criteriaFocus: ["Data Portability", "Databases & Search", "Offline Speed", "Team Pricing"],
    trustedSources: ["Product docs", "Pricing tiers", "Security & export documentation"],
    faqs: [
      {
        question: "Why does data lock-in matter for notes apps?",
        answer:
          "Local Markdown vaults keep years of research readable offline, whereas cloud workspaces trade raw file ownership for multiplayer collaboration.",
      },
    ],
    matchups: [
      pair("Notion", "Obsidian", "Multiplayer wikis vs local-first Markdown graph", "for personal notes"),
      pair("Notion", "Coda", "All-in-one docs & databases vs programmable packs & buttons", "for team operations"),
      pair("Slack", "Microsoft Teams", "Best-in-class app integrations vs bundled M365 licensing", "for company chat"),
      pair("Todoist", "TickTick", "Natural-language task capture vs built-in Pomodoro & calendar", "for personal planning"),
      pair("Airtable", "Notion", "Relational automation scale vs flexible prose + tables", "for lightweight CRMs"),
      pair("Asana", "ClickUp", "Clean cross-team milestones vs dense feature density", "for project managers"),
    ],
  },
  {
    slug: "design-tools",
    name: "Design & Website Builders",
    group: "ai_web",
    taxonomyCategory: "company_service",
    headline: "Design Tool Comparisons",
    summary:
      "Compare UI prototyping suites, visual no-code website builders, and marketing graphics platforms across design systems, CMS power, and SEO export quality.",
    criteriaFocus: ["Design Systems", "Responsive Publishing", "SEO & Performance", "Seat Licensing"],
    trustedSources: ["Official pricing pages", "Core Web Vitals studies", "Feature docs"],
    faqs: [
      {
        question: "How do Framer and Webflow differ for SEO?",
        answer:
          "SideBy inspects CMS scalability, custom schema support, page-speed architecture, and hosting pricing caps across both platforms.",
      },
    ],
    matchups: [
      pair("Figma", "Sketch", "Browser multiplayer & dev handoff vs native macOS speed", "for UI design teams"),
      pair("Framer", "Webflow", "Canvas speed & interactive motion vs deep CMS control", "for marketing sites"),
      pair("Canva", "Adobe Express", "Massive template library vs Creative Cloud asset sync", "for social graphics"),
      pair("Squarespace", "Wix", "Curated editorial templates vs granular drag-and-drop", "for small business websites"),
    ],
  },
  {
    slug: "ecommerce",
    name: "E-Commerce & Payments",
    group: "ai_web",
    taxonomyCategory: "company_service",
    headline: "E-Commerce & Payments Comparisons",
    summary:
      "Evaluate storefronts, global payment gateways, and Merchant-of-Record platforms across transaction fees, tax compliance, international methods, and APIs.",
    criteriaFocus: ["Transaction & FX Fees", "Global Tax Compliance", "Developer APIs", "Checkout Conversion"],
    trustedSources: ["Official fee schedules", "API documentation", "Compliance disclosures"],
    faqs: [
      {
        question: "What hidden costs appear in payment platform comparisons?",
        answer:
          "Cross-border FX spreads, dispute fees, SaaS billing surcharges, and VAT remittance labor often eclipse advertised card rates.",
      },
    ],
    matchups: [
      pair("Stripe", "Adyen", "Self-serve developer APIs vs enterprise omnichannel acquiring", "for SaaS and marketplaces"),
      pair("Shopify", "WooCommerce", "Managed reliability vs open WordPress ownership", "for online stores"),
      pair("Stripe", "Paddle", "Flexible payment processor vs global Merchant of Record tax", "for B2B SaaS"),
      pair("Stripe", "PayPal", "Custom developer checkout vs consumer wallet recognition", "for online checkout"),
    ],
  },
  {
    slug: "crm-analytics",
    name: "CRM & Product Analytics",
    group: "ai_web",
    taxonomyCategory: "company_service",
    headline: "CRM & Analytics Comparisons",
    summary:
      "Compare product analytics, session replay, CRM, and email marketing platforms across event pricing, privacy compliance, SQL access, and automation depth.",
    criteriaFocus: ["Event & Contact Pricing", "GDPR & Privacy", "Funnels & Replay", "CRM Integrations"],
    trustedSources: ["Official pricing pages", "SOC2/GDPR docs", "SDK documentation"],
    faqs: [
      {
        question: "How does SideBy compare product analytics platforms?",
        answer:
          "It contrasts bundled session replay, feature flags, EU hosting availability, and free-tier event volume caps.",
      },
    ],
    matchups: [
      pair("PostHog", "Mixpanel", "All-in-one replay + flags + analytics vs dedicated funnels", "for SaaS teams"),
      pair("HubSpot", "Salesforce", "Fast marketing-to-sales setup vs deep enterprise objects", "for B2B growth"),
      pair("Mailchimp", "Klaviyo", "General SMB campaigns vs event-driven Shopify segmentation", "for ecommerce email"),
      pair("Google Analytics", "Plausible", "Free attribution breadth vs cookieless EU privacy", "for web analytics"),
    ],
  },
  {
    slug: "books",
    name: "Books & Non-Fiction",
    group: "books_learning",
    taxonomyCategory: "education",
    headline: "Book vs Book Comparisons",
    summary:
      "Compare influential business, software engineering, psychology, and productivity books by core thesis, practical frameworks, research rigor, and reader fit.",
    criteriaFocus: ["Core Frameworks", "Actionability", "Research Rigor", "Reading Time & Depth"],
    trustedSources: ["Publisher synopses", "Academic citations", "Engineering & book reviews"],
    faqs: [
      {
        question: "Which books does SideBy help readers choose between?",
        answer:
          "Compare software architecture classics, business strategy titles, behavioral psychology books, and practical self-improvement guides side by side.",
      },
    ],
    matchups: [
      pair("Atomic Habits", "Deep Work", "Tiny daily behavior systems vs distraction-free focus blocks", "for building better habits"),
      pair("Zero to One", "The Lean Startup", "Monopoly differentiation vs rapid MVP customer iteration", "for startup founders"),
      pair("Designing Data-Intensive Applications", "Clean Architecture", "Distributed systems reliability vs application module boundaries", "for senior engineers"),
      pair("Clean Code", "The Pragmatic Programmer", "Micro-level readability heuristics vs timeless engineering craft", "for software developers"),
      pair("Thinking Fast and Slow", "Nudge", "Cognitive bias foundations vs applied choice architecture", "for behavioral economics"),
      pair("System Design Interview", "Designing Data-Intensive Applications", "Concise interview prep blueprints vs deep distributed internals", "for backend engineers"),
    ],
  },
  {
    slug: "courses",
    name: "Online Courses & Bootcamps",
    group: "books_learning",
    taxonomyCategory: "education",
    headline: "Online Course Platform Comparisons",
    summary:
      "Compare MOOCs, interactive coding platforms, certifications, and intensive bootcamps across verified employer signal, pricing models, and hands-on projects.",
    criteriaFocus: ["Credential Signal", "Curriculum Rigor", "Subscription vs Per-Course", "Hands-On Projects"],
    trustedSources: ["Platform pricing pages", "University partner lists", "Graduate outcome summaries"],
    faqs: [
      {
        question: "Do employer certificates differ between Coursera and Udemy?",
        answer:
          "Yes — university-backed specializations carry structured proctoring and academic branding, whereas marketplace courses offer low-cost tactical skill pickup.",
      },
    ],
    matchups: [
      pair("Coursera", "Udemy", "Accredited university certificates vs affordable one-off skills", "for career switchers"),
      pair("Coursera", "edX", "Applied industry certificates vs academic university micro-masters", "for structured learning"),
      pair("Coding Bootcamp", "CS Degree", "Short tactical job readiness vs 4-year theoretical depth", "for breaking into tech"),
      pair("Khan Academy", "Brilliant", "Free foundational mastery vs interactive problem solving", "for math and STEM"),
    ],
  },
  {
    slug: "universities",
    name: "Universities & Degrees",
    group: "books_learning",
    taxonomyCategory: "education",
    headline: "University & Program Comparisons",
    summary:
      "Compare leading universities and graduate degree paths across research output, tuition and aid, industry placement, alumni networks, and specialization fit.",
    criteriaFocus: ["Career & Research Outcomes", "Tuition & Net Aid", "Curriculum Strength", "Location Ecosystem"],
    trustedSources: ["Official university catalogs", "Tuition disclosures", "First-destination career reports"],
    faqs: [
      {
        question: "Are university outcome numbers grounded in official disclosures?",
        answer:
          "Yes — SideBy cites institutional factbooks, published tuition schedules, and official career placement reports.",
      },
    ],
    matchups: [
      pair("MIT", "Stanford", "Systems engineering rigor vs Silicon Valley venture culture", "for computer science"),
      pair("Oxford", "Cambridge", "PPE & humanities tradition vs STEM natural sciences tripos", "for undergraduate study"),
      pair("Carnegie Mellon", "Georgia Tech", "Elite AI/CS depth vs high-ROI public tuition & OMSCS", "for computer science"),
      pair("ETH Zurich", "EPFL", "German-speaking engineering powerhouse vs French-speaking Lake Geneva labs", "for European STEM"),
      pair("Computer Science", "Data Science", "Broad software systems vs applied statistics and ML", "for undergraduate majors"),
    ],
  },
  {
    slug: "smartphones",
    name: "Smartphones",
    group: "hardware",
    taxonomyCategory: "product",
    headline: "Smartphone Comparisons",
    summary:
      "Compare flagship and mid-range smartphones across camera sensors, battery endurance, chipset efficiency, AI features, OS update guarantees, and pricing.",
    criteriaFocus: ["Camera Systems", "Battery & Charging", "Chipset & Thermals", "OS Update Longevity"],
    trustedSources: ["Manufacturer spec sheets", "DXOMARK / lab battery tests", "Long-term carrier pricing"],
    faqs: [
      {
        question: "How long do modern flagship phones receive OS updates?",
        answer:
          "Modern Apple, Google Pixel, and Samsung Galaxy flagships typically guarantee 5 to 7 years of security and OS updates, cited directly from vendor support docs.",
      },
    ],
    matchups: [
      pair("iPhone 16", "Google Pixel 9", "A18 video & ecosystem vs computational photography & Gemini", "for photography"),
      pair("iPhone 16 Pro", "Samsung Galaxy S25 Ultra", "ProRes video & titanium build vs S-Pen & 5x telephoto zoom", "for power users"),
      pair("Google Pixel 9", "Samsung Galaxy S25", "Clean Android drops vs One UI customization & DeX", "for compact flagships"),
      pair("iOS", "Android", "Ecosystem continuity & privacy defaults vs hardware choice", "for smartphone buyers"),
    ],
  },
  {
    slug: "laptops",
    name: "Laptops & Workstations",
    group: "hardware",
    taxonomyCategory: "product",
    headline: "Laptop Comparisons",
    summary:
      "Compare Apple Silicon and x86 business/developer laptops across battery life under load, Linux compatibility, keyboard comfort, port selection, and upgradability.",
    criteriaFocus: ["Battery & Acoustics", "CPU / GPU Performance", "Display & Keyboard", "Ports & Repairability"],
    trustedSources: ["Manufacturer specs", "Notebookcheck lab measurements", "Thermal benchmark tests"],
    faqs: [
      {
        question: "What separates ultrabooks for developers?",
        answer:
          "Sustained compile throughput, quiet fans, 32GB+ unified memory options, and Linux or Docker workflow speed matter most for daily coding.",
      },
    ],
    matchups: [
      pair("MacBook Air", "ThinkPad X1 Carbon", "Fanless M-series efficiency vs legendary Linux keyboard", "for software developers"),
      pair("MacBook Pro", "Dell XPS", "Apple Silicon battery & mini-LED vs Windows OLED workstation", "for video editing"),
      pair("MacBook Air", "Framework Laptop", "Unmatched efficiency per watt vs modular DIY repairability", "for computer science students"),
      pair("macOS", "Windows", "Unix terminal parity vs gaming & enterprise compatibility", "for daily productivity"),
    ],
  },
  {
    slug: "tvs-displays",
    name: "TVs & Displays",
    group: "hardware",
    taxonomyCategory: "product",
    headline: "TV & Monitor Comparisons",
    summary:
      "Compare OLED, QD-OLED, and Mini-LED televisions across peak HDR brightness, anti-glare coatings, HDMI 2.1 gaming input lag, and burn-in warranty coverage.",
    criteriaFocus: ["Peak Brightness & Glare", "Contrast & Blacks", "HDMI 2.1 Gaming", "Panel Longevity"],
    trustedSources: ["RTINGS lab measurements", "Manufacturer manuals", "HDMI spec sheets"],
    faqs: [
      {
        question: "OLED vs Mini-LED — which wins in bright rooms?",
        answer:
          "Mini-LED holds higher full-screen SDR brightness against direct sunlight, while QD-OLED and MLA OLED dominate dark-room contrast and viewing angles.",
      },
    ],
    matchups: [
      pair("LG C4", "Samsung S90D", "Dolby Vision + 4x HDMI 2.1 vs QD-OLED color volume", "for a bright living room"),
      pair("OLED", "Mini-LED", "Per-pixel infinite contrast vs zero burn-in daytime punch", "for mixed movies and gaming"),
      pair("LG G4", "Sony Bravia", "Wall-flush MLA brightness vs Sony XR tone mapping", "for home theater"),
    ],
  },
  {
    slug: "headphones-audio",
    name: "Headphones & Audio",
    group: "hardware",
    taxonomyCategory: "product",
    headline: "Headphone & Audio Comparisons",
    summary:
      "Compare flagship ANC headphones and studio wireless gear across active noise cancellation, call microphone clarity, codec support, comfort weight, and repairability.",
    criteriaFocus: ["ANC Attenuation", "Mic Clarity", "Comfort & Weight", "Codec & Multipoint"],
    trustedSources: ["Acoustic lab charts", "Manufacturer spec pages", "Long-term comfort reviews"],
    faqs: [
      {
        question: "Why compare headphones on microphone quality?",
        answer:
          "Many top travel ANC headphones suppress cabin rumble well yet struggle to isolate voices on windy streets or open offices.",
      },
    ],
    matchups: [
      pair("Sony WH-1000XM5", "AirPods Max", "Lightweight travel comfort vs Apple spatial audio build", "for frequent flyers"),
      pair("Bose QuietComfort Ultra", "Sony WH-1000XM5", "Plush clamping ANC vs LDAC EQ customization", "for open offices"),
      pair("AirPods Pro", "Sony WF-1000XM5", "Seamless Apple switching vs memory-foam passive seal", "for commuting"),
    ],
  },
  {
    slug: "cameras",
    name: "Cameras & Creator Gear",
    group: "hardware",
    taxonomyCategory: "product",
    headline: "Camera Comparisons",
    summary:
      "Compare mirrorless cameras and hybrid video bodies across autofocus tracking, lens mount pricing, dynamic range, rolling shutter, and weather sealing.",
    criteriaFocus: ["Autofocus & Tracking", "Lens Ecosystem", "Video Specs & Heat", "Ergonomics & Weight"],
    trustedSources: ["DPReview lab tests", "Camera spec sheets", "Lens roadmaps"],
    faqs: [
      {
        question: "Does lens ecosystem outweigh body specs?",
        answer:
          "Yes — third-party Sigma/Tamron native mount availability often saves thousands over the lifetime of a camera system.",
      },
    ],
    matchups: [
      pair("Sony Alpha", "Canon EOS R", "Open E-mount third-party glass vs Canon dual-pixel ergonomics", "for hybrid shooters"),
      pair("Fujifilm X-T5", "Sony a6700", "Tactile film dials & 40MP stills vs sticky AI AF & video", "for travel photography"),
      pair("DJI Osmo Pocket", "GoPro Hero", "1-inch low-light 3-axis gimbal vs rugged waterproof mount", "for vlogging"),
    ],
  },
  {
    slug: "cars-evs",
    name: "Cars & Electric Vehicles",
    group: "hardware",
    taxonomyCategory: "product",
    headline: "Car & EV Comparisons",
    summary:
      "Compare EVs, hybrids, and daily commuters using EPA/WLTP range, DC fast-charging curves, real ownership depreciation, insurance costs, and safety ratings.",
    criteriaFocus: ["Range & Fast Charging", "Total Ownership Cost", "Interior & Ride Quality", "Safety & ADAS"],
    trustedSources: ["EPA / WLTP filings", "IIHS / Euro NCAP crash data", "Manufacturer specs"],
    faqs: [
      {
        question: "How does SideBy compare EVs fairly?",
        answer:
          "Alongside sticker price, SideBy checks 10-to-80% DC fast-charge minutes, Supercharger/NACS access, heat pump standard equipment, and crash ratings.",
      },
    ],
    matchups: [
      pair("Tesla Model 3", "BMW i4", "Charging network & efficiency vs luxury cabin ride", "for daily commuting"),
      pair("Tesla Model Y", "Hyundai Ioniq 5", "Cargo volume & software vs 800V ultra-fast charging", "for family road trips"),
      pair("Toyota Camry", "Honda Accord", "AWD hybrid economy vs interior space & chassis feel", "for reliable sedans"),
      pair("Hybrid", "Electric Vehicle", "Zero range anxiety on long trips vs lowest urban fueling cost", "for 5-year ownership"),
    ],
  },
  {
    slug: "gaming",
    name: "Gaming Consoles & Handhelds",
    group: "hardware",
    taxonomyCategory: "product",
    headline: "Gaming Hardware Comparisons",
    summary:
      "Compare living-room consoles and PC gaming handhelds across exclusive libraries, subscription value, OLED display battery endurance, and controller ergonomics.",
    criteriaFocus: ["Game Library", "Subscription Value", "Performance & FPS", "Battery & Portability"],
    trustedSources: ["Hardware spec pages", "Digital Foundry benchmarks", "Storefront catalogs"],
    faqs: [
      {
        question: "How do PC handhelds compare to closed consoles?",
        answer:
          "PC handhelds unlock Steam libraries and mod flexibility at the cost of tinkering with TDP and shader settings, whereas consoles optimize plug-and-play consistency.",
      },
    ],
    matchups: [
      pair("PlayStation 5", "Xbox Series X", "First-party story exclusives vs Game Pass multi-device value", "for living room gaming"),
      pair("Steam Deck", "ROG Ally", "SteamOS sleep-resume + OLED efficiency vs Windows AAA frame rates", "for handheld PC gaming"),
      pair("Nintendo Switch", "Steam Deck", "Portable family exclusives vs PC backlog freedom", "for travel gaming"),
    ],
  },
  {
    slug: "protocols-security",
    name: "APIs, Auth & Protocols",
    group: "work_finance",
    taxonomyCategory: "technical_standard",
    headline: "Technical Protocol Comparisons",
    summary:
      "Compare API styles, identity protocols, streaming transports, and serialization formats by latency, browser compatibility, security surface, and maintenance.",
    criteriaFocus: ["Architecture Fit", "Throughput & Payload", "Browser & Proxy Support", "Security & Auth"],
    trustedSources: ["IETF RFCs", "W3C specifications", "Vendor security docs"],
    faqs: [
      {
        question: "When should teams avoid heavy enterprise protocols?",
        answer:
          "OAuth 2.0/OIDC suffices for nearly all modern web and mobile apps unless enterprise B2B customers strictly mandate SAML IdP integrations.",
      },
    ],
    matchups: [
      pair("REST", "GraphQL", "HTTP caching simplicity vs typed single-roundtrip graphs", "for public APIs"),
      pair("WebSockets", "Server-Sent Events", "Full-duplex binary sockets vs simple HTTP/2 token streams", "for real-time AI streaming"),
      pair("OAuth 2.0", "SAML", "Modern JWT mobile/web SSO vs enterprise XML assertions", "for B2B authentication"),
      pair("Clerk", "Auth0", "Drop-in React & org UI components vs legacy enterprise tenant rules", "for SaaS auth"),
      pair("JSON", "Protocol Buffers", "Human-debuggable web payloads vs compact binary gRPC speed", "for internal microservices"),
    ],
  },
  {
    slug: "methods",
    name: "Management & Product Methods",
    group: "work_finance",
    taxonomyCategory: "method_framework",
    headline: "Framework & Methodology Comparisons",
    summary:
      "Evaluate engineering delivery cadences, goal-setting models, prioritization rubrics, and product discovery processes with failure modes clearly highlighted.",
    criteriaFocus: ["Outcome Alignment", "Process Overhead", "Feedback Cadence", "Failure Modes"],
    trustedSources: ["Original methodology guides", "Engineering org case studies", "Practitioner handbooks"],
    faqs: [
      {
        question: "Why evaluate failure modes alongside benefits?",
        answer:
          "Processes like OKRs or Scrum frequently fail when adopted as rigid bureaucracy rather than lightweight feedback loops.",
      },
    ],
    matchups: [
      pair("OKRs", "KPIs", "Ambitious directional change vs ongoing operational health metrics", "for startup quarterly planning"),
      pair("Kanban", "Scrum", "Continuous pull WIP limits vs fixed sprint commitments", "for engineering teams"),
      pair("Agile", "Waterfall", "Iterative customer discovery vs fixed-scope regulatory specs", "for software delivery"),
      pair("RICE", "MoSCoW", "Quantitative reach-impact scoring vs categorical release triage", "for roadmap prioritization"),
    ],
  },
  {
    slug: "careers",
    name: "Career Paths & Roles",
    group: "work_finance",
    taxonomyCategory: "career",
    headline: "Career vs Career Comparisons",
    summary:
      "Compare compensation bands, day-to-day responsibilities, skill ceilings, remote availability, and long-term career optionality using labor statistics.",
    criteriaFocus: ["Market Demand", "Compensation Range", "Day-to-Day Craft", "Growth Ceiling"],
    trustedSources: ["Labor statistics", "Role ladders", "Compensation benchmarks"],
    faqs: [
      {
        question: "Are career comparisons tailored by seniority or geography?",
        answer:
          "Adding context such as 'in Europe' or 'for a mid-career switch' grounds salary and demand expectations in regional reality.",
      },
    ],
    matchups: [
      pair("Frontend Engineering", "Backend Engineering", "UI craft & product iteration vs distributed data reliability", "for software engineers"),
      pair("Product Manager", "Product Designer", "Strategy & prioritization vs user research & UX systems", "for tech product roles"),
      pair("Data Analyst", "Data Scientist", "BI storytelling & SQL KPIs vs predictive modeling & experiments", "for data careers"),
      pair("DevOps", "Site Reliability Engineering", "CI/CD delivery pipelines vs error budgets & production SLOs", "for infrastructure roles"),
    ],
  },
  {
    slug: "finance",
    name: "Personal Finance Concepts",
    group: "work_finance",
    taxonomyCategory: "finance_info",
    headline: "Educational Finance Comparisons",
    summary:
      "Compare account wrappers, tax-advantaged vehicles, index funds, and cash management structures objectively for educational planning (not personal financial advice).",
    criteriaFocus: ["Expense Ratios & Fees", "Tax Treatment", "Liquidity & Risk", "Account Rules"],
    trustedSources: ["IRS & tax agency publications", "SEC / Investor.gov guides", "Issuer prospectuses"],
    faqs: [
      {
        question: "Does SideBy recommend individual stocks or crypto trades?",
        answer:
          "No. SideBy intentionally blocks stock picking and market-timing advice, focusing strictly on cited structural comparisons of financial concepts and account rules.",
      },
    ],
    matchups: [
      pair("ETFs", "Mutual Funds", "Intraday liquidity & tax efficiency vs automatic fractional investing", "for long-term index investing"),
      pair("Roth IRA", "Traditional IRA", "Tax-free retirement growth vs upfront tax deduction", "for US retirement planning"),
      pair("HYSA", "Money Market Fund", "FDIC-insured bank simplicity vs Treasury-backed yield & liquidity", "for emergency funds"),
      pair("Index Fund", "Target-Date Fund", "Custom low-cost allocation vs hands-off automatic glidepath", "for 401k accounts"),
    ],
  },
];

export const DIRECTORY_CATEGORY_MAP = new Map<string, DirectoryCategory>(
  COMPARISON_DIRECTORY.map((category) => [category.slug, category]),
);

export const getDirectoryCategory = (slug: string | undefined): DirectoryCategory | undefined =>
  slug ? DIRECTORY_CATEGORY_MAP.get(slug.toLowerCase()) : undefined;
