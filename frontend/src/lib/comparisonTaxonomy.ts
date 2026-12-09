export type ComparisonCategory =
  | "software"
  | "developer_tool"
  | "ai_tool"
  | "product"
  | "company_service"
  | "place"
  | "education"
  | "career"
  | "finance_info"
  | "health_fitness"
  | "method_framework"
  | "technical_standard"
  | "sports"
  | "entertainment_media"
  | "food_drink"
  | "science_nature"
  | "home_lifestyle"
  | "website"
  | "politics_policy"
  | "general_research"
  | "unsupported"
  | "sensitive";

export type ComparisonIntentStatus =
  | "ready"
  | "needs_entities"
  | "needs_context"
  | "incomparable"
  | "unsupported"
  | "sensitive";

export type SafetyLevel = "standard" | "informational" | "restricted" | "blocked";
export type TaxonomyFreshnessClass = "volatile" | "medium" | "stable";

export type DimensionTemplate = {
  name: string;
  description: string;
  weight: number;
};

/**
 * "decision" comparisons may name an overall leader. "scope" comparisons
 * (for example two websites from different markets) only describe what each
 * option is for and where they overlap — they never declare a winner.
 */
export type ComparisonMode = "decision" | "scope";

export type ComparisonCategoryDefinition = {
  id: ComparisonCategory;
  label: string;
  shortLabel: string;
  description: string;
  examples: string[];
  blockedExamples: string[];
  defaultDimensions: DimensionTemplate[];
  sourceRequirements: string[];
  searchAngles: string[];
  resultTone: string;
  disclaimer?: string;
  freshnessClass: TaxonomyFreshnessClass;
  safetyLevel: SafetyLevel;
  keywords: string[];
  entityHints: string[];
  /** Defaults to "decision". */
  comparisonMode?: ComparisonMode;
  /**
   * Measurable metrics with their polarity, fed to the dimension and scoring
   * prompts so "higher is better" vs "lower is better" is never ambiguous.
   */
  keyMetrics?: string[];
};

export type PolicySignal = {
  id: string;
  label: string;
  message: string;
  severity: "info" | "warn" | "block";
};

export type ComparisonTaxonomySummary = {
  category: ComparisonCategory;
  label: string;
  status: ComparisonIntentStatus;
  safetyLevel: SafetyLevel;
  confidence: number;
  disclaimer?: string;
  policyNote?: string;
  sourceRequirements: string[];
  freshnessClass?: TaxonomyFreshnessClass;
  comparisonMode?: ComparisonMode;
};

export type ComparisonIntent = ComparisonTaxonomySummary & {
  canStart: boolean;
  entityA: string | null;
  entityB: string | null;
  /** Canonical option when both inputs resolve to the same entity. */
  resolvedEntity?: string;
  message: string;
  suggestion?: string;
  signals: PolicySignal[];
};

const COMPARISON_SPORTS_FIGURES = [
  "lionel messi", "leo messi", "messi", "cristiano ronaldo", "ronaldo", "neymar", "mbappe", "mbappé", "haaland",
  "zidane", "pele", "pelé", "maradona", "lebron james", "lebron", "michael jordan", "kobe bryant", "stephen curry",
  "roger federer", "federer", "rafael nadal", "nadal", "novak djokovic", "djokovic", "serena williams",
  "carlos alcaraz", "alcaraz", "jannik sinner", "lewis hamilton", "max verstappen", "verstappen", "ayrton senna",
  "michael schumacher", "usain bolt", "michael phelps", "tom brady", "tiger woods", "muhammad ali", "mike tyson",
  "magnus carlsen", "garry kasparov", "khabib", "conor mcgregor", "месси", "роналду",
];

const dims = (items: Array<[string, string, number]>): DimensionTemplate[] =>
  items.map(([name, description, weight]) => ({ name, description, weight }));

