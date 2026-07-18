import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { client } from "@/lib/api";
import type { InferRequestType } from "hono";

type ClientType = typeof client;
type CreateAssignmentRequest = InferRequestType<ClientType["api"]["assignments"]["$post"]>["json"];

export function useAssignmentsQuery(filters: { activityId?: string; participantGroupId?: string }) {
  const { activityId, participantGroupId } = filters;
  
  return useQuery({
    queryKey: ["assignments", activityId, participantGroupId],
    queryFn: async () => {
      const queryParams: Record<string, string> = {};
      if (activityId) queryParams.activityId = activityId;
      if (participantGroupId) queryParams.participantGroupId = participantGroupId;

      const response = await client.api.assignments.$get({
        query: queryParams,
      });
      if (!response.ok) {
        throw new Error("Failed to fetch assignments");
      }
      return await response.json();
    },
    enabled: !!activityId || !!participantGroupId,
  });
}

export function useCreateAssignmentMutation() {
  const queryClient = useQueryClient();
  
  return useMutation({
    mutationFn: async (data: CreateAssignmentRequest) => {
      const response = await client.api.assignments.$post({
        json: data,
      });
      
      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || "Failed to create assignment");
      }
      
      return await response.json();
    },
    onSuccess: async (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ["assignments", variables.activityId] });
      // Если назначение связано с Activity, инвалидируем все события этой Activity
      if (variables.activityId) {
        await queryClient.invalidateQueries({ queryKey: ["events"] });
        // Инвалидируем все attendance запросы для событий этой Activity
        await queryClient.invalidateQueries({ 
          queryKey: ["/api/attendance/events"],
          exact: false 
        });
        // Принудительно обновляем данные
        await queryClient.refetchQueries({ queryKey: ["events"] });
      }
    },
  });
}

export function useDeleteAssignmentMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ id, activityId }: { id: string; activityId: string }) => {
      const response = await client.api.assignments[":id"].$delete({
        param: { id },
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || "Failed to delete assignment");
      }

      return await response.json();
    },
    onSuccess: async (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ["assignments", variables.activityId] });
      // Если назначение связано с Activity, инвалидируем все события этой Activity
      if (variables.activityId) {
        await queryClient.invalidateQueries({ queryKey: ["events"] });
        // Инвалидируем все attendance запросы для событий этой Activity
        await queryClient.invalidateQueries({ 
          queryKey: ["/api/attendance/events"],
          exact: false 
        });
        // Принудительно обновляем данные
        await queryClient.refetchQueries({ queryKey: ["events"] });
      }
    },
  });
}
