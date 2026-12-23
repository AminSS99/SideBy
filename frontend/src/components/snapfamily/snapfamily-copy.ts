export type SnapFamilyPlan = "pulse" | "core" | "orbit";
export type SnapFamilyApp = "cockpit" | "orizonte" | "sideby" | "rallia";

export const SNAPFAMILY_PLANS: Record<SnapFamilyPlan, { name: string; price: string }> = {
  pulse: { name: "Pulse", price: "$9" },
  core: { name: "Core", price: "$19" },
  orbit: { name: "Orbit", price: "$39.99" },
};

export const isSnapFamilyPlan = (value: unknown): value is SnapFamilyPlan =>
  value === "pulse" || value === "core" || value === "orbit";

const en = {
  title: "Welcome to SnapFamily",
  intro: "Your {plan} plan is active. One subscription covers all four apps.",
  terms: "{plan} is {price}/month plus taxes and renews until cancelled. Billing dates are in Cockpit.",
  // Only Pulse has a trial, and this app is not told whether the customer used it.
  termsTrial: "{plan} is {price}/month plus taxes after any free trial, and renews until cancelled. Billing dates are in Cockpit.",
  primary: "Continue to {app}",
  secondary: "Turn apps on in Cockpit",
  close: "Close",
  open: "Open {app}",
  here: "You are here",
  lines: {
    cockpit: "Your plan, people and billing",
    orizonte: "Subscriptions and renewals",
    sideby: "Comparisons with sources",
    rallia: "Events and RSVPs",
  } as Record<SnapFamilyApp, string>,
};

const ru: typeof en = {
  title: "Добро пожаловать в SnapFamily",
  intro: "Тариф {plan} активен. Одна подписка на все четыре приложения.",
  terms: "{plan} стоит {price} в месяц плюс налоги и продлевается до отмены. Даты списаний указаны в Cockpit.",
  termsTrial:
    "{plan} стоит {price} в месяц плюс налоги после пробного периода, если он есть, и продлевается до отмены. Даты списаний указаны в Cockpit.",
  primary: "Продолжить в {app}",
  secondary: "Включить приложения в Cockpit",
  close: "Закрыть",
  open: "Открыть {app}",
  here: "Вы здесь",
  lines: {
    cockpit: "Тариф, команда и оплата",
    orizonte: "Подписки и продления",
    sideby: "Сравнения с источниками",
    rallia: "События и ответы гостей",
  },
};

const az: typeof en = {
  title: "SnapFamily-\u2060yə xoş gəldiniz",
  intro: "{plan} planınız aktivdir. Bir abunəlik dörd tətbiqin hamısını əhatə edir.",
  terms: "{plan} ayda {price} və vergilərdir, ləğv edilənə qədər yenilənir. Ödəniş tarixləri Cockpit-dədir.",
  termsTrial:
    "{plan} pulsuz sınaqdan sonra (varsa) ayda {price} və vergilərdir, ləğv edilənə qədər yenilənir. Ödəniş tarixləri Cockpit-dədir.",
  primary: "{app} tətbiqinə davam et",
  secondary: "Tətbiqləri Cockpit-də aktiv et",
  close: "Bağla",
  open: "{app} tətbiqini aç",
  here: "Buradasınız",
  lines: {
    cockpit: "Plan, komanda və ödənişlər",
    orizonte: "Abunəliklər və yenilənmələr",
    sideby: "Mənbəli müqayisələr",
    rallia: "Tədbirlər və qonaq cavabları",
  },
};

const de: typeof en = {
  title: "Willkommen bei SnapFamily",
  intro: "Der Tarif {plan} ist aktiv. Ein Abo für alle vier Apps.",
  terms: "{plan} kostet {price} im Monat zzgl. Steuern und verlängert sich bis zur Kündigung. Abrechnungstermine stehen in Cockpit.",
  termsTrial:
    "{plan} kostet nach einer etwaigen Testphase {price} im Monat zzgl. Steuern und verlängert sich bis zur Kündigung. Abrechnungstermine stehen in Cockpit.",
  primary: "Weiter zu {app}",
  secondary: "Apps in Cockpit aktivieren",
  close: "Schließen",
  open: "{app} öffnen",
  here: "Hier bist du gerade",
  lines: {
    cockpit: "Tarif, Team und Abrechnung",
    orizonte: "Abos und Verlängerungen",
    sideby: "Vergleiche mit Quellen",
    rallia: "Events und Zusagen",
  },
};

const COPY: Record<string, typeof en> = { en, ru, az, de };

export const snapFamilyCopy = (lang: string) => COPY[lang] ?? en;

export const fillCopy = (template: string, values: Record<string, string>) =>
  template.replace(/\{(\w+)\}/g, (match, key: string) => values[key] ?? match);