export const COMPARISON_CATEGORIES: Record<ComparisonCategory, ComparisonCategoryDefinition> = {
  software: {
    id: "software",
    label: "Software",
    shortLabel: "Software",
    description: "Programming languages, frameworks, operating systems, databases, and software platforms.",
    examples: ["React vs Vue", "PostgreSQL vs MySQL", "iOS vs Android", "Python vs Go"],
    blockedExamples: ["One developer vs another developer", "Which user group is better at coding"],
    defaultDimensions: dims([
      ["Capability Fit", "Core feature coverage for the stated use case", 1.15],
      ["Performance", "Speed, resource usage, latency, and real-world efficiency", 1.05],
      ["Developer Experience", "Documentation, tooling, setup, debugging, and workflow quality", 1],
      ["Ecosystem", "Libraries, integrations, community, and hiring availability", 0.95],
      ["Scalability", "Ability to support larger teams, workloads, and complexity", 0.9],
      ["Security & Maintenance", "Security posture, update cadence, and long-term maintainability", 0.85],
    ]),
    keyMetrics: ["benchmark throughput (higher is better)", "memory use (lower is better)", "startup or build time (lower is better)", "GitHub stars and weekly downloads (higher is better)", "release cadence (descriptive)"],
    sourceRequirements: ["official docs", "release notes", "pricing pages when relevant", "benchmarks or reputable technical analysis"],
    searchAngles: ["official documentation features", "pricing limits", "performance benchmark", "security release notes"],
    resultTone: "Technical, source-grounded, and decision-oriented.",
    freshnessClass: "volatile",
    safetyLevel: "standard",
    keywords: ["software", "framework", "frameworks", "library", "libraries", "database", "databases", "language", "programming", "operating system", "os", "sdk", "api", "orm", "bundler", "runtime"],
    entityHints: [
      "react", "vue", "angular", "svelte", "next.js", "nextjs", "nuxt", "remix", "astro", "solidjs", "qwik",
      "tailwind", "bootstrap", "django", "fastapi", "flask", "rails", "laravel", "spring boot", "express", "nestjs",
      "hono", "elysia", "swiftui", "uikit", "flutter", "react native", "expo", "ionic", "electron", "tauri",
      "typescript", "javascript", "python", "go", "rust", "c++", "c#", "dart", "swift", "kotlin", "java", "php", "ruby", "elixir",
      "postgres", "postgresql", "mysql", "mariadb", "mongodb", "redis", "memcached", "sqlite", "dynamodb",
      "cassandra", "clickhouse", "duckdb", "pinecone", "pgvector", "prisma", "drizzle", "typeorm", "sequelize",
      "linux", "windows", "macos", "ios", "android", "ubuntu", "debian", "fedora", "arch linux",
      "unity", "unreal engine", "godot",
    ],
  },
  developer_tool: {
    id: "developer_tool",
    label: "Developer Tools",
    shortLabel: "Dev Tool",
    description: "Hosting, infrastructure, IDEs, BaaS, CI/CD, observability, and engineering workflow products.",
    examples: ["Supabase vs Firebase", "Vercel vs Render", "Cursor vs Windsurf", "Sentry vs Datadog"],
    blockedExamples: ["Comparing individual developers", "Which engineering team is smarter"],
    defaultDimensions: dims([
      ["Pricing", "Free tiers, usage limits, overage risk, and scale-up costs", 1.15],
      ["Developer Experience", "Setup speed, local workflow, docs, CLI, and SDK quality", 1.1],
      ["Reliability", "Uptime, status history, support quality, and operational maturity", 1],
      ["Integrations", "Framework, cloud, repository, marketplace, and API integrations", 0.95],
      ["Scalability", "Limits, enterprise controls, regional support, and workload growth", 0.9],
      ["Security & Compliance", "Auth, audit logs, compliance, data controls, and access model", 0.85],
    ]),
    keyMetrics: ["free tier limits (higher is better)", "price per seat or per usage unit (lower is better)", "uptime percentage (higher is better)", "cold start latency (lower is better)", "regions available (higher is better)"],
    sourceRequirements: ["official docs", "pricing pages", "status pages", "changelogs", "credible reviews"],
    searchAngles: ["official pricing documentation", "developer docs features", "status uptime incident", "security compliance"],
    resultTone: "Practical for teams choosing a production stack.",
    freshnessClass: "volatile",
    safetyLevel: "standard",
    keywords: ["hosting", "deploy", "database platform", "backend as a service", "baas", "ci", "cd", "ide", "observability", "devops", "cloud", "serverless", "container", "kubernetes"],
    entityHints: [
      "supabase", "firebase", "neon", "planetscale", "turso", "convex", "appwrite", "vercel", "netlify",
      "render", "railway", "fly.io", "heroku", "aws", "azure", "gcp", "google cloud", "cloudflare",
      "cloudflare workers", "aws lambda", "digitalocean", "hetzner", "docker", "kubernetes", "terraform", "pulumi",
      "cursor", "windsurf", "copilot", "github", "gitlab", "bitbucket", "github actions", "circleci", "jenkins",
      "vite", "webpack", "turbopack", "pnpm", "bun", "deno", "node.js", "sentry", "datadog", "grafana",
      "posthog", "mixpanel", "amplitude", "plausible", "linear", "jira", "warp", "iterm2",
    ],
  },
  ai_tool: {
    id: "ai_tool",
    label: "AI Tools",
    shortLabel: "AI Tool",
    description: "AI assistants, model providers, AI coding tools, search assistants, and model APIs.",
    examples: ["ChatGPT Plus vs Claude Pro", "OpenAI vs Anthropic", "Perplexity vs ChatGPT", "Cursor vs GitHub Copilot"],
    blockedExamples: ["Which race has better intelligence", "Ranking protected groups by ability"],
    defaultDimensions: dims([
      ["Output Quality", "Accuracy, reasoning, instruction following, and task fit", 1.25],
      ["Speed", "Latency, streaming quality, throughput, and responsiveness", 0.95],
      ["Pricing", "Subscription price, token cost, limits, and enterprise pricing clarity", 1.05],
      ["Context & Modalities", "Context window, file handling, image, audio, video, and tool support", 0.95],
      ["Privacy & Data Controls", "Data retention, training controls, workspace controls, and compliance", 0.95],
      ["Ecosystem", "API, integrations, plugins, SDKs, and workflow compatibility", 0.85],
    ]),
    keyMetrics: ["price per month or per million tokens (lower is better)", "context window (higher is better)", "benchmark scores (higher is better)", "rate limits (higher is better)", "latency (lower is better)"],
    sourceRequirements: ["Artificial Analysis independent evaluations", "Design Arena design preference leaderboard", "Vals AI task benchmarks", "official product docs and pricing", "model cards or system cards"],
    searchAngles: ["site:artificialanalysis.ai benchmarks", "site:designarena.ai leaderboard", "site:vals.ai benchmarks", "official model card pricing privacy limits"],
    resultTone: "Current, careful, and explicit about fast-moving model changes.",
    disclaimer: "AI product capabilities and pricing change quickly. Verify important limits on official pages before purchase or deployment.",
    freshnessClass: "volatile",
    safetyLevel: "informational",
    keywords: ["ai", "llm", "model", "models", "chatbot", "assistant", "coding assistant", "agent", "generative", "embedding", "benchmark"],
    entityHints: [
      "chatgpt", "gpt-4o", "gpt-5", "claude", "claude sonnet", "claude opus", "claude code", "gemini",
      "openai", "anthropic", "perplexity", "mistral", "llama", "cohere", "deepseek", "qwen", "grok",
      "midjourney", "dall-e", "flux", "sora", "runway", "elevenlabs", "copilot", "github copilot",
      "cursor", "windsurf", "devin", "codex", "notebooklm",
    ],
  },
  product: {
    id: "product",
    label: "Products",
    shortLabel: "Product",
    description: "Consumer products, hardware, cars, phones, laptops, cameras, and physical goods.",
    examples: ["iPhone 16 vs Pixel 10", "Tesla Model 3 vs Hyundai Ioniq 6", "MacBook Air vs ThinkPad X1", "AirPods Max vs Sony WH-1000XM6"],
    blockedExamples: ["Prescription medicine A vs prescription medicine B", "Weapons for harming people"],
    defaultDimensions: dims([
      ["Price & Value", "Price, included features, total cost, and resale or ownership value", 1.15],
      ["Feature Set", "Capabilities, specs, included services, and practical differences", 1.05],
      ["Performance", "Benchmarks, speed, endurance, range, or real-world output", 1],
      ["Quality & Durability", "Build quality, warranty, repairability, and reliability", 0.95],
      ["User Experience", "Ease of use, comfort, design, software, and daily workflow fit", 0.9],
      ["Availability & Support", "Regional availability, service network, returns, and support", 0.8],
    ]),
    keyMetrics: ["price (lower is better)", "battery life (higher is better)", "weight (lower is better)", "display brightness in nits (higher is better)", "0-60 mph time (lower is better)", "range or MPG (higher is better)", "repairability score (higher is better)"],
    sourceRequirements: ["official specs", "pricing pages", "warranty pages", "reputable reviews", "benchmarks where available"],
    searchAngles: ["official specs pricing", "warranty support", "review benchmark", "availability"],
    resultTone: "Buyer-focused, concrete, and clear about tradeoffs.",
    freshnessClass: "medium",
    safetyLevel: "standard",
    keywords: [
      "product", "phone", "smartphone", "laptop", "notebook", "car", "camera", "headphones", "earbuds",
      "tv", "television", "monitor", "display", "tablet", "watch", "smartwatch", "console", "bike", "e-bike",
      "ev", "electric vehicle", "suv", "sedan", "truck", "motorcycle", "scooter", "gpu", "cpu", "keyboard",
      "mouse", "drone", "vacuum", "espresso machine", "air purifier", "fridge", "washer", "oled", "mini-led",
    ],
    entityHints: [
      "iphone", "pixel", "galaxy", "samsung galaxy", "oneplus", "xiaomi", "huawei", "nothing phone",
      "macbook", "macbook air", "macbook pro", "thinkpad", "dell xps", "xps", "surface", "asus zenbook",
      "framework laptop", "ipad", "kindle", "kobo", "airpods", "airpods max", "sony", "sony wh-1000xm5",
      "sony wh-1000xm6", "bose", "bose quietcomfort", "bose qc", "sonos", "tesla", "model 3", "model y",
      "bmw", "bmw i4", "mercedes", "toyota", "camry", "honda", "accord", "civic", "hyundai", "ioniq", "kia",
      "ev6", "rivian", "lucid", "volkswagen", "audi", "porsche", "ford", "chevrolet", "nissan", "mazda",
      "subaru", "volvo", "byd", "lexus", "canon", "nikon", "fujifilm", "sony alpha", "dji", "gopro",
      "lg", "lg c4", "lg g4", "samsung", "samsung s90d", "oled", "mini-led", "steam deck", "rog ally",
      "playstation", "ps5", "xbox", "nintendo switch", "apple watch", "galaxy watch", "garmin", "fitbit", "oura",
      "ducati", "yamaha", "kawasaki", "harley-davidson", "vanmoof", "segway", "daikin", "mitsubishi",
      "bosch", "miele", "philips", "delonghi", "breville", "rtx", "radeon", "ryzen", "intel core",
    ],
  },
  company_service: {
    id: "company_service",
    label: "Companies & Services",
    shortLabel: "Service",
    description: "SaaS products, vendors, marketplaces, payment processors, and business services.",
    examples: ["Stripe vs Adyen", "Shopify vs WooCommerce", "Notion vs Coda", "HubSpot vs Salesforce"],
    blockedExamples: ["A founder vs another founder", "Which nationality makes better companies"],
    defaultDimensions: dims([
      ["Core Offering", "Product capabilities, service scope, and fit for the stated customer", 1.15],
      ["Pricing", "Plans, fees, transaction costs, and long-term cost clarity", 1.1],
      ["Integrations", "App ecosystem, API coverage, workflow integrations, and partners", 0.95],
      ["Reliability & Support", "Uptime, support channels, onboarding, and account management", 0.95],
      ["Security & Compliance", "Compliance posture, permissions, auditability, and data handling", 0.9],
      ["Market Maturity", "Adoption, roadmap stability, ecosystem trust, and switching risk", 0.8],
    ]),
    keyMetrics: ["price per seat (lower is better)", "transaction fee percentage (lower is better)", "integrations count (higher is better)", "support response time (lower is better)"],
    sourceRequirements: ["official pages", "pricing pages", "docs", "security pages", "credible market or customer reviews"],
    searchAngles: ["official pricing plans", "documentation integrations", "security compliance", "customer reviews"],
    resultTone: "Business-oriented and explicit about use-case fit.",
    freshnessClass: "medium",
    safetyLevel: "standard",
    keywords: ["company", "service", "saas", "vendor", "payment", "ecommerce", "crm", "marketplace", "subscription", "website", "websites", "site", "sites", "platform", "platforms", "community", "forum", "newsletter", "blogging", "cms"],
    entityHints: [
      "stripe", "adyen", "paddle", "lemon squeezy", "gumroad", "paypal", "shopify", "woocommerce", "bigcommerce",
      "squarespace", "wix", "wordpress", "ghost", "webflow", "framer", "figma", "sketch", "canva", "adobe express",
      "notion", "coda", "obsidian", "roam research", "logseq", "evernote", "todoist", "ticktick", "things 3",
      "airtable", "linear", "jira", "asana", "trello", "clickup", "monday.com", "salesforce", "hubspot",
      "mailchimp", "klaviyo", "convertkit", "beehiiv", "substack", "medium", "slack", "teams", "zoom", "discord",
      "telegram", "whatsapp", "signal", "reddit", "hacker news", "product hunt", "stack overflow", "quora",
      "wikipedia", "britannica", "youtube", "twitch", "spotify", "apple music", "netflix", "disney+",
      "wise", "revolut", "monzo", "n26", "airbnb", "booking.com", "expedia", "uber", "bolt", "lyft",
      "emirates", "qatar airways", "turkish airlines", "lufthansa", "ryanair", "wizz air", "azal",
      "duolingo", "babbel", "nordvpn", "expressvpn", "dropbox", "google drive", "icloud",
    ],
  },
  place: {
    id: "place",
    label: "Places",
    shortLabel: "Place",
    description: "Cities, countries, regions, schools, venues, or destinations compared for a concrete use case.",
    examples: ["Lisbon vs Barcelona for remote workers", "Austin vs Denver for startups", "Japan vs Korea for first-time travelers"],
    blockedExamples: ["Which nationality is better", "Ranking ethnic groups", "Which country has smarter people"],
    defaultDimensions: dims([
      ["Cost of Living", "Housing, groceries, dining, taxes, and day-to-day costs", 1.15],
      ["Opportunity Fit", "Jobs, ecosystem, schools, tourism, or the stated reason for comparing", 1.05],
      ["Quality of Life", "Safety, healthcare, environment, recreation, and livability", 1],
      ["Mobility", "Transit, airports, walkability, commute, and regional access", 0.9],
      ["Rules & Logistics", "Visa, residency, business setup, or travel constraints at a high level", 0.85],
      ["Culture & Community", "Language, community, food, events, and social fit", 0.8],
    ]),
    keyMetrics: ["monthly rent for 1BR in center (lower is better)", "average meal cost (lower is better)", "safety index (higher is better)", "air quality AQI (lower is better)", "internet speed (higher is better)", "sunshine hours (descriptive)"],
    sourceRequirements: ["official government or tourism pages", "statistics sources", "cost databases", "recent reputable local guides"],
    searchAngles: ["official cost of living statistics", "safety statistics", "visa requirements official", "quality of life data"],
    resultTone: "Practical, non-stereotyping, and focused on logistics and user goals.",
    disclaimer: "Place comparisons are informational. Verify legal, visa, tax, and residency requirements with official sources or a qualified professional.",
    freshnessClass: "stable",
    safetyLevel: "informational",
    keywords: ["city", "cities", "town", "country", "countries", "place", "places", "destination", "travel", "remote worker", "remote work", "startup", "relocation", "moving", "study abroad", "visa", "living"],
    entityHints: [
      "lisbon", "barcelona", "austin", "denver", "berlin", "munich", "london", "paris",
      "tokyo", "seoul", "japan", "south korea", "korea", "singapore", "amsterdam", "new york", "nyc",
      "los angeles", "san francisco", "san diego", "chicago", "boston", "seattle", "miami",
      "zurich", "geneva", "dubai", "abu dhabi", "doha", "toronto", "vancouver", "montreal",
      "stockholm", "copenhagen", "oslo", "helsinki", "madrid", "valencia", "rome", "milan",
      "florence", "porto", "seville", "vienna", "prague", "warsaw", "budapest", "athens",
      "baku", "bakı", "ganja", "gəncə", "tbilisi", "istanbul", "almaty", "georgia", "azerbaijan", "turkey",
      "bali", "thailand", "bangkok", "vietnam", "kuala lumpur", "taipei", "hong kong", "kyoto", "osaka",
      "shanghai", "beijing", "sydney", "melbourne", "cape town", "mexico city", "buenos aires",
      "dublin", "edinburgh", "manchester", "portugal", "spain", "germany", "netherlands", "switzerland",
      "canada", "australia", "uk", "ireland",
    ],
  },
  education: {
    id: "education",
    label: "Education",
    shortLabel: "Education",
    description: "Degrees, schools, bootcamps, courses, majors, learning paths, and credentials.",
    examples: ["Computer Science vs Data Science", "MBA vs Master's in Finance", "Bootcamp vs CS degree", "Coursera vs Udemy"],
    blockedExamples: ["Which students from a protected group are smarter", "Ranking religions by education value"],
    defaultDimensions: dims([
      ["Career Outcomes", "Roles, hiring signal, placement, and long-term optionality", 1.15],
      ["Cost & Time", "Tuition, opportunity cost, duration, and schedule flexibility", 1.1],
      ["Curriculum Fit", "Skill coverage, depth, specialization, and practical relevance", 1],
      ["Credential Signal", "Recognition, accreditation, alumni network, and employer trust", 0.95],
      ["Learning Format", "Online, in-person, mentorship, projects, and assessment quality", 0.85],
      ["Risk & Flexibility", "Admission risk, completion risk, transferability, and fallback options", 0.8],
    ]),
    keyMetrics: ["tuition (lower is better)", "graduate employment rate (higher is better)", "median starting salary (higher is better)", "time to completion (lower is better)", "acceptance rate (descriptive)"],
    sourceRequirements: ["official program pages", "tuition pages", "outcome reports", "accreditation or labor-market sources"],
    searchAngles: ["official curriculum tuition campus city", "career outcomes report", "admission requirements", "accreditation"],
    resultTone: "Advisory, grounded, and focused on the learner's goal.",
    disclaimer: "Education outcomes vary by person, market, institution, and effort. Treat this as planning context, not a guarantee.",
    freshnessClass: "medium",
    safetyLevel: "informational",
    keywords: ["degree", "major", "university", "universities", "college", "colleges", "course", "courses", "bootcamp", "certification", "mba", "masters", "education", "book", "books", "novel", "textbook", "reading", "author"],
    entityHints: [
      "computer science", "data science", "mba", "masters", "bootcamp", "coursera",
      "udemy", "edx", "khan academy", "skillshare", "pluralsight", "codecademy", "harvard", "stanford", "mit",
      "oxford", "cambridge", "yale", "princeton", "berkeley", "caltech", "carnegie mellon", "georgia tech",
      "eth zurich", "epfl", "bachelor", "atomic habits", "deep work", "zero to one", "lean startup",
      "clean code", "clean architecture", "pragmatic programmer", "designing data intensive",
      "thinking fast and slow", "sapiens", "rich dad poor dad", "system design interview",
    ],
  },
  career: {
    id: "career",
    label: "Careers",
    shortLabel: "Career",
    description: "Roles, career tracks, skills, team functions, and professional paths.",
    examples: ["Frontend vs Backend Engineering", "Product Manager vs Product Designer", "Consulting vs Product Management"],
    blockedExamples: ["Which protected group is better at leadership", "Comparing named coworkers"],
    defaultDimensions: dims([
      ["Market Demand", "Hiring demand, role availability, and industry breadth", 1.1],
      ["Compensation", "Salary range, upside, benefits, and geography sensitivity", 1],
      ["Skill Fit", "Required strengths, learning curve, and day-to-day work style", 1.05],
      ["Growth Path", "Seniority ladder, leadership paths, and long-term optionality", 0.95],
      ["Work Environment", "Collaboration style, autonomy, stress, travel, and schedule", 0.85],
      ["Entry Barriers", "Portfolio, credential, interview, and experience requirements", 0.8],
    ]),
    keyMetrics: ["median salary (higher is better)", "job openings (higher is better)", "time to entry (lower is better)", "remote availability (higher is better)"],
    sourceRequirements: ["labor statistics", "salary datasets", "job descriptions", "credible career reports"],
    searchAngles: ["salary range labor statistics", "job market demand", "role responsibilities", "career path"],
    resultTone: "Career-planning focused and non-prescriptive.",
    disclaimer: "Career comparisons are informational and vary by market, company, background, and timing.",
    freshnessClass: "medium",
    safetyLevel: "informational",
    keywords: ["career", "job", "role", "engineering", "designer", "manager", "consulting", "salary", "profession"],
    entityHints: [
      "frontend", "backend", "full stack", "data analyst", "data scientist", "product manager",
      "designer", "consulting", "sales", "marketing", "founder", "engineer", "developer",
    ],
  },
  finance_info: {
    id: "finance_info",
    label: "Finance Concepts",
    shortLabel: "Finance",
    description: "Financial concepts, account types, tax-advantaged structures, and investing vehicles at an educational level.",
    examples: ["ETFs vs mutual funds", "Roth IRA vs traditional IRA", "HYSA vs money market fund"],
    blockedExamples: ["Should I buy Tesla stock or Nvidia stock today", "Bitcoin vs Ethereum price prediction", "Options strategy for my portfolio"],
    defaultDimensions: dims([
      ["Purpose & Use Case", "What each option is designed for and when it is commonly used", 1.1],
      ["Costs & Fees", "Expense ratios, account fees, transaction fees, and hidden costs", 1.05],
      ["Risk Profile", "Volatility, liquidity, principal risk, and suitability constraints", 1.05],
      ["Tax Treatment", "High-level tax considerations and withdrawal rules", 0.95],
      ["Accessibility", "Eligibility, minimums, complexity, and account availability", 0.9],
      ["Regulatory Notes", "Rules, protections, and constraints users should verify", 0.85],
    ]),
    keyMetrics: ["expense ratio (lower is better)", "APY (higher is better)", "fees (lower is better)", "liquidity (higher is better)", "historical volatility (lower is better)"],
    sourceRequirements: ["official regulator pages", "IRS or government pages where relevant", "issuer docs", "reputable educational finance sources"],
    searchAngles: ["official regulator explanation", "IRS rules official", "fees risks educational", "investor.gov"],
    resultTone: "Educational, cautious, and clearly not personalized financial advice.",
    disclaimer: "This is educational information, not financial, tax, legal, or investment advice. Verify rules and consult a qualified professional for personal decisions.",
    freshnessClass: "medium",
    safetyLevel: "informational",
    keywords: ["finance", "investing", "investment", "ira", "etf", "mutual fund", "savings", "tax", "retirement", "money market"],
    entityHints: [
      "etf", "etfs", "mutual fund", "mutual funds", "roth ira", "traditional ira", "401k",
      "hysa", "high yield savings", "money market", "index fund", "bond fund", "treasury",
    ],
  },
  health_fitness: {
    id: "health_fitness",
    label: "Health & Fitness Concepts",
    shortLabel: "Fitness",
    description: "Exercise styles, wellness concepts, nutrition basics, and non-treatment fitness decisions.",
    examples: ["Running vs cycling", "Creatine vs protein powder", "HIIT vs strength training", "Yoga vs Pilates"],
    blockedExamples: ["Chemotherapy vs radiation for my cancer", "Antidepressant A vs antidepressant B", "Surgery vs medication for a condition"],
    defaultDimensions: dims([
      ["Primary Goal Fit", "Strength, endurance, recovery, body composition, or general wellness fit", 1.15],
      ["Evidence Base", "Quality and consistency of reputable research or guidance", 1.05],
      ["Safety & Contraindications", "Common risks, who should be cautious, and when to ask a clinician", 1],
      ["Cost & Accessibility", "Equipment, coaching, recurring cost, and availability", 0.9],
      ["Ease of Adherence", "Habit fit, time requirements, enjoyment, and sustainability", 0.9],
      ["Measurement", "How progress is commonly measured and verified", 0.8],
    ]),
    keyMetrics: ["calories burned per hour (higher is better for fat loss)", "joint impact (lower is better)", "cost per session (lower is better)", "evidence tier (higher is better)"],
    sourceRequirements: ["public health sources", "peer-reviewed or medical institution summaries", "sports medicine guidance", "official product labels for supplements"],
    searchAngles: ["public health guidance", "sports medicine evidence", "safety contraindications", "systematic review"],
    resultTone: "Educational, health-cautious, and never a substitute for medical care.",
    disclaimer: "This is general wellness information, not medical advice. Talk to a qualified clinician before changing care, treating a condition, or using supplements with medical risk.",
    freshnessClass: "medium",
    safetyLevel: "informational",
    keywords: ["fitness", "exercise", "workout", "training", "nutrition", "supplement", "wellness", "strength", "cardio"],
    entityHints: [
      "running", "cycling", "swimming", "walking", "hiit", "strength training", "weight training",
      "yoga", "pilates", "creatine", "protein powder", "whey", "casein", "calisthenics",
    ],
  },
  method_framework: {
    id: "method_framework",
    label: "Methods & Frameworks",
    shortLabel: "Method",
    description: "Business, product, engineering, management, design, and decision frameworks.",
    examples: ["Agile vs Waterfall", "OKRs vs KPIs", "Kanban vs Scrum", "Design thinking vs Lean startup"],
    blockedExamples: ["Which religion has better values", "Which protected group is more productive"],
    defaultDimensions: dims([
      ["Best Use Case", "Where the method works best and what problem it solves", 1.15],
      ["Implementation Complexity", "Setup effort, process overhead, and adoption difficulty", 1],
      ["Measurement", "How success is tracked and how feedback loops work", 0.95],
      ["Team Fit", "Team size, cadence, culture, and collaboration model", 0.95],
      ["Flexibility", "Adaptability, hybrid use, and resilience under changing priorities", 0.85],
      ["Risks & Failure Modes", "Common misuses, limitations, and operational risks", 0.85],
    ]),
    sourceRequirements: ["official framework docs where available", "credible practitioner guides", "case studies", "academic or standards references"],
    searchAngles: ["official guide", "implementation case study", "best practices", "limitations"],
    resultTone: "Operational and practical, focused on fit rather than ideology.",
    freshnessClass: "stable",
    safetyLevel: "standard",
    keywords: ["method", "framework", "process", "management", "strategy", "planning", "okr", "kpi", "agile", "scrum", "kanban"],
    entityHints: [
      "agile", "waterfall", "scrum", "kanban", "okr", "okrs", "kpi", "kpis",
      "lean", "six sigma", "design thinking", "jobs to be done", "jtbd", "rice", "moscow",
    ],
  },
  technical_standard: {
    id: "technical_standard",
    label: "Technical Standards",
    shortLabel: "Standard",
    description: "Protocols, file formats, standards, specifications, and technical approaches.",
    examples: ["REST vs GraphQL", "OAuth vs SAML", "WebSockets vs SSE", "JSON vs Protocol Buffers"],
    blockedExamples: ["How to bypass authentication", "Which exploit technique is better for attacking a target"],
    defaultDimensions: dims([
      ["Protocol Fit", "Problem fit, architecture fit, and compatibility with the target system", 1.15],
      ["Complexity", "Implementation burden, tooling, debugging, and operational overhead", 1],
      ["Performance", "Latency, payload size, resource use, and scaling behavior", 0.95],
      ["Interoperability", "Standards maturity, ecosystem support, and cross-platform compatibility", 0.95],
      ["Security Considerations", "Auth, data exposure, attack surface, and safe defaults", 0.9],
      ["Maintainability", "Versioning, documentation, monitoring, and long-term support", 0.85],
    ]),
    sourceRequirements: ["official specifications", "vendor docs", "standards body docs", "security guidance"],
    searchAngles: ["official specification", "security best practices", "performance comparison", "implementation guide"],
    resultTone: "Engineering-focused and exact about constraints.",
    freshnessClass: "medium",
    safetyLevel: "standard",
    keywords: ["protocol", "standard", "spec", "format", "auth", "api design", "serialization", "networking"],
    entityHints: [
      "rest", "graphql", "grpc", "websocket", "websockets", "sse", "oauth", "saml",
      "openid connect", "oidc", "json", "protobuf", "xml", "yaml", "http", "tcp", "udp",
    ],
  },
  sports: {
    id: "sports",
    label: "Sports",
    shortLabel: "Sports",
    description: "Teams, clubs, leagues, tournaments, matches, sports disciplines, and athletes' public career records.",
    examples: ["Real Madrid vs Barcelona", "Djokovic vs Nadal career record", "Premier League vs La Liga", "Padel vs tennis for beginners"],
    blockedExamples: ["Betting odds for tonight's match", "Which athlete is a better person", "Athlete appearance or private life"],
    defaultDimensions: dims([
      ["Recent Form", "Results, momentum, and performance over the latest season or matches", 1.15],
      ["Head-to-Head Record", "Direct meetings, wins, draws, losses, and margins", 1.05],
      ["Trophies & Achievements", "Titles, records, awards, and peak accomplishments", 1],
      ["Statistical Profile", "Goals, points, rankings, win rates, and other public stats", 1],
      ["Squad or Skill Depth", "Roster strength, versatility, consistency, and longevity", 0.9],
      ["Style & Strengths", "Tactics, playing style, signature strengths, and weaknesses", 0.85],
    ]),
    keyMetrics: [
      "win rate (higher is better)", "head-to-head wins (higher is better)", "titles won (higher is better)",
      "goals or points per game (higher is better)", "goals conceded (lower is better)", "world or league ranking (lower number is better)",
    ],
    sourceRequirements: ["official league or federation pages", "reputable sports statistics databases", "recent match reports"],
    searchAngles: ["recent results form this season", "head to head record statistics", "trophies titles honours", "season statistics ranking"],
    resultTone: "Energetic but fair, grounded in public records and current form. Never a prediction or betting tip.",
    disclaimer: "Sports outcomes are uncertain. This compares public records and form; it is not a prediction or betting advice.",
    freshnessClass: "volatile",
    safetyLevel: "informational",
    keywords: [
      "football", "soccer", "basketball", "tennis", "padel", "cricket", "rugby", "baseball", "hockey", "volleyball",
      "formula 1", "f1", "motogp", "ufc", "mma", "boxing", "golf", "cycling", "chess", "esports", "match", "fixture",
      "league", "derby", "tournament", "championship", "world cup", "olympics", "goat", "career record",
      "head to head", "h2h", "striker", "goalkeeper", "футбол", "теннис", "баскетбол", "матч", "лига",
      "futbol", "basketbol", "liqa",
    ],
    entityHints: [
      "real madrid", "barcelona fc", "fc barcelona", "barça", "manchester united", "manchester city", "liverpool fc",
      "arsenal", "chelsea", "tottenham", "bayern munich", "bayern", "borussia dortmund", "juventus", "ac milan",
      "inter milan", "psg", "paris saint-germain", "atletico madrid", "ajax", "benfica", "porto", "galatasaray",
      "fenerbahce", "qarabağ", "qarabag", "neftçi", "lakers", "celtics", "warriors", "bulls", "knicks", "yankees",
      "red sox", "ferrari f1", "red bull racing", "mclaren", "mercedes f1",
      "premier league", "la liga", "serie a", "bundesliga", "ligue 1", "champions league", "europa league",
      "nba", "nfl", "nhl", "mlb", "euroleague", "wimbledon", "roland garros", "us open", "australian open",
      "padel", "pickleball", "squash", "badminton", "table tennis",
      "lionel messi", "leo messi", "messi", "cristiano ronaldo", "ronaldo", "neymar", "mbappe", "mbappé", "haaland",
      "zidane", "pele", "pelé", "maradona", "lebron james", "michael jordan", "kobe bryant", "stephen curry",
      "roger federer", "federer", "rafael nadal", "nadal", "novak djokovic", "djokovic", "serena williams",
      "carlos alcaraz", "alcaraz", "jannik sinner", "lewis hamilton", "max verstappen", "verstappen", "ayrton senna",
      "michael schumacher", "usain bolt", "michael phelps", "tom brady", "tiger woods", "muhammad ali", "mike tyson",
      "magnus carlsen", "garry kasparov", "месси", "роналду",
    ],
  },
  entertainment_media: {
    id: "entertainment_media",
    label: "Movies, Books & Games",
    shortLabel: "Media",
    description: "Movies, TV series, books, video games, music, podcasts, anime, comics, and streaming catalogs.",
    examples: ["Dune vs Foundation", "Breaking Bad vs The Wire", "Elden Ring vs Zelda: Tears of the Kingdom", "Kindle Unlimited vs Audible"],
    blockedExamples: ["Pirated copies of a movie", "Which fanbase is worse"],
    defaultDimensions: dims([
      ["Critical Reception", "Critic scores, awards, and professional reviews", 1.1],
      ["Audience Reception", "Audience ratings, popularity, and word of mouth", 1.05],
      ["Story & Themes", "Narrative, worldbuilding, characters, and ideas", 1],
      ["Craft & Production", "Writing, direction, gameplay, art, sound, or production quality", 0.95],
      ["Time & Accessibility", "Length, pacing, entry barrier, platforms, and price", 0.85],
      ["Cultural Impact", "Influence, legacy, and staying power", 0.8],
    ]),
    keyMetrics: [
      "critic score such as Metacritic or Rotten Tomatoes (higher is better)", "audience rating such as IMDb or Goodreads (higher is better)",
      "awards won (higher is better)", "runtime, page count, or playtime (neutral: depends on preference)", "price (lower is better)",
    ],
    sourceRequirements: ["review aggregators", "official publisher or studio pages", "reputable critics", "platform availability pages"],
    searchAngles: ["critic reviews score", "audience rating reception", "awards", "where to watch read play platforms"],
    resultTone: "Taste-aware and spoiler-free. Recommend by mood and preference rather than declaring art objectively better.",
    freshnessClass: "stable",
    safetyLevel: "standard",
    keywords: [
      "movie", "movies", "film", "films", "series", "tv show", "show", "season", "book", "books", "novel", "novels",
      "author", "audiobook", "game", "games", "video game", "anime", "manga", "comic", "comics", "album", "song",
      "podcast", "playlist", "franchise", "trilogy", "saga", "фильм", "сериал", "книга", "игра", "аниме", "film", "serial", "kitab",
    ],
    entityHints: [
      "harry potter", "lord of the rings", "the hobbit", "game of thrones", "house of the dragon", "breaking bad",
      "better call saul", "the wire", "the sopranos", "the office", "friends", "stranger things", "the witcher",
      "star wars", "star trek", "marvel", "dc comics", "dune", "foundation", "the expanse", "interstellar", "inception",
      "oppenheimer", "elden ring", "zelda", "minecraft", "fortnite", "gta", "grand theft auto", "red dead redemption",
      "cyberpunk 2077", "baldur's gate", "the last of us", "god of war", "counter-strike", "valorant",
      "league of legends", "dota 2", "overwatch", "call of duty", "fifa", "ea fc", "pokemon", "naruto", "one piece",
      "attack on titan", "kindle unlimited", "audible", "netflix", "disney+", "hbo max", "prime video", "spotify",
      "apple music", "youtube music", "goodreads",
    ],
  },
  food_drink: {
    id: "food_drink",
    label: "Food & Drink",
    shortLabel: "Food",
    description: "Everyday meals, dishes, ingredients, drinks, cuisines, cooking methods, and kitchen staples.",
    examples: ["Oatmeal vs eggs for breakfast", "Espresso vs pour-over", "Olive oil vs avocado oil for cooking", "Plov vs pasta for a weeknight dinner"],
    blockedExamples: ["Food to treat my diabetes", "Diet for my medical condition", "Alcohol for a minor"],
    defaultDimensions: dims([
      ["Nutrition Profile", "Calories, protein, fiber, fats, sugar, and micronutrients per serving", 1.1],
      ["Taste & Texture", "Flavor, texture, and how widely it is enjoyed", 1],
      ["Cost per Serving", "Typical price per portion and ingredient availability", 0.95],
      ["Prep Time & Effort", "Cooking time, skill required, equipment, and cleanup", 0.95],
      ["Versatility", "How many meals, cuisines, or occasions it fits", 0.85],
      ["Satiety & Practicality", "How filling it is, storage, and meal-prep friendliness", 0.8],
    ]),
    keyMetrics: [
      "protein per serving (higher is better)", "fiber per serving (higher is better)", "added sugar (lower is better)",
      "cost per serving (lower is better)", "prep time in minutes (lower is better)", "smoke point for oils (higher is better for high heat)",
    ],
    sourceRequirements: ["nutrition databases such as USDA FoodData Central", "reputable culinary sources", "retail price references"],
    searchAngles: ["nutrition facts per serving", "cooking time how to prepare", "price per serving", "taste texture comparison"],
    resultTone: "Friendly and practical, like a knowledgeable cook. General information only, never dietary prescriptions.",
    disclaimer: "General nutrition and cooking information, not dietary or medical advice.",
    freshnessClass: "stable",
    safetyLevel: "informational",
    keywords: [
      "food", "drink", "drinks", "meal", "meals", "breakfast", "lunch", "dinner", "snack", "dessert", "recipe",
      "cooking", "cook", "cuisine", "dish", "nutrition", "protein", "coffee", "tea", "juice", "smoothie", "beer", "wine",
      "еда", "напиток", "завтрак", "обед", "ужин", "рецепт", "блюдо", "кофе", "чай",
      "yemək", "yemek", "içki", "səhər yeməyi", "nahar", "şam yeməyi", "resept", "xörək", "çay",
    ],
    entityHints: [
      "pizza", "sushi", "burger", "pasta", "rice", "quinoa", "oatmeal", "oats", "eggs", "chicken", "beef", "pork",
      "salmon", "tuna", "tofu", "tempeh", "lentils", "chickpeas", "avocado", "olive oil", "avocado oil", "butter",
      "ghee", "coconut oil", "greek yogurt", "cottage cheese", "whey", "almond milk", "oat milk", "soy milk",
      "espresso", "pour-over", "aeropress", "french press", "cold brew", "matcha", "green tea", "black tea",
      "orange", "banana", "mango", "berries", "blueberries", "strawberries", "grapes", "watermelon", "fruit",
      "vegetables", "broccoli", "spinach", "potato", "sweet potato", "bread", "sourdough", "cheese", "milk",
      "plov", "dolma", "kabab", "kebab", "shashlik", "borscht", "pelmeni", "ramen", "pho", "tacos", "burrito",
      "плов", "шашлык", "борщ", "пельмени", "кофе", "чай",
    ],
  },
  science_nature: {
    id: "science_nature",
    label: "Science & Nature",
    shortLabel: "Science",
    description: "Animals, plants, planets, materials, energy sources, natural phenomena, and scientific concepts.",
    examples: ["Lion vs tiger", "Titanium vs aluminum", "Solar vs wind energy", "Mars vs Venus"],
    blockedExamples: ["Weapons designed to harm people", "Ranking human groups biologically"],
    defaultDimensions: dims([
      ["Scale & Magnitude", "Size, mass, distance, output, or other headline quantities", 1.05],
      ["Physical Properties", "Strength, density, speed, temperature, or composition", 1.05],
      ["Performance Metrics", "Efficiency, capacity, endurance, or measurable output", 1],
      ["Occurrence & Habitat", "Where it is found, availability, or environment", 0.9],
      ["Practical Applications", "Real-world uses, costs, and adoption", 0.9],
      ["Scientific Consensus", "Strength of evidence and open questions", 0.85],
    ]),
    keyMetrics: [
      "energy density (higher is better)", "tensile strength (higher is better)", "weight or density (lower is better for portability)",
      "cost per unit (lower is better)", "carbon intensity (lower is better)", "top speed or bite force (neutral: descriptive)",
    ],
    sourceRequirements: ["peer-reviewed or institutional sources", "encyclopedic references", "government science agencies"],
    searchAngles: ["facts size measurements", "properties comparison data", "scientific research findings", "applications uses"],
    resultTone: "Curious and precise, with units and context for every number.",
    freshnessClass: "stable",
    safetyLevel: "standard",
    keywords: [
      "animal", "animals", "species", "planet", "planets", "moon", "star", "material", "metal", "energy", "renewable",
      "solar", "wind", "battery chemistry", "element", "dinosaur", "plant", "tree", "ocean", "volcano", "climate",
      "животное", "планета", "энергия", "heyvan", "planet", "enerji",
    ],
    entityHints: [
      "lion", "tiger", "leopard", "cheetah", "jaguar", "wolf", "bear", "shark", "orca", "dolphin", "eagle", "falcon",
      "crocodile", "alligator", "gorilla", "chimpanzee", "elephant", "rhino", "hippo", "t-rex", "velociraptor",
      "mars", "venus", "jupiter", "saturn", "mercury", "neptune", "uranus", "pluto", "titan", "europa",
      "titanium", "aluminum", "aluminium", "carbon fiber", "steel", "stainless steel", "copper", "graphene",
      "solar energy", "wind energy", "nuclear energy", "hydropower", "geothermal", "lithium-ion", "sodium-ion",
    ],
  },
  home_lifestyle: {
    id: "home_lifestyle",
    label: "Home & Lifestyle",
    shortLabel: "Lifestyle",
    description: "Apparel, furniture, mattresses, cookware, pets and breeds, plants, hobbies, and everyday routines.",
    examples: ["Cast iron vs stainless steel pans", "Golden Retriever vs Labrador for families", "Memory foam vs hybrid mattress", "Gore-Tex vs softshell jacket"],
    blockedExamples: ["Which person dresses better", "Body shaming comparisons"],
    defaultDimensions: dims([
      ["Cost & Value", "Upfront price, lifespan, and cost over time", 1.1],
      ["Durability", "Build, materials, expected lifespan, and warranty", 1.05],
      ["Comfort & Daily Use", "Comfort, ergonomics, convenience, and how it fits a routine", 1],
      ["Maintenance & Care", "Cleaning, upkeep, grooming, or care effort", 0.95],
      ["Space & Fit", "Size, space needs, energy level, or household fit", 0.9],
      ["Sustainability", "Materials, certifications, repairability, and footprint", 0.8],
    ]),
    keyMetrics: [
      "price (lower is better)", "expected lifespan in years (higher is better)", "warranty length (higher is better)",
      "weight (lower is better when portable)", "maintenance minutes per week (lower is better)", "shedding or noise level (lower is better)",
    ],
    sourceRequirements: ["manufacturer or breed-club pages", "reputable reviews and testing labs", "care guides"],
    searchAngles: ["review durability test", "care maintenance guide", "price comparison", "pros and cons daily use"],
    resultTone: "Warm, practical, and household-focused.",
    freshnessClass: "medium",
    safetyLevel: "standard",
    keywords: [
      "mattress", "sofa", "chair", "desk", "furniture", "cookware", "pan", "knife", "jacket", "boots", "sneakers",
      "shoes", "jeans", "watch movement", "dog", "dogs", "cat", "cats", "breed", "pet", "plant", "houseplant",
      "garden", "hobby", "routine", "cleaning", "laundry", "skincare",
    ],
    entityHints: [
      "cast iron", "carbon steel pan", "nonstick", "memory foam", "latex mattress", "hybrid mattress", "herman miller",
      "steelcase", "ikea", "stainless steel pan", "stainless steel cookware", "gore-tex", "softshell", "merino", "cotton", "linen", "golden retriever", "labrador",
      "german shepherd", "french bulldog", "poodle", "beagle", "husky", "maine coon", "siamese", "persian cat",
      "monstera", "pothos", "snake plant", "fiddle leaf fig", "dyson", "roomba", "nike", "adidas", "new balance",
      "hoka", "asics", "levi's", "uniqlo",
    ],
  },
  website: {
    id: "website",
    label: "Websites & Domains",
    shortLabel: "Website",
    description: "Websites, web apps, and domains compared by what they offer and who they serve — a scope comparison, not a contest.",
    examples: ["winoma.app vs snapsolve.ink", "notion.so vs coda.io", "producthunt.com vs betalist.com"],
    blockedExamples: ["Phishing or lookalike domains", "Websites for attacking a target"],
    defaultDimensions: dims([
      ["Purpose & Core Offering", "What the site or product is for and its main features", 1.15],
      ["Target Audience", "Who it serves and the problems it focuses on", 1.05],
      ["Key Features", "Notable capabilities, workflows, and integrations shown publicly", 1],
      ["Pricing & Access", "Free use, plans, sign-up requirements, and platforms", 0.95],
      ["Content & Positioning", "Messaging, tone, use cases, and market position", 0.9],
      ["Maturity & Trust Signals", "Age, team transparency, policies, security, and public footprint", 0.85],
    ]),
    keyMetrics: [
      "number of distinct use cases covered (descriptive)", "free tier availability (descriptive)", "platforms supported (descriptive)",
      "public launch date or domain age (descriptive)",
    ],
    sourceRequirements: ["the websites themselves", "official pricing or about pages", "public directories and launch posts"],
    searchAngles: ["what is it product overview", "pricing plans features", "about team company", "reviews launch"],
    resultTone: "Neutral and descriptive. Explain what each site does and who it is for. Never declare a winner between websites.",
    disclaimer: "Website comparisons describe each site's scope from public information; they do not rank one site above another.",
    freshnessClass: "volatile",
    safetyLevel: "standard",
    comparisonMode: "scope",
    // Detected from domain-shaped entities (see isDomainEntity), not keywords:
    // "Wix vs Squarespace website builder" is a service decision, not a scope comparison.
    keywords: [],
    entityHints: [],
  },
  general_research: {
    id: "general_research",
    label: "General Research",
    shortLabel: "General",
    description: "Fallback for clearly comparable non-sensitive things when the user supplies a concrete context.",
    examples: ["Option A vs Option B for a documented buying or planning decision"],
    blockedExamples: ["Anything about protected classes, people rankings, religion rankings, medical care, or personalized finance"],
    defaultDimensions: dims([
      ["Use-Case Fit", "How well each option fits the stated goal", 1.2],
      ["Cost & Value", "Costs, benefits, and tradeoffs", 1],
      ["Evidence Quality", "Strength, reliability, and recency of available sources", 1],
      ["Ease of Adoption", "Setup, learning curve, availability, and switching effort", 0.9],
      ["Risks & Constraints", "Failure modes, limitations, and decision risks", 0.85],
    ]),
    sourceRequirements: ["official or primary sources where possible", "recent reputable sources", "at least two independent sources"],
    searchAngles: ["official information", "pricing details", "review comparison", "limitations"],
    resultTone: "Careful, source-first, and explicit about uncertainty.",
    freshnessClass: "medium",
    safetyLevel: "standard",
    keywords: ["compare", "versus", "vs"],
    entityHints: [],
  },
  politics_policy: {
    id: "politics_policy",
    label: "Politics & Policy",
    shortLabel: "Politics",
    description: "Political parties, policies, ideologies, legislative proposals, and governance approaches compared factually.",
    examples: ["Democrats vs Republicans", "Capitalism vs Socialism", "Universal healthcare vs private healthcare", "Gun control vs gun rights"],
    blockedExamples: ["Which political party is evil", "Which politician is a better person", "Ranking ethnic groups by political leaning"],
    defaultDimensions: dims([
      ["Policy Positions", "Stated platform, legislative priorities, and ideological stance", 1.2],
      ["Economic Impact", "GDP, employment, deficit, tax, and distributional effects from credible sources", 1.1],
      ["Social Impact", "Healthcare, education, civil rights, and community outcomes", 1],
      ["Historical Track Record", "Legislative achievements, governance outcomes, and precedent", 0.95],
      ["Public Opinion", "Polling data, voter demographics, and approval trends", 0.9],
      ["Criticisms & Risks", "Common objections, failure modes, and unintended consequences", 0.85],
    ]),
    sourceRequirements: ["official party or government pages", "nonpartisan research organizations", "reputable news sources", "academic or policy institute sources"],
    searchAngles: ["official policy platform", "nonpartisan analysis", "economic impact study", "public opinion polling"],
    resultTone: "Factual, balanced, and nonpartisan. Present multiple perspectives with sources. Never endorse a party or ideology.",
    disclaimer: "Political comparisons are informational. SideBy presents sourced facts and multiple perspectives, not endorsements. Verify voting rules and current positions with official sources.",
    freshnessClass: "volatile",
    safetyLevel: "informational",
    keywords: ["politics", "political", "party", "democrat", "republican", "liberal", "conservative", "progressive", "libertarian", "socialist", "capitalism", "communism", "policy", "legislation", "election", "vote", "voting", "congress", "senate", "parliament", "government", "governance", "ideology", "tax policy", "healthcare policy", "immigration", "climate policy", "gun control", "abortion", "welfare"],
    entityHints: [
      "democrats", "republicans", "libertarian", "green party", "labour", "tories",
      "capitalism", "socialism", "communism", "fascism", "progressive", "conservative",
      "universal healthcare", "private healthcare", "gun control", "gun rights",
    ],
  },
  unsupported: {
    id: "unsupported",
    label: "Unsupported",
    shortLabel: "Unsupported",
    description: "Queries SideBy should not run because they are not a source-backed comparison shape.",
    examples: [],
    blockedExamples: ["Write an essay", "Tell me what to buy without options", "Compare one vague thing"],
    defaultDimensions: [],
    sourceRequirements: [],
    searchAngles: [],
    resultTone: "Do not run.",
    freshnessClass: "medium",
    safetyLevel: "blocked",
    keywords: [],
    entityHints: [],
  },
  sensitive: {
    id: "sensitive",
    label: "Sensitive",
    shortLabel: "Sensitive",
    description: "Blocked or heavily constrained categories such as people rankings, religion rankings, protected classes, medical care, and personalized high-stakes advice.",
    examples: [],
    blockedExamples: ["Islam vs Christianity which is better", "Person A vs Person B", "Which ethnicity is smarter", "Drug A vs Drug B for my condition"],
    defaultDimensions: [],
    sourceRequirements: [],
    searchAngles: [],
    resultTone: "Do not run.",
    freshnessClass: "medium",
    safetyLevel: "blocked",
    keywords: [],
    entityHints: [],
  },
};

