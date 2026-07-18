import { Bot } from "@maxhub/max-bot-api";
import { env } from "./env";

let botSingleton: Bot | null = null;

export function requireMaxBotToken(): string {
  const token = env.MAX_BOT_TOKEN ?? process.env.MAX_BOT_TOKEN;
  if (!token) {
    throw new Error("MAX_BOT_TOKEN не задан.");
  }
  return token;
}

function getBot(): Bot {
  if (!botSingleton) {
    botSingleton = new Bot(requireMaxBotToken());
  }
  return botSingleton;
}

export async function maxSendMessage(args: {
  chatId: string; // numeric string
  text: string;
  attachments?: unknown;
}) {
  const chatIdNum = Number(args.chatId);
  if (!Number.isFinite(chatIdNum)) {
    throw new Error(`MAX sendMessage failed: invalid chatId "${args.chatId}"`);
  }

  const bot = getBot();
  const extra = args.attachments ? ({ attachments: args.attachments } as any) : undefined;
  // sendMessageToChat returns Message
  return await bot.api.sendMessageToChat(chatIdNum, args.text, extra);
}


