import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { client } from "@/lib/api";
import type { InferRequestType } from "hono";

type ClientType = typeof client;
// @ts-expect-error - Hono client type inference issue, but works correctly at runtime
type CreateCohortRequest = InferRequestType<ClientType["api"]["cohorts"]["$post"]>["json"];
// @ts-expect-error - Hono client type inference issue, but works correctly at runtime
type UpdateCohortRequest = InferRequestType<ClientType["api"]["cohorts"][":id"]["$patch"]>["json"];

/**
 * Тип элемента, возвращаемого GET /api/cohorts.
 * Соответствует полной строке таблицы participantGroups, но с датами как string (JSON-сериализация).
 * При изменении select в хэндлере — обновить этот тип.
 */
export type CohortItem = {
  id: string;
  organizationId: string;
  name: string;
  type: "students" | "staff" | "mixed";
  description: string | null;
  tags: string[] | null;
  isArchived: boolean;
  archivedAt: string | null;
  createdAt: string;
};

export function useCohortsQuery() {
  return useQuery({
    queryKey: ["cohorts"],
    queryFn: async () => {
      // @ts-expect-error - Hono client type inference issue, but works correctly at runtime
      const response = await client.api.cohorts.$get();
      if (!response.ok) {
        throw new Error("Failed to fetch cohorts");
      }
      return await response.json();
    },
  });
}

export function useCohortQuery(id: string) {
  return useQuery({
    queryKey: ["cohorts", id],
    queryFn: async () => {
      // @ts-expect-error - Hono client type inference issue, but works correctly at runtime
      const response = await client.api.cohorts[":id"].$get({
        param: { id },
      });
      if (!response.ok) {
        throw new Error("Failed to fetch cohort");
      }
      return await response.json();
    },
    enabled: !!id,
  });
}

export function useCohortMembersQuery(id: string) {
  return useQuery({
    queryKey: ["cohorts", id, "members"],
    queryFn: async () => {
      // @ts-ignore - endpoint added recently
      const response = await client.api.cohorts[":id"].members.$get({
        param: { id },
      });
      if (!response.ok) {
        throw new Error("Failed to fetch cohort members");
      }
      return await response.json();
    },
    enabled: !!id,
  });
}

export function useCreateCohortMutation() {
  const queryClient = useQueryClient();
  
  return useMutation({
    mutationFn: async (data: CreateCohortRequest) => {
      // @ts-expect-error - Hono client type inference issue, but works correctly at runtime
      const response = await client.api.cohorts.$post({
        json: data,
      });
      
      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || "Failed to create cohort");
      }
      
      return await response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["cohorts"] });
    },
  });
}

export function useArchiveCohortMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (id: string) => {
      // @ts-expect-error - Hono client type inference issue, but works correctly at runtime
      const response = await client.api.cohorts[":id"].archive.$post({
        param: { id },
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || "Failed to archive cohort");
      }

      return await response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["cohorts"] });
    },
  });
}

export function useUpdateCohortMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ id, data }: { id: string; data: UpdateCohortRequest }) => {
      // @ts-expect-error - Hono client type inference issue, but works correctly at runtime
      const response = await client.api.cohorts[":id"].$patch({
        param: { id },
        json: data,
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || "Failed to update cohort");
      }

      return await response.json();
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ["cohorts"] });
      queryClient.invalidateQueries({ queryKey: ["cohorts", variables.id] });
    },
  });
}

export function useDeleteCohortMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (id: string) => {
      // @ts-expect-error - Hono client type inference issue, but works correctly at runtime
      const response = await client.api.cohorts[":id"].$delete({
        param: { id },
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || "Failed to delete cohort");
      }

      return await response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["cohorts"] });
    },
  });
}

/**
 * Получить список доступных участников для добавления в группу
 */
export function useAvailableMembersQuery(cohortId: string, search?: string, roleFilter?: "students" | "staff" | "all") {
  return useQuery({
    queryKey: ["cohorts", cohortId, "available-members", search, roleFilter],
    queryFn: async () => {
      const queryParams: Record<string, string> = {};
      if (search) queryParams.search = search;
      if (roleFilter && roleFilter !== "all") queryParams.role = roleFilter;

      // @ts-ignore - маршрут с дефисом доступен через строковый ключ
      const response = await client.api.cohorts[":id"]["available-members"].$get({
        param: { id: cohortId },
        query: queryParams,
      });

      if (!response.ok) {
        throw new Error("Failed to fetch available members");
      }

      return await response.json();
    },
    enabled: !!cohortId,
  });
}

/**
 * Добавить участников в группу
 */
export function useAddCohortMembersMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ cohortId, memberIds }: { cohortId: string; memberIds: string[] }) => {
      // @ts-expect-error - Hono client type inference issue, but works correctly at runtime
      const response = await client.api.cohorts[":id"].members.$post({
        param: { id: cohortId },
        json: { memberIds },
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || "Failed to add members");
      }

      return await response.json();
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ["cohorts", variables.cohortId, "members"] });
      queryClient.invalidateQueries({ queryKey: ["cohorts", variables.cohortId, "available-members"] });
    },
  });
}

/**
 * Удалить участника из группы
 */
export function useRemoveCohortMemberMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ cohortId, memberId }: { cohortId: string; memberId: string }) => {
      // @ts-expect-error - Hono client type inference issue, but works correctly at runtime
      const response = await client.api.cohorts[":id"].members[":memberId"].$delete({
        param: { id: cohortId, memberId },
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || "Failed to remove member");
      }

      return await response.json();
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ["cohorts", variables.cohortId, "members"] });
      queryClient.invalidateQueries({ queryKey: ["cohorts", variables.cohortId, "available-members"] });
    },
  });
}
