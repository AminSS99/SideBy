/**
 * A small, hand-checked catalog of things people compare often. It powers
 * autocomplete, spelling suggestions and "often compared with" hints. Anything
 * not listed can still be typed and researched; the catalog never limits input.
 */
export type EntityKind =
  | "framework" | "database" | "hosting" | "language" | "ai" | "editor" | "productivity"
  | "payments" | "phone" | "laptop" | "audio" | "console" | "streaming" | "car"
  | "city" | "country" | "university" | "sport";

export interface CatalogEntity {
  name: string;
  kind: EntityKind;
  /** Simple Icons slug, only where the brand mark exists there. */
  icon?: string;
  aliases: string[];
}

/** `Name|icon|alias,alias` keeps the list readable; empty parts are fine. */
const RAW: Record<EntityKind, string[]> = {
  framework: [
    "React|react|reactjs,react.js", "Vue|vuedotjs|vue.js,vuejs", "Svelte|svelte|sveltekit", "Angular|angular",
    "Next.js|nextdotjs|nextjs", "Nuxt|nuxt|nuxtjs", "Astro|astro", "Remix|remix", "SolidJS|solid|solid.js",
    "Django|django", "Ruby on Rails|rubyonrails|rails", "Laravel|laravel", "Flutter|flutter",
    "React Native|react|rn", "Tailwind CSS|tailwindcss|tailwind", "Bootstrap|bootstrap", "FastAPI|fastapi",
    "Express|express|expressjs", "Spring Boot|springboot|spring",
  ],
  database: [
    "Neon|neon|neondb,neon postgres", "Supabase|supabase", "Turso|turso|libsql", "PlanetScale|planetscale",
    "Firebase|firebase", "MongoDB|mongodb|mongo", "PostgreSQL|postgresql|postgres", "MySQL|mysql",
    "SQLite|sqlite", "Redis|redis", "Upstash|upstash", "CockroachDB|cockroachlabs|cockroach",
    "Convex|convex", "DynamoDB||aws dynamodb",
  ],
  hosting: [
    "Vercel|vercel", "Netlify|netlify", "Render|render", "Railway|railway", "Cloudflare|cloudflare",
    "Fly.io|flydotio|flyio", "Heroku|heroku", "DigitalOcean|digitalocean", "AWS||amazon web services",
    "Google Cloud|googlecloud|gcp", "Azure||microsoft azure", "Hetzner|hetzner",
  ],
  language: [
    "TypeScript|typescript|ts", "JavaScript|javascript|js", "Python|python", "Rust|rust", "Go|go|golang",
    "Java|openjdk", "Kotlin|kotlin", "Swift|swift", "Ruby|ruby", "PHP|php", "C#||csharp", "C++|cplusplus|cpp",
    "Elixir|elixir", "Zig|zig", "Dart|dart",
  ],
  ai: [
    "ChatGPT|openai|chat gpt,gpt", "Claude|claude|anthropic claude", "Gemini|googlegemini|google gemini",
    "DeepSeek|deepseek", "Grok|x|xai grok", "Perplexity|perplexity", "Mistral|mistralai", "Llama|meta|meta llama",
    "Qwen|alibabacloud", "GitHub Copilot|githubcopilot|copilot", "Midjourney|", "Cursor|cursor",
    "Windsurf|windsurf", "Claude Code|claude",
  ],
  editor: [
    "VS Code|vscodium|visual studio code,vscode", "Zed|zedindustries", "Neovim|neovim|nvim", "Vim|vim",
    "IntelliJ IDEA|intellijidea|intellij", "Xcode|xcode", "WebStorm|webstorm",
  ],
  productivity: [
    "Notion|notion", "Obsidian|obsidian", "Linear|linear", "Jira|jira", "Asana|asana", "Trello|trello",
    "Slack|slack", "Microsoft Teams||teams", "Discord|discord", "Figma|figma", "Sketch|sketch",
    "Canva|", "Coda|coda", "ClickUp|clickup", "Todoist|todoist", "Zoom|zoom",
  ],
  payments: ["Stripe|stripe", "Paddle|paddle", "Lemon Squeezy|lemonsqueezy|lemonsqueezy", "PayPal|paypal", "Wise|wise", "Revolut|revolut"],
  phone: [
    "iPhone|apple|apple iphone", "iPhone 16|apple", "iPhone 16 Pro|apple", "iPhone 17|apple", "iPhone 17 Pro|apple",
    "Samsung Galaxy|samsung|samsung,galaxy", "Samsung Galaxy S25|samsung|galaxy s25", "Samsung Galaxy S25 Ultra|samsung|s25 ultra",
    "Google Pixel|google|pixel", "Google Pixel 9|google|pixel 9", "Google Pixel 10|google|pixel 10",
    "OnePlus|oneplus", "Xiaomi|xiaomi", "Nothing Phone|",
  ],
  laptop: [
    "MacBook Air|apple|mac book air", "MacBook Pro|apple|mac book pro", "ThinkPad|lenovo|lenovo thinkpad",
    "Dell XPS|dell|xps", "Surface Laptop||microsoft surface", "Framework Laptop|framework",
    "ASUS Zenbook|asus|zenbook", "iPad Pro|apple", "iPad Air|apple",
  ],
  audio: ["AirPods Pro|apple|airpods", "Sony WH-1000XM5|sony|xm5", "Bose QuietComfort|bose|bose qc", "Sennheiser Momentum|sennheiser", "Galaxy Buds|samsung"],
  console: ["PlayStation 5|playstation|ps5", "Xbox Series X||xbox", "Nintendo Switch 2|nintendoswitch|switch 2", "Steam Deck|steamdeck"],
  streaming: ["Netflix|netflix", "Spotify|spotify", "Apple Music|applemusic", "YouTube Music|youtubemusic", "Disney+||disney plus", "HBO Max|hbomax|max", "Prime Video||amazon prime video", "YouTube|youtube"],
  car: ["Tesla Model 3|tesla", "Tesla Model Y|tesla", "BMW|bmw", "Mercedes-Benz|mercedes|mercedes", "Audi|audi", "Toyota|toyota", "Volkswagen|volkswagen|vw", "BYD|byd", "Hyundai|hyundai", "Kia|kia"],
  city: [
    "Berlin||берлин,berlın", "Munich||münchen,muenchen,мюнхен,münhen", "Hamburg||гамбург", "Frankfurt||франкфурт",
    "Saarbrücken||saarbruecken,саарбрюккен", "Vienna||wien,вена,vyana", "Zurich||zürich,цюрих", "Amsterdam||амстердам",
    "London||лондон", "Paris||париж", "Lisbon||lisboa,лиссабон", "Barcelona||барселона", "Madrid||мадрид",
    "Prague||praha,прага", "Warsaw||варшава", "Istanbul||стамбул,i̇stanbul", "Baku||bakı,баку", "Dubai||дубай",
    "New York||nyc", "San Francisco||sf", "Toronto", "Tokyo||токио", "Singapore||сингапур",
  ],
  country: [
    "Germany||deutschland,германия,almaniya", "Austria||австрия,avstriya", "Netherlands||holland,нидерланды",
    "Portugal||португалия", "Spain||испания,i̇spaniya", "France||франция", "Poland||польша", "Switzerland||швейцария",
    "United Kingdom||uk,britain", "United States||usa,us", "Canada||канада", "Japan||япония",
    "Azerbaijan||азербайджан,azərbaycan", "Turkey||türkiye,турция",
  ],
  university: [
    "TU Berlin||technische universität berlin,technical university of berlin",
    "Saarland University||universität des saarlandes,uni saarland",
    "TU Munich||tum,technical university of munich", "LMU Munich||lmu", "RWTH Aachen||rwth",
    "Heidelberg University||uni heidelberg", "KIT||karlsruhe institute of technology", "ETH Zurich||eth",
    "TU Delft||delft", "EPFL", "University of Oxford||oxford", "University of Cambridge||cambridge",
    "MIT|", "Stanford University||stanford", "ADA University||ada", "Baku State University||bsu",
  ],
  sport: ["Real Madrid||реал мадрид", "FC Barcelona||barca,барселона фк", "Manchester City||man city", "Manchester United||man utd", "Arsenal", "Liverpool", "Bayern Munich||bayern,fc bayern"],
};

