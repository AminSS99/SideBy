/**
 * Hand-written copy for proactive discoveries ("We found something for you").
 *
 * Every kind has several variants per language so the same message is never
 * repeated back to back. Numbers are always written as "Label: 3" instead of
 * "3 things" so Russian/Azerbaijani plural rules never produce wrong grammar.
 * Placeholders: {pair} "A vs B", {mid} a shared entity, {n} {days} {gap} {votes}.
 * Limits (per locale, enforced by tests): title ≤ 45, body ≤ 110, cta ≤ 24.
 */
import type { EngagementLocale, Rng } from "./engagement-planner.js";

export const DISCOVERY_KINDS = [
  "facts_changed",
  "stale_refresh",
  "close_call",
  "bridge_pair",
  "public_trending",
  "saved_shortlist",
  "thin_evidence",
  "follow_up",
] as const;
export type DiscoveryKind = (typeof DISCOVERY_KINDS)[number];

export const isDiscoveryKind = (value: unknown): value is DiscoveryKind =>
  typeof value === "string" && (DISCOVERY_KINDS as readonly string[]).includes(value);

export const COPY_LIMITS = { title: 45, body: 110, cta: 24 } as const;

export interface CopyTemplate {
  title: string;
  body: string;
}

interface KindCopy {
  cta: string;
  variants: CopyTemplate[];
}

type LocaleCopy = Record<DiscoveryKind, KindCopy>;

const en: LocaleCopy = {
  facts_changed: {
    cta: "See what changed",
    variants: [
      { title: "{pair}: new facts", body: "A refresh found updates. Changed facts: {n}. See what moved." },
      { title: "Something moved in {pair}", body: "Sources differ from your first run. Changed facts: {n}." },
      { title: "{pair} has updates", body: "Newly checked sources differ from before. Changed facts: {n}." },
    ],
  },
  stale_refresh: {
    cta: "Refresh it",
    variants: [
      { title: "{pair} may be stale", body: "Last checked {days} days ago. Refresh to see if sources have changed." },
      { title: "Still current? {pair}", body: "Days since the last check: {days}. A refresh takes about a minute." },
      { title: "Time to recheck {pair}", body: "Your last check was {days} days ago, and sources move. Open it to refresh." },
    ],
  },
  close_call: {
    cta: "Take a second look",
    variants: [
      { title: "{pair} is a close call", body: "Scores differ by only {gap}%. It may come down to what matters most to you." },
      { title: "Too close to call: {pair}", body: "The scores are {gap}% apart. Check the details before you decide." },
      { title: "A tight race in {pair}", body: "Scores are within {gap}% of each other. Worth a second look at the trade-offs." },
    ],
  },
  bridge_pair: {
    cta: "Compare them",
    variants: [
      { title: "{pair} is ready to explore", body: "You've compared {mid} with both. Put them head to head." },
      { title: "Next up: {pair}", body: "Both came up in your research next to {mid}. Compare them directly." },
      { title: "Never compared: {pair}", body: "{mid} links them in your history, but they've never met. Try it." },
    ],
  },
  public_trending: {
    cta: "Take a look",
    variants: [
      { title: "A public comparison for you", body: "{pair} is getting attention. Community votes: {votes}." },
      { title: "Worth a look: {pair}", body: "A public comparison in a field you research. Community votes: {votes}." },
      { title: "People weigh in on {pair}", body: "Public, sourced and open to read. Community votes: {votes}." },
    ],
  },
  saved_shortlist: {
    cta: "Pick it back up",
    variants: [
      { title: "Still deciding on {pair}?", body: "You saved it and it hasn't changed in {days} days. Pick it back up?" },
      { title: "{pair} is still saved", body: "Not updated in {days} days. Open it to finish your decision." },
      { title: "Back to your shortlist", body: "{pair} has waited {days} days. Open it to decide or refresh the facts." },
    ],
  },
  thin_evidence: {
    cta: "Strengthen it",
    variants: [
      { title: "{pair} rests on few sources", body: "Sources found: {n}. A refresh can look for more evidence." },
      { title: "Thin evidence: {pair}", body: "Sources behind this verdict: {n}. Refresh to search for more." },
      { title: "Add evidence to {pair}", body: "Sources found: {n}. More evidence makes the verdict firmer." },
    ],
  },
  follow_up: {
    cta: "Ask a follow-up",
    variants: [
      { title: "Ask more about {pair}", body: "Follow-ups use the sources already gathered. You haven't asked one yet." },
      { title: "Questions on {pair}?", body: "Ask a follow-up and get an answer from the same sources. It takes seconds." },
      { title: "Dig deeper into {pair}", body: "You haven't asked a follow-up yet. Answers cite the research you already have." },
    ],
  },
};

