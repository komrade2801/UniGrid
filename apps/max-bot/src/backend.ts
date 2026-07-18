export class BackendClient {
  constructor(
    private readonly baseUrl: string,
    private readonly secret: string
  ) {}

  private async post<T>(path: string, body: unknown): Promise<T> {
    const res = await fetch(`${this.baseUrl}${path}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-max-bot-secret": this.secret,
      },
      body: JSON.stringify(body),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg =
        data && typeof data === "object" && "error" in data
          ? String((data as any).error)
          : `Backend error ${res.status}`;
      throw new Error(msg);
    }
    return data as T;
  }

  link(args: {
    token: string;
    chatId: number;
    maxUserId: number;
    username: string | null;
    name: string;
  }) {
    return this.post<{ success: boolean }>("/api/max/bot/link", {
      token: args.token,
      chatId: String(args.chatId),
      maxUserId: String(args.maxUserId),
      username: args.username,
      name: args.name,
    });
  }

  status(args: { chatId: number }) {
    return this.post<{ linked: boolean; enabled?: boolean }>("/api/max/bot/status", {
      chatId: String(args.chatId),
    });
  }

  setEnabled(args: { chatId: number; enabled: boolean }) {
    return this.post<{ linked: boolean; enabled: boolean }>("/api/max/bot/preferences", {
      chatId: String(args.chatId),
      enabled: args.enabled,
    });
  }

  revoke(args: { chatId: number }) {
    return this.post<{ success: boolean }>("/api/max/bot/revoke", {
      chatId: String(args.chatId),
    });
  }

  attendanceResponse(args: { chatId: number; attendanceId: string; type: "illness" | "late" | "ok" }) {
    return this.post<{ success: boolean }>("/api/max/bot/attendance-response", {
      chatId: String(args.chatId),
      attendanceId: args.attendanceId,
      type: args.type,
    });
  }
}


