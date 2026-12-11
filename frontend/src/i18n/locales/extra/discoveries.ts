/**
 * Strings for scope "discoveries" ("We found something for you": card, toast, settings).
 * The discovery title, body and action label are written server-side per
 * language (api/_lib/discovery-copy.ts); only chrome lives here.
 * `az` and `ru` must define exactly the keys of `en` (enforced by the type below).
 */
export const en = {
  "discoveries.kicker": "We found something for you",
  "discoveries.region": "A discovery from your research",
  "discoveries.dismiss": "Dismiss this discovery",
  "discoveries.notInterested": "Not interested",
  "discoveries.notInterestedDone": "Got it. We'll show fewer like this.",
  "discoveries.notInterestedFailed": "Couldn't save that. Try again in a moment.",
  "discoveries.reason": "Why you're seeing this",
  "discoveries.reason.facts_changed": "A refresh of your comparison found changes",
  "discoveries.reason.stale_refresh": "Your comparison hasn't been checked in a while",
  "discoveries.reason.close_call": "The scores in your comparison are very close",
  "discoveries.reason.bridge_pair": "Built from comparisons you've already run",
  "discoveries.reason.public_trending": "A public comparison in a field you research",
  "discoveries.reason.saved_shortlist": "You saved this comparison",
  "discoveries.reason.thin_evidence": "Your comparison has few sources",
  "discoveries.reason.follow_up": "You haven't asked a follow-up yet",
  "discoveries.setting.label": "Discoveries",
  "discoveries.setting.description": "Now and then, point out something real from your own research: changes, close calls, and comparisons you haven't run yet.",
  "discoveries.setting.offHint": "Suggestions are set to Off, so no discoveries will appear.",
  "discoveries.setting.cardTitle": "Discoveries",
  "discoveries.setting.saveFailed": "Couldn't save your Discoveries setting",
} as const;

type Keys = keyof typeof en;

export const az: Record<Keys, string> = {
  "discoveries.kicker": "Sizin üçün nəsə tapdıq",
  "discoveries.region": "Araşdırmanızdan bir kəşf",
  "discoveries.dismiss": "Bu kəşfi bağla",
  "discoveries.notInterested": "Maraqlı deyil",
  "discoveries.notInterestedDone": "Başa düşdük. Bu cür təklifləri azaldacağıq.",
  "discoveries.notInterestedFailed": "Yadda saxlamaq alınmadı. Bir azdan yenidən cəhd edin.",
  "discoveries.reason": "Bunu niyə görürsünüz",
  "discoveries.reason.facts_changed": "Müqayisənizin yenilənməsi dəyişiklik tapdı",
  "discoveries.reason.stale_refresh": "Müqayisəniz bir müddətdir yoxlanılmayıb",
  "discoveries.reason.close_call": "Müqayisənizdəki qiymətlər çox yaxındır",
  "discoveries.reason.bridge_pair": "Artıq apardığınız müqayisələrə əsaslanır",
  "discoveries.reason.public_trending": "Araşdırdığınız sahədə açıq müqayisə",
  "discoveries.reason.saved_shortlist": "Bu müqayisəni saxlamısınız",
  "discoveries.reason.thin_evidence": "Müqayisənizdə mənbə azdır",
  "discoveries.reason.follow_up": "Hələ əlavə sual verməmisiniz",
  "discoveries.setting.label": "Kəşflər",
  "discoveries.setting.description": "Vaxtaşırı öz araşdırmanızdan real bir məqamı göstərək: dəyişikliklər, yaxın nəticələr və hələ aparmadığınız müqayisələr.",
  "discoveries.setting.offHint": "Təkliflər «Söndürülüb» vəziyyətindədir, buna görə kəşflər göstərilməyəcək.",
  "discoveries.setting.cardTitle": "Kəşflər",
  "discoveries.setting.saveFailed": "Kəşflər parametrini yadda saxlamaq alınmadı",
};

export const ru: Record<Keys, string> = {
  "discoveries.kicker": "Мы кое-что для вас нашли",
  "discoveries.region": "Находка из вашего исследования",
  "discoveries.dismiss": "Закрыть эту находку",
  "discoveries.notInterested": "Не интересно",
  "discoveries.notInterestedDone": "Поняли. Таких подсказок будет меньше.",
  "discoveries.notInterestedFailed": "Не удалось сохранить. Попробуйте ещё раз чуть позже.",
  "discoveries.reason": "Почему вы это видите",
  "discoveries.reason.facts_changed": "Обновление вашего сравнения нашло изменения",
  "discoveries.reason.stale_refresh": "Ваше сравнение давно не проверялось",
  "discoveries.reason.close_call": "Оценки в вашем сравнении очень близки",
  "discoveries.reason.bridge_pair": "Основано на сравнениях, которые вы уже делали",
  "discoveries.reason.public_trending": "Публичное сравнение в теме, которую вы изучаете",
  "discoveries.reason.saved_shortlist": "Вы сохранили это сравнение",
  "discoveries.reason.thin_evidence": "В вашем сравнении мало источников",
  "discoveries.reason.follow_up": "Вы ещё не задавали уточняющих вопросов",
  "discoveries.setting.label": "Находки",
  "discoveries.setting.description": "Иногда подсказываем что-то настоящее из вашего исследования: изменения, близкие результаты и сравнения, которых вы ещё не делали.",
  "discoveries.setting.offHint": "Подсказки выключены, поэтому находки показываться не будут.",
  "discoveries.setting.cardTitle": "Находки",
  "discoveries.setting.saveFailed": "Не удалось сохранить настройку «Находки»",
};