const ru: LocaleCopy = {
  facts_changed: {
    cta: "Что изменилось",
    variants: [
      { title: "{pair}: новые данные", body: "Обновление нашло изменения. Изменено фактов: {n}. Посмотрите, что сдвинулось." },
      { title: "Что-то изменилось: {pair}", body: "Источники отличаются от первого запуска. Изменено фактов: {n}." },
      { title: "Обновления в {pair}", body: "Свежие источники расходятся с прежними. Изменено фактов: {n}." },
    ],
  },
  stale_refresh: {
    cta: "Обновить",
    variants: [
      { title: "{pair}: данные устарели?", body: "Проверено {days} дн. назад. Обновите, чтобы сверить источники." },
      { title: "Всё ещё актуально? {pair}", body: "Дней с последней проверки: {days}. Обновление займёт около минуты." },
      { title: "Пора перепроверить {pair}", body: "Последняя проверка была {days} дн. назад, а источники меняются. Откройте и обновите." },
    ],
  },
  close_call: {
    cta: "Взглянуть ещё раз",
    variants: [
      { title: "{pair}: почти ничья", body: "Оценки различаются всего на {gap}%. Многое зависит от ваших приоритетов." },
      { title: "Почти поровну: {pair}", body: "Разрыв в оценках — {gap}%. Изучите детали, прежде чем решать." },
      { title: "Плотная борьба: {pair}", body: "Оценки отличаются не более чем на {gap}%. Стоит ещё раз взвесить компромиссы." },
    ],
  },
  bridge_pair: {
    cta: "Сравнить",
    variants: [
      { title: "{pair}: пора сравнить", body: "Вы уже сравнивали {mid} с каждым из них. Сопоставьте их напрямую." },
      { title: "Дальше: {pair}", body: "Оба встречались в вашем поиске рядом с {mid}. Сравните их напрямую." },
      { title: "Ещё не сравнивали: {pair}", body: "{mid} связывает их в вашей истории, но напрямую они не встречались." },
    ],
  },
  public_trending: {
    cta: "Посмотреть",
    variants: [
      { title: "Публичное сравнение для вас", body: "{pair} привлекает внимание. Голосов сообщества: {votes}." },
      { title: "Стоит заглянуть: {pair}", body: "Публичное сравнение в теме, которую вы изучаете. Голосов сообщества: {votes}." },
      { title: "Сообщество оценивает {pair}", body: "Открыто, с источниками, можно читать. Голосов сообщества: {votes}." },
    ],
  },
  saved_shortlist: {
    cta: "Вернуться",
    variants: [
      { title: "Всё ещё выбираете {pair}?", body: "Вы сохранили сравнение, оно не менялось {days} дн. Вернуться к нему?" },
      { title: "{pair} всё ещё в закладках", body: "Не обновлялось дней: {days}. Откройте и завершите выбор." },
      { title: "Вернитесь к избранному", body: "{pair} ждёт уже {days} дн. Откройте, чтобы решить или обновить данные." },
    ],
  },
  thin_evidence: {
    cta: "Усилить",
    variants: [
      { title: "{pair}: мало источников", body: "Найдено источников: {n}. Обновление может найти больше подтверждений." },
      { title: "Слабая база у {pair}", body: "Источников за этим выводом: {n}. Обновите, чтобы поискать ещё." },
      { title: "Добавьте данных: {pair}", body: "Найдено источников: {n}. Больше подтверждений — надёжнее вердикт." },
    ],
  },
  follow_up: {
    cta: "Задать вопрос",
    variants: [
      { title: "Спросите ещё про {pair}", body: "Уточняющие вопросы используют уже собранные источники. Вы пока не задавали ни одного." },
      { title: "Вопросы по {pair}?", body: "Задайте уточняющий вопрос и получите ответ по тем же источникам. Это быстро." },
      { title: "Копните глубже: {pair}", body: "Вы ещё не задавали вопросов. Ответы опираются на уже готовое исследование." },
    ],
  },
};

