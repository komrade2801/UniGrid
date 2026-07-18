import { Keyboard } from "@maxhub/max-bot-api";

export function mainMenu(enabled: boolean) {
  const toggleText = enabled ? "🔔 Уведомления: ВКЛ" : "🔕 Уведомления: ВЫКЛ";
  const toggleCb = enabled ? "toggle:off" : "toggle:on";

  return Keyboard.inlineKeyboard([
    [Keyboard.button.callback("📌 Статус привязки", "status")],
    [Keyboard.button.callback(toggleText, toggleCb)],
    [Keyboard.button.callback("❌ Отвязать MAX", "revoke", { intent: "negative" })],
  ]);
}