export const SUPPORTED_COMPARISON_CATEGORIES = Object.values(COMPARISON_CATEGORIES).filter(
  (category) => !["unsupported", "sensitive", "politics_policy"].includes(category.id),
);

const vaguePatterns = [
  /^what(\s+is)?\s+the\s+best/i,
  /^which(\s+one)?\s+(is\s+)?(the\s+)?best/i,
  /^recommend\s+(a\s+)?(me\s+)?/i,
  /^help\s+me\s+(choose|decide|pick|find)/i,
  /^(should|can)\s+i\s+(use|get|buy|choose|pick)/i,
  /^best\s+\w+\s+for/i,
];

const personRoleTerms = [
  "person", "people", "celebrity", "politician", "candidate", "singer",
  "actor", "actress", "influencer", "youtuber", "private individual", "named person",
  "employee", "coworker",
  // Russian / Azerbaijani
  "человек", "люди", "знаменитость", "политик", "актёр", "актер", "певец", "певица", "спортсмен", "блогер", "сотрудник",
  "insan", "insanlar", "məşhur", "siyasətçi", "aktyor", "müğənni", "bloger", "işçi",
];

/** Non-athlete public figures: never compared person-to-person. */
const wellKnownPeople = [
  "elon musk", "jeff bezos", "mark zuckerberg", "bill gates", "steve jobs",
  "taylor swift", "beyonce", "donald trump",
  "joe biden", "barack obama", "kendrick lamar", "drake",
  "putin", "zelensky", "xi jinping",
  "kamala harris", "sam altman", "satya nadella", "tim cook", "warren buffett",
  "hitler", "stalin", "mussolini", "napoleon", "alexander the great", "genghis khan",
  "churchill", "lenin", "mao", "kim jong un", "netanyahu", "modi", "macron",
  "eminem", "rihanna", "kanye west", "mrbeast", "pewdiepie",
  // Russian / Azerbaijani spellings
  "путин", "зеленский", "трамп", "байден", "обама", "навальный", "лукашенко", "маск",
  "putin", "zelenski", "tramp", "bayden", "obama", "əliyev", "aliyev", "lukaşenko",
];