const az: LocaleCopy = {
  facts_changed: {
    cta: "Dəyişikliklərə bax",
    variants: [
      { title: "{pair}: yeni məlumat", body: "Yenilənmə dəyişiklik tapdı. Dəyişən faktlar: {n}. Nəyin dəyişdiyinə baxın." },
      { title: "Nəsə dəyişib: {pair}", body: "Mənbələr ilk işə salmanızdan fərqlənir. Dəyişən faktlar: {n}." },
      { title: "{pair} üçün yenilik var", body: "Təzə yoxlanmış mənbələr əvvəlkilərdən fərqlənir. Dəyişən faktlar: {n}." },
    ],
  },
  stale_refresh: {
    cta: "Yenilə",
    variants: [
      { title: "{pair} köhnələ bilər", body: "Son yoxlama {days} gün əvvəl olub. Mənbələri yoxlamaq üçün yeniləyin." },
      { title: "Hələ də aktualdır? {pair}", body: "Son yoxlamadan keçən gün: {days}. Yeniləmə təxminən bir dəqiqə çəkir." },
      { title: "{pair}: yenidən yoxlayın", body: "Son yoxlama {days} gün əvvəl idi, mənbələr isə dəyişir. Açıb yeniləyin." },
    ],
  },
  close_call: {
    cta: "Yenidən baxın",
    variants: [
      { title: "{pair}: baş-başa gedir", body: "Qiymətlər cəmi {gap}% fərqlənir. Qərar sizin üçün nəyin vacib olduğundan asılı ola bilər." },
      { title: "Çox yaxındır: {pair}", body: "Qiymətlər arasında fərq {gap}%-dir. Qərar verməzdən əvvəl detallara baxın." },
      { title: "Sıx rəqabət: {pair}", body: "Qiymətlər bir-birindən ən çoxu {gap}% fərqlənir. Güzəştlərə bir də nəzər salın." },
    ],
  },
  bridge_pair: {
    cta: "Müqayisə et",
    variants: [
      { title: "{pair} araşdırmağa hazırdır", body: "{mid} ilə hər ikisini müqayisə etmisiniz. İndi onları birbaşa üz-üzə qoyun." },
      { title: "Növbəti: {pair}", body: "Hər ikisi araşdırmanızda {mid} ilə yanaşı çıxıb. Birbaşa müqayisə edin." },
      { title: "Müqayisə olunmayıb: {pair}", body: "Tarixçənizdə onları {mid} bağlayır, amma birbaşa üz-üzə gəlməyiblər." },
    ],
  },
  public_trending: {
    cta: "Baxın",
    variants: [
      { title: "Sizə uyğun açıq müqayisə", body: "{pair} diqqət çəkir. İcma səsləri: {votes}." },
      { title: "Baxmağa dəyər: {pair}", body: "Araşdırdığınız sahədə açıq müqayisə. İcma səsləri: {votes}." },
      { title: "İcma {pair} üzrə səs verir", body: "Açıq, mənbələrlə və oxumağa hazırdır. İcma səsləri: {votes}." },
    ],
  },
  saved_shortlist: {
    cta: "Davam et",
    variants: [
      { title: "{pair} hələ də seçimdir?", body: "Müqayisəni saxlamısınız, {days} gündür yenilənməyib. Davam edək?" },
      { title: "{pair} hələ də saxlanılıb", body: "{days} gündür yenilənməyib. Qərarı tamamlamaq üçün açın." },
      { title: "Siyahınıza qayıdın", body: "{pair} {days} gündür gözləyir. Açıb qərar verin və ya faktları yeniləyin." },
    ],
  },
  thin_evidence: {
    cta: "Gücləndir",
    variants: [
      { title: "{pair}: mənbə azdır", body: "Tapılan mənbələr: {n}. Yeniləmə əlavə sübut tapa bilər." },
      { title: "Sübut azdır: {pair}", body: "Bu nəticənin arxasındakı mənbələr: {n}. Daha çoxunu axtarmaq üçün yeniləyin." },
      { title: "{pair} üçün sübut əlavə edin", body: "Tapılan mənbələr: {n}. Sübut çoxaldıqca yekun etibarlı olur." },
    ],
  },
  follow_up: {
    cta: "Sual ver",
    variants: [
      { title: "{pair} haqda daha çox soruşun", body: "Əlavə suallar artıq toplanmış mənbələrdən istifadə edir. Hələ sual verməmisiniz." },
      { title: "{pair} üzrə sualınız var?", body: "Əlavə sual verin, cavab eyni mənbələrdən gələcək. Bir neçə saniyə çəkir." },
      { title: "{pair} üzrə dərinə gedin", body: "Hələ əlavə sual verməmisiniz. Cavablar artıq hazır olan araşdırmaya istinad edir." },
    ],
  },
};

export const DISCOVERY_COPY: Record<EngagementLocale, LocaleCopy> = { en, ru, az };

export const variantCount = (locale: EngagementLocale, kind: DiscoveryKind): number =>
  DISCOVERY_COPY[locale][kind].variants.length;