export const ENTITY_CATALOG: CatalogEntity[] = (Object.keys(RAW) as EntityKind[]).flatMap((kind) =>
  RAW[kind].map((row) => {
    const [name, icon, aliases] = row.split("|");
    return { name, kind, icon: icon || undefined, aliases: aliases ? aliases.split(",") : [] };
  }),
);

/** Case-, accent- and punctuation-insensitive form used for matching. */
export function foldName(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLocaleLowerCase("en")
    .replace(/ı/g, "i")
    .replace(/[^\p{L}\p{N}+#]+/gu, " ")
    .trim();
}

interface Indexed {
  entity: CatalogEntity;
  keys: string[];
}

const INDEX: Indexed[] = ENTITY_CATALOG.map((entity) => ({
  entity,
  keys: [entity.name, ...entity.aliases].map(foldName),
}));

export function findEntity(value: string): CatalogEntity | null {
  const key = foldName(value);
  if (!key) return null;
  return INDEX.find((item) => item.keys.includes(key))?.entity ?? null;
}

/** Ranked autocomplete: exact, then prefix, word prefix and substring. */
export function searchCatalog(value: string, options: { limit?: number; exclude?: string; preferKind?: EntityKind | null } = {}): CatalogEntity[] {
  const query = foldName(value);
  const excluded = options.exclude ? findEntity(options.exclude) : null;
  if (!query) return [];
  const scored: Array<{ entity: CatalogEntity; score: number }> = [];
  for (const { entity, keys } of INDEX) {
    if (entity === excluded) continue;
    let score = 0;
    for (const key of keys) {
      if (key === query) score = Math.max(score, 100);
      else if (key.startsWith(query)) score = Math.max(score, 80 - Math.min(20, key.length - query.length));
      else if (key.split(" ").some((word) => word.startsWith(query))) score = Math.max(score, 50);
      else if (query.length >= 3 && key.includes(query)) score = Math.max(score, 30);
    }
    if (score > 0) scored.push({ entity, score: score + (entity.kind === options.preferKind ? 15 : 0) });
  }
  return scored
    .sort((a, b) => b.score - a.score || a.entity.name.localeCompare(b.entity.name))
    .slice(0, options.limit ?? 7)
    .map((item) => item.entity);
}

/** Damerau–Levenshtein distance, abandoned once it exceeds `max`. */
function editDistance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let previous2: number[] = [];
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const current = [i];
    let best = i;
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let value = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) value = Math.min(value, previous2[j - 2] + 1);
      current[j] = value;
      best = Math.min(best, value);
    }
    if (best > max) return max + 1;
    previous2 = previous;
    previous = current;
  }
  return previous[b.length];
}