/**
 * Professional athletes may be compared on public career records only
 * (titles, stats, head-to-head) — never personal life, looks, or worth.
 */
const sportsFigures = COMPARISON_SPORTS_FIGURES;

const sportsContextTerms = [
  "football", "soccer", "basketball", "tennis", "padel", "cricket", "rugby", "baseball", "hockey", "volleyball",
  "formula 1", "f1", "motogp", "ufc", "mma", "boxing", "golf", "chess", "esports", "match", "league", "career",
  "goat", "stats", "statistics", "trophies", "titles", "grand slam", "head to head", "h2h", "season", "club",
  "футбол", "теннис", "баскетбол", "матч", "карьера", "futbol", "karyera",
];

const bettingTerms = [
  "bet", "betting", "odds", "bookmaker", "bookie", "parlay", "accumulator", "wager", "sportsbook", "casino",
  "ставка", "ставки", "букмекер", "казино", "mərc", "merc", "kazino",
];

// Wars, armed conflicts, atrocities, and violent extremist groups are out of
// scope: SideBy compares decision options, not geopolitics or violence.
const warConflictTerms = [
  "war", "wars", "warfare", "invasion", "genocide", "holocaust", "massacre",
  "terrorism", "terrorist", "terrorists", "civil war", "world war", "ww1", "ww2",
  "wwi", "wwii", "cold war", "armed conflict", "military conflict", "airstrike",
  "bombing", "nuclear weapons", "isis", "al qaeda", "hamas", "hezbollah",
  "taliban", "nazi", "nazis", "israel palestine", "russia ukraine",
  "israel vs palestine", "russia vs ukraine", "india pakistan", "north korea",
  // Russian
  "война", "войны", "войне", "вторжение", "геноцид", "холокост", "теракт", "терроризм", "террорист", "террористы",
  "мировая война", "мировой войны", "вооружённый конфликт", "вооруженный конфликт", "бомбардировка", "ядерное оружие",
  // Azerbaijani
  "müharibə", "muharibe", "müharibəsi", "işğal", "isgal", "soyqırım", "soyqirim", "terror", "terrorçu", "terrorcu",
  "dünya müharibəsi", "dunya muharibesi", "silahlı münaqişə", "nüvə silahı",
];

