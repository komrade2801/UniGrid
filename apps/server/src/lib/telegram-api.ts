import { env } from "./env";

export function requireTelegramBotToken(): string {
  const token = env.TELEGRAM_BOT_TOKEN ?? process.env.TELEGRAM_BOT_TOKEN;
  if (!token) {
    throw new Error("TELEGRAM_BOT_TOKEN не задан.");
  }
  return token;
}

export function requireTelegramBotUsername(): string {
  const username = env.TELEGRAM_BOT_USERNAME ?? process.env.TELEGRAM_BOT_USERNAME;
  if (!username) {
    throw new Error("TELEGRAM_BOT_USERNAME не задан (нужен для ссылки привязки t.me/... ?start=...).");
  }
  return username.replace(/^@/, "");
}

export async function telegramSendMessage(args: {
  chatId: string;
  text: string;
  botToken?: string;
  replyMarkup?: unknown;
}) {
  const botToken = args.botToken ?? requireTelegramBotToken();
  const url = `https://api.telegram.org/bot${botToken}/sendMessage`;

  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      chat_id: args.chatId,
      text: args.text,
      disable_web_page_preview: true,
      ...(args.replyMarkup ? { reply_markup: args.replyMarkup } : {}),
    }),
  });

  const json = await res.json().catch(() => null);
  if (!res.ok) {
    const msg = (json && typeof json === "object" && "description" in json)
      ? String((json as any).description)
      : `HTTP ${res.status}`;
    throw new Error(`Telegram sendMessage failed: ${msg}`);
  }

  return json;
}


