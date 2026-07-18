import { Bell } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useState, useEffect } from "react";
import { client } from "@/lib/api";

interface Notification {
  id: string;
  title: string;
  message: string;
  time: string;
  isRead: boolean;
  actionUrl?: string;
}

interface NotificationBellProps {
  notifications: Notification[];
  unreadCountOverride?: number;
  onOpen?: () => void;
}

export function NotificationBell({ notifications, unreadCountOverride, onOpen }: NotificationBellProps) {
  const [notifs, setNotifs] = useState(notifications);
  const [unreadAdjust, setUnreadAdjust] = useState(0);
  const computedUnread = notifs.filter((n) => !n.isRead).length;
  const baseUnread = unreadCountOverride ?? computedUnread;
  const unreadCount = Math.max(0, baseUnread + unreadAdjust);
  const api = client as any;

  // Update local state when notifications prop changes
  useEffect(() => {
    setNotifs(notifications);
    setUnreadAdjust(0);
  }, [notifications]);

  const markAllAsRead = () => {
    setNotifs((prev) => {
      const unreadInList = prev.filter((n) => !n.isRead).length;
      // Сразу убираем счётчик даже если он приходит как unreadCountOverride из запроса
      setUnreadAdjust((d) => d - Math.max(0, unreadCountOverride ?? unreadInList));
      return prev.map((n) => ({ ...n, isRead: true }));
    });
    api.api["in-app-notifications"]["read-all"].$patch().catch(() => undefined);
  };

  return (
    <Popover
      onOpenChange={(open) => {
        if (open) onOpen?.();
      }}
    >
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" className="relative" data-testid="button-notifications">
          <Bell className="h-5 w-5" />
          {unreadCount > 0 && (
            <span className="absolute -top-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full bg-destructive text-[10px] text-destructive-foreground">
              {unreadCount}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-80 p-0" align="end">
        <div className="flex items-center justify-between border-b p-4">
          <h3 className="font-semibold">Уведомления</h3>
          {unreadCount > 0 && (
            <Button
              variant="ghost"
              size="sm"
              onClick={markAllAsRead}
              data-testid="button-mark-all-read"
            >
              Прочитать все
            </Button>
          )}
        </div>
        <ScrollArea className="h-80">
          {notifs.length === 0 ? (
            <div className="p-8 text-center text-sm text-muted-foreground">
              Нет уведомлений
            </div>
          ) : (
            <div className="divide-y">
              {notifs.map((notification) => (
                <div
                  key={notification.id}
                  className={`p-4 ${!notification.isRead ? "bg-muted/50" : ""}`}
                  data-testid={`notification-${notification.id}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex-1">
                      <p className="text-sm font-medium">{notification.title}</p>
                      <p className="text-sm text-muted-foreground mt-1">
                        {notification.message}
                      </p>
                      <p className="text-xs text-muted-foreground mt-2">
                        {notification.time}
                      </p>
                    </div>
                    {!notification.isRead && <div className="h-2 w-2 rounded-full bg-primary mt-1" />}
                  </div>
                </div>
              ))}
            </div>
          )}
        </ScrollArea>
      </PopoverContent>
    </Popover>
  );
}
