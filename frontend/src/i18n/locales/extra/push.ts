/**
 * Strings for scope "push" (installed-app notification opt-in).
 * `az` and `ru` must define exactly the keys of `en` (enforced by the type below).
 */
export const en = {
  "push.prompt.title": "Get notified when research is ready",
  "push.prompt.body": "One alert when a comparison finishes or needs attention. No progress spam.",
  "push.prompt.enable": "Turn on",
  "push.prompt.later": "Not now",
  "push.prompt.enabled": "Notifications are on",
  "push.prompt.enabledBody": "We'll alert you when research completes.",
  "push.prompt.failed": "Couldn't turn on notifications",
  "push.prompt.blocked": "Notifications are blocked. Allow them for SideBy in your phone's settings.",
} as const;

type Keys = keyof typeof en;

export const az: Record<Keys, string> = {
  "push.prompt.title": "Araşdırma hazır olanda bildiriş alın",
  "push.prompt.body": "Müqayisə bitəndə və ya diqqət tələb edəndə bir bildiriş. Lazımsız mesaj yoxdur.",
  "push.prompt.enable": "Aktiv et",
  "push.prompt.later": "İndi yox",
  "push.prompt.enabled": "Bildirişlər aktivdir",
  "push.prompt.enabledBody": "Araşdırma tamamlananda sizə xəbər verəcəyik.",
  "push.prompt.failed": "Bildirişləri aktiv etmək alınmadı",
  "push.prompt.blocked": "Bildirişlər bloklanıb. Telefonun parametrlərində SideBy üçün icazə verin.",
};

export const ru: Record<Keys, string> = {
  "push.prompt.title": "Узнавайте, когда исследование готово",
  "push.prompt.body": "Одно уведомление, когда сравнение готово или требует внимания. Без спама.",
  "push.prompt.enable": "Включить",
  "push.prompt.later": "Не сейчас",
  "push.prompt.enabled": "Уведомления включены",
  "push.prompt.enabledBody": "Мы сообщим, когда исследование завершится.",
  "push.prompt.failed": "Не удалось включить уведомления",
  "push.prompt.blocked": "Уведомления заблокированы. Разрешите их для SideBy в настройках телефона.",
};
