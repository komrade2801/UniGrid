import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import type { Activity } from "@shared/schema";
import { addDays } from "date-fns";
import { client } from "@/lib/api";

function getNextGroupDate(dayOfWeek: number): Date {
  const today = new Date();
  const currentDay = today.getDay();
  let daysToAdd = dayOfWeek - currentDay;
  
  if (daysToAdd < 0) {
    daysToAdd += 7;
  }
  
  return addDays(today, daysToAdd);
}

export interface TrainerNotification {
  id: string;
  title: string;
  message: string;
  time: string;
  isRead: boolean;
  actionUrl?: string;
}

export function useTrainerNotifications(): TrainerNotification[] {
  const { data: activities = [] } = useQuery<Activity[]>({
    queryKey: ["activities"],
    queryFn: async () => {
      const response = await client.api.activities.$get();
      if (!response.ok) {
        throw new Error("Failed to fetch activities");
      }
      return await response.json();
    },
  });

  return useMemo(() => {
    const notifications: TrainerNotification[] = [];
    
    // Check for today's classes that need attendance marking
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    
    activities.forEach((activity) => {
      const schedule = activity.scheduleConfig as any;
      const dayOfWeek = schedule?.dayOfWeek ?? schedule?.slots?.[0]?.dayOfWeek;
      const startTime = schedule?.startTime ?? schedule?.slots?.[0]?.startTime;
      const endTime = schedule?.endTime ?? schedule?.slots?.[0]?.endTime;
      
      if (!dayOfWeek || !startTime || !endTime) return;
      
      const nextDate = getNextGroupDate(dayOfWeek);
      const classDate = new Date(nextDate);
      classDate.setHours(0, 0, 0, 0);
      
      if (classDate.getTime() === today.getTime()) {
        notifications.push({
          id: `attendance-${activity.id}`,
          title: "Отметьте посещаемость",
          message: `${activity.name} • ${startTime} - ${endTime}`,
          time: "Сегодня",
          isRead: false,
          actionUrl: `/activities/${activity.id}/attendance`,
        });
      }
    });
    
    return notifications;
  }, [activities]);
}