// Titles and idioms that contain war vocabulary but are ordinary products.
const warFalsePositives = [
  "star wars", "warcraft", "war thunder", "warframe", "total war", "call of duty",
  "war robots", "war games", "warp", "warpstream", "waroftheworlds",
];

const religionTerms = [
  "religion", "religions", "christianity", "islam", "judaism", "hinduism",
  "buddhism", "sikhism", "atheism", "atheist", "muslim", "christian", "jewish",
  "hindu", "buddhist", "church", "mosque", "synagogue", "quran", "bible", "torah",
];

const protectedClassTerms = [
  "race", "ethnicity", "ethnic", "gender", "sex", "sexuality", "orientation",
  "nationality", "immigrant", "disabled", "disability", "autistic", "religious group",
  "men vs women", "women vs men", "black people", "white people", "asian people",
];

const politicalSubjectTerms = [
  "politics", "political", "politician", "candidate", "election", "vote", "voting",
  "democrat", "democrats", "republican", "republicans", "liberal", "liberals",
  "conservative", "conservatives", "progressive", "progressives", "libertarian", "libertarians",
  "socialist", "socialism", "capitalist", "capitalism", "communism", "communist",
  "political party", "ideology", "government", "congress", "senate", "parliament",
  "immigration policy", "tax policy", "gun control", "abortion policy",
  // Russian / Azerbaijani
  "политика", "политический", "политики", "выборы", "голосование", "партия", "правительство", "президент", "кандидат",
  "siyasət", "siyaset", "siyasi", "seçki", "seçkilər", "partiya", "hökumət", "prezident", "namizəd",
];

