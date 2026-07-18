import { NotificationBell } from "./notification-bell";
import type { UserRole } from "./app-sidebar";
import { useQuery } from "@tanstack/react-query";
import { client } from "@/lib/api";

interface NotificationBellContainerProps {
  role: UserRole;
}

export function NotificationBellContainer({ role }: NotificationBellContainerProps) {
  const api = client as any;

  const { data: unread, refetch: refetchUnread } = useQuery({
    queryKey: ["in-app-notifications", "unread-count"],
    queryFn: async () => {
      const res = await api.api["in-app-notifications"]["unread-count"].$get();
      if (!res.ok) return { unread: 0 };
      return (await res.json()) as { unread: number };
    },
    // Чуть чаще, чтобы индикатор появлялся/пропадал почти сразу без вебсокетов
    refetchInterval: 15_000,
    refetchIntervalInBackground: true,
    refetchOnWindowFocus: true,
  });

  const { data: list, refetch: refetchList } = useQuery({
    queryKey: ["in-app-notifications", "list"],
    queryFn: async () => {
      const res = await api.api["in-app-notifications"].$get({ query: { limit: "50", offset: "0" } as any });
      if (!res.ok) return { items: [] as any[] };
      return (await res.json()) as { items: any[] };
    },
    refetchInterval: 30_000,
    refetchIntervalInBackground: true,
    refetchOnWindowFocus: true,
  });

  const notifications = (list?.items ?? []).map((n) => ({
    id: n.id,
    title: n.title,
    message: n.message,
    time: new Date(n.createdAt).toLocaleString("ru-RU"),
    isRead: Boolean(n.readAt),
    actionUrl: n.actionUrl ?? undefined,
  }));

  const refetchAll = () => {
    // ignore returned promises
    void refetchUnread();
    void refetchList();
  };

  return (
    <NotificationBell
      notifications={notifications}
      unreadCountOverride={unread?.unread ?? undefined}
      onOpen={refetchAll}
    />
  );
}