/**
 * Picks a variant index that differs from the one this user saw last for the
 * kind (and, when possible, from the last one shown for any kind).
 */
export function pickVariant(
  locale: EngagementLocale,
  kind: DiscoveryKind,
  lastForKind: number | null | undefined,
  rng: Rng,
  lastAny?: number | null,
): number {
  const count = variantCount(locale, kind);
  const all = Array.from({ length: count }, (_, index) => index);
  const fresh = all.filter((index) => index !== lastForKind);
  const strict = fresh.filter((index) => index !== lastAny);
  const pool = strict.length > 0 ? strict : fresh.length > 0 ? fresh : all;
  return pool[Math.min(pool.length - 1, Math.floor(rng() * pool.length))];
}

export interface CopyVars {
  a?: string;
  b?: string;
  mid?: string;
  n?: number;
  days?: number;
  gap?: string;
  votes?: number;
}

export interface RenderedDiscoveryCopy {
  title: string;
  body: string;
  cta: string;
}

const ELLIPSIS = "…";
const PLACEHOLDER_RE = /\{(pair|mid|n|days|gap|votes)\}/g;

const clipName = (name: string, max: number): string => {
  const clean = name.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, Math.max(1, max - 1)).trimEnd()}${ELLIPSIS}`;
};

/** Hard clip for the (never expected) case that fixed text alone exceeds a limit. */
const clipText = (value: string, max: number): string =>
  value.length <= max ? value : `${value.slice(0, Math.max(0, max - 1)).trimEnd()}${ELLIPSIS}`;

/** Water-filling: short names keep their full length, long ones share what is left. */
function allocateBudgets(lengths: number[], available: number): number[] {
  const budgets = lengths.map(() => 0);
  let remaining = Math.max(available, lengths.length * 5);
  let open = lengths.map((_, index) => index);
  while (open.length > 0) {
    const share = Math.floor(remaining / open.length);
    const fits = open.filter((index) => lengths[index] <= share);
    if (fits.length === 0) {
      for (const index of open) budgets[index] = Math.max(5, share);
      break;
    }
    for (const index of fits) {
      budgets[index] = lengths[index];
      remaining -= lengths[index];
    }
    open = open.filter((index) => !fits.includes(index));
  }
  return budgets;
}

function renderField(template: string, vars: CopyVars, limit: number): string {
  const names = {
    a: (vars.a ?? "").replace(/\s+/g, " ").trim(),
    b: (vars.b ?? "").replace(/\s+/g, " ").trim(),
    mid: (vars.mid ?? "").replace(/\s+/g, " ").trim(),
  };
  const scalars: Record<string, string> = {
    n: String(vars.n ?? 0),
    days: String(vars.days ?? 0),
    gap: vars.gap ?? "0",
    votes: String(vars.votes ?? 0),
  };

  // Reserve room for fixed text and numbers, then share what is left between
  // the entity names so a long product name never pushes copy past the limit.
  let fixed = template.length;
  const slots: Array<"a" | "b" | "mid"> = [];
  let overhead = 0;
  for (const match of template.matchAll(PLACEHOLDER_RE)) {
    const key = match[1];
    fixed -= match[0].length;
    if (key === "pair") {
      slots.push("a", "b");
      overhead += 4;
    } else if (key === "mid") {
      slots.push("mid");
    } else {
      fixed += scalars[key].length;
    }
  }
  const budgets = allocateBudgets(
    slots.map((slot) => names[slot].length),
    limit - fixed - overhead,
  );
  let cursor = 0;
  const next = () => budgets[cursor++];

  const rendered = template.replace(PLACEHOLDER_RE, (_match, key: string) => {
    if (key === "pair") {
      const left = clipName(names.a, next());
      const right = clipName(names.b, next());
      return `${left} vs ${right}`;
    }
    if (key === "mid") return clipName(names.mid, next());
    return scalars[key];
  });
  return clipText(rendered, limit);
}

export function renderDiscoveryCopy(
  locale: EngagementLocale,
  kind: DiscoveryKind,
  variant: number,
  vars: CopyVars,
): RenderedDiscoveryCopy {
  const entry = DISCOVERY_COPY[locale][kind];
  const template = entry.variants[variant] ?? entry.variants[0];
  return {
    title: renderField(template.title, vars, COPY_LIMITS.title),
    body: renderField(template.body, vars, COPY_LIMITS.body),
    cta: entry.cta,
  };
}

/** One decimal, with the decimal comma Russian and Azerbaijani readers expect. */
export const formatGap = (percent: number, locale: EngagementLocale): string => {
  const text = percent.toFixed(1);
  return locale === "en" ? text : text.replace(".", ",");
};
