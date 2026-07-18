import IORedis from "ioredis";
import { Queue } from "bullmq";
import { env } from "./env";

export function requireRedisUrl(): string {
  const url = env.REDIS_URL ?? process.env.REDIS_URL;
  if (!url) {
    throw new Error("REDIS_URL не задан. Нужен Redis для очередей уведомлений.");
  }
  return url;
}

export function getRedisConnection() {
  return new IORedis(requireRedisUrl(), {
    maxRetriesPerRequest: null, // рекомендовано BullMQ
    enableReadyCheck: false,
  });
}

export type TelegramSendJob = {
  deliveryId: string;
  chatId: string;
  text: string;
  replyMarkup?: unknown;
};

export function createTelegramQueue() {
  const connection = getRedisConnection();
  return new Queue<TelegramSendJob, unknown, "send">("telegram", { connection });
}

export type MaxSendJob = {
  deliveryId: string;
  chatId: string; // numeric string, because we store it in DB as varchar
  text: string;
  attachments?: unknown;
};

export function createMaxQueue() {
  const connection = getRedisConnection();
  return new Queue<MaxSendJob, unknown, "send">("max", { connection });
}

export type NotificationsJob =
  | {
      type: "class_reminder_60m";
      organizationId: string;
      eventId: string;
    }
  | {
      type: "class_reminder";
      organizationId: string;
      eventId: string;
      hoursBefore: number; // 1..12
    }
  | {
      type: "absence_marked";
      organizationId: string;
      attendanceId: string;
    }
  | {
      type: "payment_received";
      organizationId: string;
      paymentId: string;
    }
  | {
      type: "document_uploaded";
      organizationId: string;
      documentId: string;
    };

export function createNotificationsQueue() {
  const connection = getRedisConnection();
  return new Queue<NotificationsJob>("notifications", { connection });
}


