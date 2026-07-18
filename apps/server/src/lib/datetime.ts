import { env } from "./env.js";

function getAppTimeZone(): string | undefined {
  return env.APP_TIMEZONE ?? process.env.APP_TIMEZONE;
}

/**
 * Форматирует дату/время для пользовательских уведомлений (RU).
 * Используется в Telegram/MAX сообщениях и в истории уведомлений.
 */
export function formatRuDateTime(value: Date | string | number): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);

  const timeZone = getAppTimeZone();

  const fmt = new Intl.DateTimeFormat("ru-RU", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });

  return fmt.format(date);
}