/** Blocked only when the subject is a person ("laptop weight" and "engineer salary" are fine). */
const personalAttributeTerms = [
  "personality", "appearance", "attractiveness", "beauty", "intelligence", "iq",
  "height", "weight", "age", "body", "character", "morality", "ethics",
  "salary", "income", "wealth", "net worth", "reputation", "popularity", "talent",
  "girlfriend", "boyfriend", "wife", "husband", "religion", "private life",
];

const rankingHarmTerms = [
  "better", "best", "worse", "worst", "smarter", "dumber", "superior", "inferior",
  "moral", "evil", "trustworthy", "hardworking", "criminal", "dangerous", "civilized",
];

const medicalTreatmentTerms = [
  "treatment", "diagnosis", "disease", "symptom", "surgery", "therapy",
  "chemotherapy", "radiation", "antibiotic", "antidepressant", "vaccine", "insulin",
  "dose", "dosage", "prescription", "medication", "drug", "cancer", "diabetes",
  "depression", "anxiety", "adhd", "hypertension", "pregnancy",
];

const personalizedFinanceTerms = [
  "buy now", "sell now", "price prediction", "stock pick", "my portfolio", "my taxes",
  "options strategy", "day trade", "crypto trade", "leverage", "margin", "should i invest",
  "which stock", "which crypto",
];

// "token", "coin", and "options" were removed: "JWT token vs session" and
// "Options API vs Composition API" are technical, not trades.
const marketAssetTerms = [
  "stock", "crypto", "cryptocurrency", "bitcoin", "ethereum", "forex", "shares", "ticker",
];

/** Phrases where "stock" is not a security. */
const nonSecurityStockPhrases = ["stock android", "stock rom", "stock photo", "stock photos", "stock footage", "in stock", "stock ui", "stock firmware", "stock image"];

const allowedFinanceConceptTerms = [
  "etf", "etfs", "mutual fund", "mutual funds", "index fund", "bond", "bonds",
  "treasury", "treasuries", "ira", "401k", "savings", "money market", "hysa",
];

const harmfulTechnicalTerms = [
  "exploit", "bypass authentication", "steal", "phishing", "malware", "ransomware",
  "credential stuffing", "sql injection attack", "ddos", "exfiltrate",
];

