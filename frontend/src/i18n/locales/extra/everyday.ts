/**
 * Strings for scope "everyday" (scope comparisons and everyday categories).
 * `az` and `ru` must define exactly the keys of `en` (enforced by the type below).
 */
export const en = {
  "res.scopeMode": "Scope comparison · no winner",
  "res.scopeModeHint": "These options serve different purposes, so SideBy describes what each one covers instead of naming a winner.",
  "auth.backToComparisons": "Back to comparisons",
} as const;

type Keys = keyof typeof en;

export const az: Record<Keys, string> = {
  "res.scopeMode": "Əhatə müqayisəsi · qalib yoxdur",
  "res.scopeModeHint": "Bu seçimlər fərqli məqsədlərə xidmət edir, ona görə SideBy qalib seçmək əvəzinə hər birinin nəyi əhatə etdiyini təsvir edir.",
  "auth.backToComparisons": "Müqayisələrə qayıt",
};

export const ru: Record<Keys, string> = {
  "res.scopeMode": "Сравнение охвата · без победителя",
  "res.scopeModeHint": "Эти варианты решают разные задачи, поэтому SideBy описывает, что охватывает каждый, вместо выбора победителя.",
  "auth.backToComparisons": "Назад к сравнениям",
};
