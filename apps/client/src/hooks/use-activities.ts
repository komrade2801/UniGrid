import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { client } from "@/lib/api";
import type { InferRequestType } from "hono";

type ClientType = typeof client;
type CreateActivityRequest = InferRequestType<ClientType["api"]["activities"]["$post"]>["json"];
type UpdateActivityRequest = InferRequestType<ClientType["api"]["activities"][":id"]["$patch"]>["json"];

/**
 * Тип элемента, возвращаемого GET /api/activities и GET /api/activities/:id.
 * Определён вручную по select-полям в listActivitiesHandler / getActivityHandler.
 * При изменении select в хэндлере — обновить этот тип.
 */
export type ActivityItem = {
  id: string;
  organizationId: string;
  name: string;
  defaultLocationId: string | null;
  locationName: string | null;
  scheduleConfig: unknown;
  materials: unknown;
  isArchived: boolean;
};

/**
 * Тип ответа POST /api/activities (создание активности).
 * Содержит все поля Activity из БД + доп. поля генерации.
 */
export type CreateActivityResponse = {
  id: string;
  organizationId: string;
  name: string;
  defaultLocationId: string | null;
  scheduleConfig: unknown;
  materials: unknown;
  isArchived: boolean;
  archivedAt: string | null;
  eventsGenerated?: number;
  warning?: string;
};

export function useActivitiesQuery() {
  return useQuery({
    queryKey: ["activities"],
    queryFn: async () => {
      const response = await client.api.activities.$get();
      if (!response.ok) {
        throw new Error("Failed to fetch activities");
      }
      return await response.json();
    },
  });
}

export function useActivityQuery(id: string) {
  return useQuery({
    queryKey: ["activities", id],
    queryFn: async () => {
      const response = await client.api.activities[":id"].$get({
        param: { id },
      });
      if (!response.ok) {
        throw new Error("Failed to fetch activity");
      }
      return await response.json();
    },
    enabled: !!id,
  });
}

export function useCreateActivityMutation() {
  const queryClient = useQueryClient();
  
  return useMutation({
    mutationFn: async (data: CreateActivityRequest): Promise<CreateActivityResponse> => {
      const response = await client.api.activities.$post({
        json: data,
      });
      
      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || "Failed to create activity");
      }
      
      return await response.json() as CreateActivityResponse;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["activities"] });
    },
  });
}

export function useUpdateActivityMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ id, data }: { id: string; data: UpdateActivityRequest }) => {
      const response = await client.api.activities[":id"].$patch({
        param: { id },
        json: data,
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || "Failed to update activity");
      }

      return await response.json();
    },
    onSuccess: async (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ["activities"] });
      queryClient.invalidateQueries({ queryKey: ["activities", variables.id] });
      // Инвалидируем все события, связанные с этой Activity
      // Это обновит список участников во всех карточках событий
      await queryClient.invalidateQueries({ queryKey: ["events"] });
      // Инвалидируем все attendance запросы для событий этой Activity
      await queryClient.invalidateQueries({ 
        queryKey: ["/api/attendance/events"],
        exact: false 
      });
      // Принудительно обновляем данные
      await queryClient.refetchQueries({ queryKey: ["events"] });
    },
  });
}

export function useDeleteActivityMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (id: string) => {
      const response = await client.api.activities[":id"].$delete({
        param: { id },
      });

      if (!response.ok) {
        const errorData = await response.json();
        // Сохраняем полную информацию об ошибке для обработки на клиенте
        const error = new Error(errorData.message || errorData.error || "Failed to delete activity");
        (error as any).errorCode = errorData.error;
        (error as any).details = errorData.details;
        throw error;
      }

      return await response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["activities"] });
    },
  });
}

export function useArchiveActivityMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (id: string) => {
      const response = await client.api.activities[":id"].archive.$post({
        param: { id },
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || "Failed to archive activity");
      }

      return await response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["activities"] });
    },
  });
}