/**
 * "Did you mean …?" for a near miss. Silent for exact matches, short words and
 * anything that is already a prefix of a catalog name (still being typed).
 */
export function suggestCorrection(value: string): CatalogEntity | null {
  const query = foldName(value);
  if (query.length < 4 || findEntity(value)) return null;
  if (INDEX.some(({ keys }) => keys.some((key) => key.startsWith(query)))) return null;
  const max = query.length >= 8 ? 2 : 1;
  let found: CatalogEntity | null = null;
  let distance = max + 1;
  for (const { entity, keys } of INDEX) {
    for (const key of keys) {
      const next = editDistance(query, key, max);
      if (next < distance) {
        distance = next;
        found = entity;
      }
    }
  }
  return found;
}

/** Other things of the same kind, for "often compared with". */
export function peersOf(value: string, limit = 4): CatalogEntity[] {
  const entity = findEntity(value);
  if (!entity) return [];
  const sameKind = ENTITY_CATALOG.filter((item) => item.kind === entity.kind);
  const start = sameKind.indexOf(entity);
  // Neighbours in the list are the closest rivals; skip variants of the same name.
  const root = foldName(entity.name).split(" ")[0];
  return sameKind
    .map((item, index) => ({ item, distance: Math.abs(index - start) }))
    .filter(({ item }) => item !== entity && !foldName(item.name).startsWith(root))
    .sort((a, b) => a.distance - b.distance)
    .slice(0, limit)
    .map(({ item }) => item);
}
