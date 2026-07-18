import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { client } from "@/lib/api";
import { apiRequest } from "@/lib/queryClient";
import type { Event } from "@shared/schema";

type EventsFilters = {
  start?: string;
  end?: string;
  activityId?: string;
  participantGroupId?: string;
  groupId?: string;
};

export function useEventsQuery(filters: EventsFilters = {}) {
  const { start, end, activityId, participantGroupId, groupId } = filters;

  return useQuery<Event[]>({
    queryKey: ["events", { start, end, activityId, participantGroupId, groupId }],
    queryFn: async () => {
      const query: Record<string, string> = {};
      if (start) query.start = start;
      if (end) query.end = end;
      if (activityId) query.activityId = activityId;
      if (participantGroupId) query.participantGroupId = participantGroupId;
      if (groupId) query.groupId = groupId;

      const response = await client.api.events.$get({
        query,
      });
      if (!response.ok) {
        throw new Error("Failed to fetch events");
      }
      return await response.json();
    },
    // Предотвращаем лишние перезапросы
    refetchOnWindowFocus: false,
    refetchOnMount: false,
    staleTime: 5 * 60 * 1000, // 5 минут - данные считаются свежими
  });
}

/**
 * Получить одно событие по ID
 */
export function useEventQuery(id: string) {
  return useQuery<Event & { trainerInfo?: { name: string; role?: string } }>({
    queryKey: ["events", id],
    queryFn: async () => {
      const response = await client.api.events[":id"].$get({
        param: { id },
      });
      if (!response.ok) {
        throw new Error("Failed to fetch event");
      }
      return await response.json();
    },
    enabled: !!id,
    refetchOnWindowFocus: false,
    refetchOnMount: false,
    staleTime: 5 * 60 * 1000,
  });
}

/**
 * Мутация для удаления события
 */
export function useDeleteEventMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (eventId: string) => {
      const response = await apiRequest("DELETE", `/api/events/${eventId}`);
      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || "Не удалось удалить событие");
      }
      return await response.json();
    },
    onSuccess: async () => {
      // Инвалидируем все запросы событий (список и отдельные события)
      await queryClient.invalidateQueries({ queryKey: ["events"] });
      // Принудительно обновляем данные для немедленного отображения изменений
      await queryClient.refetchQueries({ queryKey: ["events"] });
    },
  });
}

/**
 * Мутация для удаления ученика из события
 */
export function useRemoveEventAttendeeMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ eventId, studentId }: { eventId: string; studentId: string }) => {
      const response = await apiRequest("DELETE", `/api/events/${eventId}/attendees/${studentId}`);
      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || "Не удалось удалить ученика из события");
      }
      return await response.json();
    },
    onSuccess: async (_, variables) => {
      // Инвалидируем запросы attendance для этого события
      await queryClient.invalidateQueries({ 
        queryKey: [`/api/attendance/events/${variables.eventId}/attendance`] 
      });
      // Принудительно обновляем данные attendance для немедленного отображения
      await queryClient.refetchQueries({ 
        queryKey: [`/api/attendance/events/${variables.eventId}/attendance`] 
      });
      // Инвалидируем запрос события
      await queryClient.invalidateQueries({ 
        queryKey: ["events", variables.eventId] 
      });
      // Инвалидируем список событий
      await queryClient.invalidateQueries({ queryKey: ["events"] });
    },
  });
}