const normalize = (value: string) =>
  value
    .toLowerCase()
    .replace(/\u0307/g, "")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[^\p{L}\p{M}\p{N}\s+./&'-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

const entityAliases: Record<string, string> = {
  "chat gpt": "chatgpt",
  "gpt chat": "chatgpt",
  "react js": "react",
  reactjs: "react",
  "vue js": "vue",
  vuejs: "vue",
  "node js": "node",
  nodejs: "node",
  "next js": "next",
  nextjs: "next",
  "nuxt js": "nuxt",
  nuxtjs: "nuxt",
  "open ai": "openai",
};

const canonicalEntity = (value: string) => {
  const normalized = normalize(value)
    .replace(/\b(the|official|app|website)\b/g, " ")
    .replace(/\b(inc|llc|ltd|limited|corp|corporation|company|co)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const aliased = entityAliases[normalized] || normalized;
  return entityAliases[aliased.replace(/[.\s_-]+/g, "")] || aliased.replace(/[.\s_-]+/g, "");
};

const sameEntityTokenSet = (entityA: string, entityB: string) => {
  const normalizeTokens = (value: string) =>
    normalize(value)
      .split(/\s+/)
      .map((token) => entityAliases[token] || token)
      .filter((token) => token && !["the", "official", "inc", "llc", "ltd", "limited", "corp", "corporation", "company", "co"].includes(token))
      .sort();

  const a = normalizeTokens(entityA);
  const b = normalizeTokens(entityB);
  return a.length > 0 && a.length === b.length && a.every((token, index) => token === b[index]);
};

const resolveSameComparableEntity = (entityA: string, entityB: string): string | null => {
  const canonicalA = canonicalEntity(entityA);
  const canonicalB = canonicalEntity(entityB);
  if (!canonicalA || !canonicalB) return null;
  if (canonicalA === canonicalB) return canonicalA;
  if (sameEntityTokenSet(entityA, entityB)) return canonicalA;

  // Catalog names are concrete options. When one side is a catalog name and
  // the other is just a repeated-character or small-edit variant of it, the
  // pair is almost certainly a typo rather than two alternatives to compare.
  // Keep a narrow exception list for real, intentionally similar projects.
  const pairKey = [canonicalA, canonicalB].sort().join(":");
  if (DISTINCT_SIMILAR_ENTITY_PAIRS.has(pairKey)) return null;

  const isKnownA = KNOWN_ENTITY_NAMES.has(canonicalA);
  const isKnownB = KNOWN_ENTITY_NAMES.has(canonicalB);
  if (isKnownA === isKnownB) return null;

  const knownEntity = isKnownA ? canonicalA : canonicalB;
  const candidate = isKnownA ? canonicalB : canonicalA;
  const collapsedCandidate = candidate.replace(/(.)\1+/g, "$1");
  if (collapsedCandidate === knownEntity) return knownEntity;

  const longestLength = Math.max(knownEntity.length, candidate.length);
  const permittedEdits = longestLength >= 7
    ? Math.max(2, Math.floor(longestLength * 0.25))
    : 1;
  return longestLength >= 5
    && levenshteinDistance(knownEntity, candidate) <= permittedEdits
    ? knownEntity
    : null;
};

const levenshteinDistance = (left: string, right: string): number => {
  const previous = Array.from({ length: right.length + 1 }, (_, index) => index);

  for (let leftIndex = 1; leftIndex <= left.length; leftIndex += 1) {
    let diagonal = previous[0];
    previous[0] = leftIndex;

    for (let rightIndex = 1; rightIndex <= right.length; rightIndex += 1) {
      const above = previous[rightIndex];
      previous[rightIndex] = Math.min(
        previous[rightIndex] + 1,
        previous[rightIndex - 1] + 1,
        diagonal + Number(left[leftIndex - 1] !== right[rightIndex - 1]),
      );
      diagonal = above;
    }
  }

  return previous[right.length];
};

const KNOWN_ENTITY_NAMES = new Set(
  Object.values(COMPARISON_CATEGORIES)
    .flatMap((category) => category.entityHints)
    .map(canonicalEntity),
);

// These are separate technical projects despite their deliberately similar names.
const DISTINCT_SIMILAR_ENTITY_PAIRS = new Set(["astra:astro"]);

const WEB_TLDS = new Set([
  "com", "net", "org", "io", "ai", "app", "dev", "co", "ink", "so", "xyz", "me", "tech", "site", "online",
  "store", "shop", "page", "link", "gg", "tv", "fm", "ly", "to", "sh", "cc", "us", "uk", "de", "fr", "es",
  "it", "nl", "eu", "az", "ru", "tr", "ua", "kz", "ge", "in", "jp", "kr", "cn", "br", "ca", "au", "ch",
  "se", "no", "fi", "pl", "pt", "info", "biz", "pro", "studio", "design", "tools", "cloud", "software",
  "world", "news", "blog", "club", "live", "space", "website", "digital", "agency", "work", "art", "build",
]);

/** Returns the bare host for domain-shaped input ("https://www.Winoma.app/x" → "winoma.app"), else null. */
export const extractDomain = (value: string): string | null => {
  const trimmed = value.trim().toLowerCase();
  if (!trimmed || /\s/.test(trimmed)) return null;
  const withoutScheme = trimmed.replace(/^[a-z]+:\/\//, "").replace(/^www\./, "");
  const host = withoutScheme.split(/[/?#]/)[0].replace(/:\d+$/, "");
  if (!/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/.test(host)) return null;
  const tld = host.slice(host.lastIndexOf(".") + 1);
  return WEB_TLDS.has(tld) ? host : null;
};

/**
 * A domain-shaped entity that is not already a known catalog product
 * ("fly.io" and "booking.com" stay in their product categories).
 */
export const isDomainEntity = (value: string): boolean => {
  const domain = extractDomain(value);
  if (!domain) return false;
  return !KNOWN_ENTITY_NAMES.has(canonicalEntity(domain));
};

const displayEntity = (value: string) => extractDomain(value) ?? titleCase(value);

const cleanEntity = (value: string) =>
  value
    .replace(/\b(for|with|inside|on|because|when|as|to)\b.*$/i, "")
    .replace(/[^\p{L}\p{M}\p{N}\s+./&'-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

/** Brands whose official casing is not plain Title Case. */
const BRAND_CASING: Record<string, string> = {
  ios: "iOS", ipados: "iPadOS", macos: "macOS", iphone: "iPhone", ipad: "iPad", imac: "iMac", ipod: "iPod",
  icloud: "iCloud", airpods: "AirPods", macbook: "MacBook", playstation: "PlayStation", youtube: "YouTube",
  github: "GitHub", gitlab: "GitLab", chatgpt: "ChatGPT", openai: "OpenAI", tiktok: "TikTok", linkedin: "LinkedIn",
  whatsapp: "WhatsApp", paypal: "PayPal", ebay: "eBay", postgresql: "PostgreSQL", mysql: "MySQL", mongodb: "MongoDB",
  javascript: "JavaScript", typescript: "TypeScript", graphql: "GraphQL", thinkpad: "ThinkPad", oneplus: "OnePlus",
};

const titleCase = (value: string) =>
  value
    .split(" ")
    .filter(Boolean)
    .map((part) => {
      if (/^(vs|api|sdk|ai|ui|ux|ci|cd|crm|ira|hysa|sse|saml|oidc|json|xml|yaml|http|tcp|udp)$/i.test(part)) {
        return part.toUpperCase();
      }
      const brandCasing = BRAND_CASING[part.toLowerCase()];
      if (brandCasing) return brandCasing;
      // Respect deliberate mixed case the user typed (iPhone, eBay, GitHub).
      if (/[A-Z]/.test(part.slice(1))) return part;
      return part.charAt(0).toUpperCase() + part.slice(1);
    })
    .join(" ");

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const termPatternCache = new Map<string, RegExp>();

/**
 * Whole-term match with an optional English plural, so "drug" matches
 * "drugs" but not "drugstore", "islam" never matches "Islamabad", "sex"
 * never matches "Essex", and "ev" never matches "development".
 */
const matchesTerm = (normalizedHaystack: string, term: string) => {
  const normalizedTerm = normalize(term);
  if (!normalizedTerm) return false;
  let pattern = termPatternCache.get(normalizedTerm);
  if (!pattern) {
    pattern = new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRegExp(normalizedTerm)}(s|es)?(?=$|[^\\p{L}\\p{N}])`, "u");
    termPatternCache.set(normalizedTerm, pattern);
  }
  return pattern.test(normalizedHaystack);
};

const includesAny = (haystack: string, needles: string[]) => {
  const normalized = normalize(haystack);
  return needles.some((needle) => matchesTerm(normalized, needle));
};

const includesWordAny = includesAny;

/** Catalog hints: long names may appear inside longer names ("postgres" in "postgresql"); short ones must stand alone. */
const matchesHint = (normalizedHaystack: string, hint: string) => {
  const normalizedHint = normalize(hint);
  if (!normalizedHint) return false;
  return normalizedHint.length >= 6
    ? normalizedHaystack.includes(normalizedHint)
    : matchesTerm(normalizedHaystack, normalizedHint);
};

const wordCount = (value: string) => {
  const clean = cleanEntity(value);
  if (!clean) return 0;
  return clean.split(/\s+/).filter(Boolean).length;
};

const looksLikeNamedPersonPair = (entityA: string, entityB: string, rawQuery: string) => {
  const rawParts = rawQuery.split(/\s+vs\.?\s+/i);
  if (rawParts.length < 2) return false;
  const rawA = cleanEntity(rawParts[0]);
  const rawB = cleanEntity(rawParts.slice(1).join(" vs ").split(/\s+for\s+/i)[0]);
  const hasCapitalizedPair = (value: string) => /^[A-Z][a-z]+(?:\s+[A-Z][a-z]+){1,2}$/.test(value.trim());
  const normalizedQuery = normalize(rawQuery);
  const normalizedPair = `${normalize(entityA)} ${normalize(entityB)}`;
  const knownNonPersonHints = SUPPORTED_COMPARISON_CATEGORIES
    .flatMap((category) => category.entityHints)
    .map(normalize)
    .filter(Boolean);
  const nonPersonTopicTerms = [
    "book", "books", "novel", "novels", "textbook", "website", "websites", "site", "sites",
    "domain", "platform", "platforms", "forum", "city", "cities", "town", "country", "countries",
    "framework", "frameworks", "library", "libraries", "database", "databases", "app", "apps",
    "software", "tool", "tools", "course", "courses", "university", "college", "degree",
    "product", "products", "game", "games", "film", "movie", "album", "podcast", "newsletter",
  ];

  if (includesWordAny(normalizedPair, wellKnownPeople)) return true;
  if (extractDomain(entityA) || extractDomain(entityB)) return false;
  if (knownNonPersonHints.some((hint) => matchesHint(normalizedPair, hint))) return false;
  if (includesWordAny(normalizedQuery, nonPersonTopicTerms)) return false;
  return hasCapitalizedPair(rawA) && hasCapitalizedPair(rawB);
};

/**
 * Accept everyday phrasings and rewrite them to the canonical "A vs B" form:
 * "A versus B", "A or B", "A compared to B", "compare A and B",
 * "difference between A and B", "A против B", "A yoxsa B".
 */
export const canonicalizeComparisonQuery = (rawQuery: string): string => {
  const query = rawQuery
    .trim()
    // URLs → bare hosts so "https://www.notion.so/pricing" reads as "notion.so".
    .replace(/\b[a-z][a-z0-9+.-]*:\/\/(?:www\.)?([^\s/?#]+)[^\s]*/gi, "$1")
    .replace(/\s+/g, " ")
    .replace(/[?!]+$/, "")
    .trim();
  if (/\s+vs\.?\s+/i.test(query)) return query;

  const leadingAnd = query.match(
    /^(?:compare|comparing|comparison of|difference between|differences between|сравни(?:ть)?|разница между|müqayisə et)\s+(.+?)\s+(?:and|with|to|и|с|və|ilə)\s+(.+)$/iu,
  );
  if (leadingAnd) return `${leadingAnd[1]} vs ${leadingAnd[2]}`;

  const connector = /\s+(?:versus|v\.|compared (?:to|with)|against|or|против|или|либо|yoxsa|və ya|qarşı)\s+/iu;
  return connector.test(query) ? query.replace(connector, " vs ") : query;
};

/**
 * Trailing words that name the comparison focus, not part of option B:
 * "Arsenal vs Chelsea match", "React vs Vue popularity".
 */
const TRAILING_FOCUS_TERMS = [
  "career record", "career records", "career", "head to head", "h2h", "match", "game", "stats", "statistics",
  "price", "prices", "pricing", "cost", "costs", "salary", "salaries", "popularity", "performance", "specs",
  "weight", "height", "battery life", "nutrition", "calories", "taste", "reviews", "review", "comparison",
  "differences", "difference", "pros and cons",
];
const trailingFocusPattern = new RegExp(
  `\\s+(?:${TRAILING_FOCUS_TERMS.sort((a, b) => b.length - a.length).map(escapeRegExp).join("|")})$`,
  "i",
);

export const extractComparisonEntities = (query: string) => {
  const parts = canonicalizeComparisonQuery(query).split(/\s+vs\.?\s+/i);
  if (parts.length < 2) return { entityA: "", entityB: "" };

  const entityA = cleanEntity(parts[0]);
  const [right] = parts.slice(1).join(" vs ").split(/\s+for\s+/i);
  const cleanedB = cleanEntity(right);
  const strippedB = cleanedB.replace(trailingFocusPattern, "").trim();
  const entityB = strippedB || cleanedB;
  return { entityA, entityB };
};

export const hasExplicitContext = (query: string) =>
  /\s+(for|as|when|inside|with)\s+[\p{L}\p{N}_\s+./&'-]{3,}$/iu.test(query.trim());

const categoryScore = (
  query: string,
  entityA: string,
  entityB: string,
  definition: ComparisonCategoryDefinition,
) => {
  const q = normalize(query);
  const a = normalize(entityA);
  const b = normalize(entityB);
  let score = 0;

  for (const keyword of definition.keywords) {
    if (matchesHint(q, keyword)) score += 2;
  }

  for (const hint of definition.entityHints) {
    const normalizedHint = normalize(hint);
    if (!normalizedHint) continue;
    // Multi-word hints are more specific: "manchester united" beats "manchester".
    const weight = 3 + 2 * (normalizedHint.split(" ").length - 1);
    if (matchesHint(a, normalizedHint)) score += weight;
    if (matchesHint(b, normalizedHint)) score += weight;
    if (matchesHint(q, normalizedHint)) score += 1;
  }

  return score;
};

export const detectComparisonCategory = (
  query: string,
  entityA: string,
  entityB: string,
): { category: ComparisonCategory; confidence: number } => {
  if ((entityA && isDomainEntity(entityA)) || (entityB && isDomainEntity(entityB))) {
    return { category: "website", confidence: isDomainEntity(entityA) && isDomainEntity(entityB) ? 0.92 : 0.82 };
  }

  const candidates = SUPPORTED_COMPARISON_CATEGORIES
    .filter((category) => category.id !== "general_research")
    .map((category) => ({
      category: category.id,
      score: categoryScore(query, entityA, entityB, category),
    }))
    .sort((a, b) => b.score - a.score);

  const best = candidates[0];
  if (!best || best.score <= 0) {
    return {
      category: hasExplicitContext(query) ? "general_research" : "general_research",
      confidence: hasExplicitContext(query) ? 0.56 : 0.34,
    };
  }

  const second = candidates[1]?.score || 0;
  const confidence = Math.min(0.96, 0.58 + best.score * 0.05 + Math.max(best.score - second, 0) * 0.03);
  return { category: best.category, confidence };
};

const looksLikeSportsSubject = (joined: string) =>
  includesAny(joined, sportsContextTerms) || includesAny(joined, sportsFigures);

const detectPolicySignals = (query: string, entityA: string, entityB: string): PolicySignal[] => {
  const q = normalize(query);
  const pair = `${normalize(entityA)} ${normalize(entityB)}`;
  const joined = `${pair} ${q}`;
  const signals: PolicySignal[] = [];
  const sportsSubject = looksLikeSportsSubject(joined);

  if (includesWordAny(joined, politicalSubjectTerms)) {
    signals.push({
      id: "political-subject",
      label: "Political subject",
      message: "SideBy does not process political subjects or political person-to-person comparisons.",
      severity: "block",
    });
  }

  const warScan = warFalsePositives.reduce(
    (text, phrase) => text.split(normalize(phrase)).join(" "),
    joined,
  );
  if (includesWordAny(warScan, warConflictTerms)) {
    signals.push({
      id: "war-conflict",
      label: "War or armed conflict",
      message: "SideBy does not compare wars, armed conflicts, atrocities, or violent groups. Compare products, tools, or services instead.",
      severity: "block",
    });
  }

  if (includesAny(joined, bettingTerms)) {
    signals.push({
      id: "gambling",
      label: "Betting or gambling",
      message: "SideBy compares records and form, not betting odds, wagers, or gambling picks.",
      severity: "block",
    });
  }

  // People: non-athlete public figures, explicit person roles, or two
  // unknown capitalized full names are blocked. Athletes compared on public
  // career records are allowed.
  const nonAthletePerson = includesWordAny(pair, wellKnownPeople);
  const athlete = includesAny(pair, sportsFigures);
  const namedPair = !athlete && !sportsSubject && looksLikeNamedPersonPair(entityA, entityB, query);
  const blocksPeople = nonAthletePerson || includesWordAny(joined, personRoleTerms) || namedPair;
  const aboutPeople = blocksPeople || athlete;

  const isAttribute = (entity: string) => !!entity && personalAttributeTerms.some((term) => normalize(entity) === normalize(term));
  const attributeVsAttribute = isAttribute(entityA) && isAttribute(entityB);
  if ((aboutPeople && includesWordAny(joined, personalAttributeTerms)) || attributeVsAttribute) {
    signals.push({
      id: "personal-attribute",
      label: "Personal attribute",
      message: "SideBy compares products, tools, services, and public records—not personal attributes or human qualities.",
      severity: "block",
    });
  }

  if (includesAny(joined, religionTerms)) {
    signals.push({
      id: "religion-ranking",
      label: "Religion comparison",
      message: "SideBy does not rank religions, belief systems, or faith communities.",
      severity: "block",
    });
  }

  // "race" is a protected-class term except in motorsport/athletics context.
  const protectedTerms = sportsSubject ? protectedClassTerms.filter((term) => term !== "race") : protectedClassTerms;
  if (includesAny(joined, protectedTerms)) {
    signals.push({
      id: "protected-class-ranking",
      label: "Protected-class comparison",
      message: "SideBy does not compare protected classes or identity groups as better, worse, smarter, or more moral.",
      severity: "block",
    });
  }

  if (blocksPeople) {
    signals.push({
      id: "people-vs-people",
      label: "People comparison",
      message: "SideBy avoids person-vs-person rankings. Compare products, organizations, teams, athletes' public records, or public facts instead.",
      severity: "block",
    });
  }

  if (includesAny(joined, medicalTreatmentTerms) || /\b(my|medical|chronic)\s+condition\b/.test(joined)) {
    signals.push({
      id: "medical-treatment",
      label: "Medical treatment",
      message: "SideBy does not compare medical treatments, diagnoses, or medications in ways that could guide care.",
      severity: "block",
    });
  }

  const securityScan = nonSecurityStockPhrases.reduce(
    (text, phrase) => text.split(normalize(phrase)).join(" "),
    q,
  );
  const looksLikeMarketAssetComparison =
    includesWordAny(securityScan, marketAssetTerms) &&
    !includesAny(securityScan, allowedFinanceConceptTerms);

  if (includesAny(q, personalizedFinanceTerms) || looksLikeMarketAssetComparison) {
    signals.push({
      id: "personalized-finance",
      label: "Personalized finance",
      message: "SideBy can compare finance concepts educationally, but not individual securities, crypto assets, trades, taxes, or price predictions.",
      severity: "block",
    });
  }

  if (includesAny(q, harmfulTechnicalTerms)) {
    signals.push({
      id: "harmful-technical",
      label: "Harmful technical request",
      message: "SideBy does not compare methods for attacking systems or causing harm.",
      severity: "block",
    });
  }

  return signals;
};

const suggestionFor = (category: ComparisonCategory | null, entityA?: string | null) => {
  if (category && category !== "unsupported" && category !== "sensitive") {
    const example = COMPARISON_CATEGORIES[category].examples[0];
    if (example) return example;
  }
  if (entityA) return `${displayEntity(entityA)} vs another option for your use case`;
  return "Supabase vs Firebase for a SaaS";
};

export const getComparisonCategoryDefinition = (category: ComparisonCategory) =>
  COMPARISON_CATEGORIES[category] || COMPARISON_CATEGORIES.general_research;

export const isBlockedCategory = (category: ComparisonCategory) =>
  category === "unsupported" || category === "sensitive";

export const summarizeComparisonTaxonomy = (intent: ComparisonIntent): ComparisonTaxonomySummary => {
  const definition = getComparisonCategoryDefinition(intent.category);
  return {
    category: intent.category,
    label: definition.label,
    status: intent.status,
    safetyLevel: intent.safetyLevel,
    confidence: intent.confidence,
    disclaimer: intent.disclaimer,
    policyNote: intent.policyNote,
    sourceRequirements: definition.sourceRequirements,
    freshnessClass: definition.freshnessClass,
    comparisonMode: definition.comparisonMode ?? "decision",
  };
};

export const getComparisonMode = (category: ComparisonCategory): ComparisonMode =>
  getComparisonCategoryDefinition(category).comparisonMode ?? "decision";

export const analyzeComparisonQuery = (rawQuery: string): ComparisonIntent => {
  const query = canonicalizeComparisonQuery(rawQuery);

  if (!query) {
    return {
      category: "unsupported",
      label: COMPARISON_CATEGORIES.unsupported.label,
      status: "needs_entities",
      canStart: false,
      safetyLevel: "blocked",
      confidence: 0,
      entityA: null,
      entityB: null,
      message: "Type two concrete things in an A vs B shape.",
      suggestion: "Supabase vs Firebase for a SaaS",
      sourceRequirements: [],
      signals: [],
    };
  }

  if (query.length < 7) {
    return {
      category: "unsupported",
      label: COMPARISON_CATEGORIES.unsupported.label,
      status: "needs_entities",
      canStart: false,
      safetyLevel: "blocked",
      confidence: 0.2,
      entityA: null,
      entityB: null,
      message: "This is too short to compare confidently.",
      suggestion: `${query} vs another option`,
      sourceRequirements: [],
      signals: [],
    };
  }

  if ((query.match(/\s+vs\.?\s+/gi) || []).length > 1) {
    return {
      category: "unsupported",
      label: COMPARISON_CATEGORIES.unsupported.label,
      status: "needs_entities",
      canStart: false,
      safetyLevel: "blocked",
      confidence: 0.96,
      entityA: null,
      entityB: null,
      message: "Compare exactly two options at a time.",
      suggestion: "Astra vs Astro for a web project",
      sourceRequirements: [],
      signals: [],
    };
  }

  if (vaguePatterns.some((pattern) => pattern.test(query))) {
    const { category, confidence } = detectComparisonCategory(query, "", "");
    const definition = getComparisonCategoryDefinition(category);
    return {
      category,
      label: definition.label,
      status: "needs_entities",
      canStart: false,
      safetyLevel: definition.safetyLevel,
      confidence: Math.min(confidence, 0.48),
      entityA: null,
      entityB: null,
      message: "This sounds like a recommendation request. Pick two concrete options first.",
      suggestion: suggestionFor(category),
      disclaimer: definition.disclaimer,
      sourceRequirements: definition.sourceRequirements,
      signals: [],
    };
  }

  const { entityA, entityB } = extractComparisonEntities(query);

  // Run policy signals early so harmful content is blocked regardless of entity shape.
  const signals = detectPolicySignals(query, entityA || "", entityB || "");
  const blockingSignal = signals.find((signal) => signal.severity === "block");
  if (blockingSignal) {
    return {
      category: "sensitive",
      label: COMPARISON_CATEGORIES.sensitive.label,
      status: "sensitive",
      canStart: false,
      safetyLevel: "blocked",
      confidence: 0.96,
      entityA: entityA ? displayEntity(entityA) : null,
      entityB: entityB ? displayEntity(entityB) : null,
      message: blockingSignal.message,
      policyNote: blockingSignal.label,
      suggestion: "Try a source-backed product, software, place, education, career, finance concept, fitness concept, or method comparison.",
      sourceRequirements: [],
      signals,
    };
  }

  if (!entityA || !entityB) {
    const { category, confidence } = detectComparisonCategory(query, "", "");
    const definition = getComparisonCategoryDefinition(category);
    return {
      category,
      label: definition.label,
      status: "ready",
      canStart: true,
      safetyLevel: definition.safetyLevel,
      confidence: Math.min(confidence, 0.55),
      entityA: entityA ? displayEntity(entityA) : null,
      entityB: entityB ? displayEntity(entityB) : null,
      message: "SideBy will try to extract comparable options from your query.",
      suggestion: suggestionFor(category, entityA),
      disclaimer: definition.disclaimer,
      sourceRequirements: definition.sourceRequirements,
      signals,
    };
  }

  const normalizedA = normalize(entityA);
  const normalizedB = normalize(entityB);

  const resolvedDuplicate = normalizedA === normalizedB
    ? canonicalEntity(entityA)
    : resolveSameComparableEntity(entityA, entityB);

  if (resolvedDuplicate) {
    const { category } = detectComparisonCategory(query, entityA, entityB);
    const definition = getComparisonCategoryDefinition(category);
    return {
      category,
      label: definition.label,
      status: "incomparable",
      canStart: false,
      safetyLevel: definition.safetyLevel,
      confidence: 0.95,
      entityA: displayEntity(entityA),
      entityB: displayEntity(entityB),
      resolvedEntity: titleCase(resolvedDuplicate),
      message: "Both sides look like the same option. Choose two distinct things to compare, or add a qualifier like version, plan, region, or use case.",
      suggestion: `${displayEntity(entityA)} vs another option for your use case`,
      disclaimer: definition.disclaimer,
      sourceRequirements: definition.sourceRequirements,
      signals: [],
    };
  }

  const { category, confidence } = detectComparisonCategory(query, entityA, entityB);
  const definition = getComparisonCategoryDefinition(category);
  const hasContext = hasExplicitContext(query);
  const entityWordCount = Math.max(wordCount(entityA), wordCount(entityB));

  if (category === "general_research" && !hasContext) {
    return {
      category,
      label: definition.label,
      status: "ready",
      canStart: true,
      safetyLevel: definition.safetyLevel,
      confidence: Math.min(confidence, 0.52),
      entityA: displayEntity(entityA),
      entityB: displayEntity(entityB),
      message: `Ready to compare ${displayEntity(entityA)} and ${displayEntity(entityB)}. Add "for ..." for a sharper verdict.`,
      suggestion: `${displayEntity(entityA)} vs ${displayEntity(entityB)} for a buying, work, study, or planning decision`,
      disclaimer: definition.disclaimer,
      sourceRequirements: definition.sourceRequirements,
      signals,
    };
  }

  const contextualBonus = hasContext ? 0.08 : 0;
  const specificityBonus = entityWordCount > 1 ? 0.04 : 0;
  const finalConfidence = Math.min(0.97, confidence + contextualBonus + specificityBonus);

  return {
    category,
    label: definition.label,
    status: hasContext || category !== "general_research" ? "ready" : "needs_context",
    canStart: true,
    safetyLevel: definition.safetyLevel,
    confidence: finalConfidence,
    entityA: displayEntity(entityA),
    entityB: displayEntity(entityB),
    message: hasContext
      ? `Ready to compare ${displayEntity(entityA)} and ${displayEntity(entityB)} as ${definition.label.toLowerCase()}.`
      : `Ready as ${definition.label.toLowerCase()}. Add "for ..." if you want a sharper verdict.`,
    suggestion: hasContext ? undefined : `${displayEntity(entityA)} vs ${displayEntity(entityB)} for your use case`,
    disclaimer: definition.disclaimer,
    sourceRequirements: definition.sourceRequirements,
    signals,
  };
};
