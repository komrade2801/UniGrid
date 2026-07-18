import { Bot } from "@maxhub/max-bot-api";
import { loadConfig } from "./config";
import { BackendClient } from "./backend";
import { mainMenu } from "./keyboards";

const cfg = loadConfig();
const bot = new Bot(cfg.botToken);
const backend = new BackendClient(cfg.backendUrl, cfg.botApiSecret);

bot.catch(async (err) => {
  console.error("[MAX bot] unhandled error:", err);
});

function startInstructionText() {
  return (
    "Чтобы привязать аккаунт:\n\n" +
    "1) Откройте сайт → Профиль → MAX → «Привязать MAX»\n" +
    "2) Перейдите по ссылке и нажмите Start\n\n" +
    "После привязки появятся кнопки управления."
  );
}

function extractStartTokenFromText(text: string): string | null {
  const match = text.trim().match(/^\/start(?:\s+(.+))?$/i);
  if (!match) return null;
  const token = (match[1] ?? "").trim();
  return token || "";
}

async function handleStart(args: { ctx: any; chatId: number; userId?: number; username?: string | null; name?: string; token?: string }) {
  const { ctx, chatId } = args;
  const userId = args.userId;
  const username = args.username ?? null;
  const name = args.name ?? "";

  const token = (args.token ?? "").trim();

  if (token) {
    if (!userId) {
      await ctx.reply("❌ Не удалось определить пользователя для привязки. Попробуйте ещё раз.");
      return;
    }
    try {
      await backend.link({
        token,
        chatId,
        maxUserId: userId,
        username,
        name,
      });
      const status = await backend.status({ chatId });
      const enabled = Boolean(status.enabled ?? true);
      await ctx.reply("✅ Аккаунт привязан. Управление уведомлениями — кнопками ниже.", {
        attachments: [mainMenu(enabled)],
      });
      return;
    } catch (e) {
      await ctx.reply(
        `❌ Не удалось привязать аккаунт: ${e instanceof Error ? e.message : String(e)}\n\n` +
          "Откройте ссылку привязки заново из профиля на сайте и нажмите Start ещё раз."
      );
      return;
    }
  }

  // Без токена — показываем статус/инструкцию
  try {
    const status = await backend.status({ chatId });
    const linked = Boolean(status.linked);
    const enabled = Boolean(status.enabled ?? true);
    if (linked) {
      await ctx.reply("Вы уже привязаны. Управление — кнопками ниже.", { attachments: [mainMenu(enabled)] });
    } else {
      await ctx.reply(startInstructionText());
    }
  } catch {
    await ctx.reply(startInstructionText());
  }
}

bot.on("bot_started", async (ctx) => {
  const chatId = ctx.chatId;
  const user = ctx.user;

  if (!chatId || !user) {
    return;
  }

  await handleStart({
    ctx,
    chatId,
    userId: user.user_id,
    username: user.username,
    name: user.name,
    token: ctx.startPayload ? String(ctx.startPayload).trim() : "",
  });
});

// Telegram-style: пользователь вручную пишет /start или /start <token>
// Используем встроенный helper Composer.command как в документации MAX.
bot.command(/start/i, async (ctx) => {
  const chatId = ctx.chatId;
  const messageText = ctx.message?.body?.text;
  if (!chatId || typeof messageText !== "string") return;

  const sender = ctx.message?.sender ?? null;
  const userId = sender?.user_id;
  const username = sender?.username ?? null;
  const name = sender?.name ?? "";

  const token = extractStartTokenFromText(messageText) ?? "";
  await handleStart({ ctx, chatId, userId, username, name, token });
});

// На некоторых сценариях MAX может отдавать start_payload в событии создания чата
bot.on("message_chat_created", async (ctx) => {
  const chatId = ctx.chatId;
  if (!chatId) return;
  const startPayload = (ctx.update as any)?.start_payload ? String((ctx.update as any).start_payload).trim() : "";
  if (!startPayload) return;
  // user может отсутствовать в этом update; просим пользователя нажать /start, если не можем привязать
  await ctx.reply("👋 Получен токен запуска. Если привязка не завершилась автоматически, напишите /start в этот чат.");
});

bot.action("status", async (ctx) => {
  await ctx.answerOnCallback({ notification: "Ок" });
  if (!ctx.chatId) return;
  const status = await backend.status({ chatId: ctx.chatId });
  const linked = Boolean(status.linked);
  const enabled = Boolean(status.enabled ?? true);
  await ctx.reply(
    `Статус: ${linked ? "привязан" : "не привязан"}\n` + `MAX-уведомления: ${enabled ? "ВКЛ" : "ВЫКЛ"}`,
    linked ? { attachments: [mainMenu(enabled)] } : undefined
  );
});

bot.action(/toggle:(on|off)/, async (ctx) => {
  await ctx.answerOnCallback({ notification: "Принято" });
  if (!ctx.chatId) return;
  const desired = ctx.match?.[1] === "on";
  const status = await backend.setEnabled({ chatId: ctx.chatId, enabled: desired });
  await ctx.reply(`Готово. MAX-уведомления теперь ${status.enabled ? "ВКЛ" : "ВЫКЛ"}.`, { attachments: [mainMenu(status.enabled)] });
});

bot.action("revoke", async (ctx) => {
  await ctx.answerOnCallback({ notification: "Ок" });
  if (!ctx.chatId) return;
  await backend.revoke({ chatId: ctx.chatId });
  await ctx.reply("❌ Привязка удалена. Чтобы привязать снова — сделайте это через сайт (Профиль → MAX).");
});

bot.action(/^att:([^:]+):(illness|late|ok)$/, async (ctx) => {
  await ctx.answerOnCallback({ notification: "Принято" });
  if (!ctx.chatId) return;

  const attendanceId = ctx.match?.[1];
  const type = ctx.match?.[2] as "illness" | "late" | "ok" | undefined;
  if (!attendanceId || !type) {
    await ctx.reply("Не удалось обработать действие. Попробуйте ещё раз.");
    return;
  }

  try {
    await backend.attendanceResponse({ chatId: ctx.chatId, attendanceId, type });
    const text =
      type === "ok"
        ? "Принято ✅"
        : type === "late"
          ? "Принято. Сообщили тренеру и администратору об опоздании ⏳"
          : "Принято. Сообщили тренеру и администратору о болезни 🤒";
    await ctx.reply(text);
  } catch (e) {
    await ctx.reply(`Ошибка: ${e instanceof Error ? e.message : String(e)}`);
  }
});

bot.start({
  // Явно указываем, какие обновления нам нужны, чтобы /start (message_created) точно прилетал.
  allowedUpdates: ["bot_started", "message_created", "message_callback", "message_chat_created"],
});


