import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";

/**
 * Типы для посещаемости
 */
export type AttendanceStatus = "booked" | "present" | "absent" | "warned" | "late";

export interface AttendanceRecord {
  id: string | null;
  studentId: string;
  student: {
    id: string;
    fullName: string;
    email: string | null;
    phone: string | null;
    avatarUrl: string | null;
  };
  status: AttendanceStatus;
  paymentId: string | null;
  updatedAt: string | null;
}

export interface EventAttendanceResponse {
  event: {
    id: string;
    title: string;
    startTime: string;
    endTime: string;
    locationId: string;
    locationName: string | null; // Название локации
    activityId: string | null;
    notes: string | null;
  };
  records: AttendanceRecord[];
}

export interface BulkAttendanceRequest {
  records: Array<{
    studentId: string;
    status: AttendanceStatus;
  }>;
  notes?: string;
}

export interface UpdateAttendanceRequest {
  status: AttendanceStatus;
  paymentId?: string;
}

export interface AttendanceHistoryRecord {
  id: string;
  eventId: string;
  studentId: string;
  status: AttendanceStatus;
  paymentId: string | null;
  updatedAt: string;
  event: {
    id: string;
    title: string;
    startTime: string;
    endTime: string;
    locationId: string;
    activityId: string | null;
  };
  student: {
    id: string;
    fullName: string;
    email: string | null;
    phone: string | null;
    avatarUrl: string | null;
  };
}

export interface AttendanceHistoryResponse {
  records: AttendanceHistoryRecord[];
  pagination: {
    total: number;
    limit: number;
    offset: number;
  };
}

export interface AttendanceHistoryQuery {
  eventId?: string;
  studentId?: string;
  startDate?: string;
  endDate?: string;
  status?: AttendanceStatus;
  activityId?: string;
  participantGroupId?: string;
  limit?: number;
  offset?: number;
}

/**
 * Получить посещаемость события
 */
export function useEventAttendanceQuery(eventId: string | undefined) {
  return useQuery<EventAttendanceResponse>({
    queryKey: [`/api/attendance/events/${eventId}/attendance`],
    enabled: !!eventId,
    queryFn: async () => {
      if (!eventId) throw new Error("Event ID is required");
      const response = await apiRequest(`/api/attendance/events/${eventId}/attendance`);
      return response.json();
    },
  });
}

/**
 * Сохранить посещаемость события (массовое обновление)
 */
export function useSaveEventAttendanceMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ eventId, data }: { eventId: string; data: BulkAttendanceRequest }) => {
      const response = await apiRequest(`/api/attendance/events/${eventId}/attendance`, {
        method: "POST",
        body: data,
      });
      return response.json();
    },
    onSuccess: (_, variables) => {
      // Инвалидируем запрос посещаемости для этого события
      queryClient.invalidateQueries({
        queryKey: [`/api/attendance/events/${variables.eventId}/attendance`],
      });
      // Инвалидируем запрос события (чтобы обновились примечания)
      queryClient.invalidateQueries({
        queryKey: [`/api/events/${variables.eventId}`],
      });
      // Инвалидируем список событий
      queryClient.invalidateQueries({
        queryKey: ["/api/events"],
      });
    },
  });
}

/**
 * Обновить одну запись посещаемости
 */
export function useUpdateAttendanceMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ attendanceId, data }: { attendanceId: string; data: UpdateAttendanceRequest }) => {
      const response = await apiRequest(`/api/attendance/${attendanceId}`, {
        method: "PATCH",
        body: data,
      });
      return response.json();
    },
    onSuccess: () => {
      // Инвалидируем все запросы посещаемости
      queryClient.invalidateQueries({
        queryKey: ["/api/attendance"],
      });
      // Инвалидируем список событий
      queryClient.invalidateQueries({
        queryKey: ["/api/events"],
      });
    },
  });
}

/**
 * Получить историю посещаемости
 */
export function useAttendanceHistoryQuery(query: AttendanceHistoryQuery = {}) {
  // Строим query string из параметров
  const queryParams = new URLSearchParams();
  if (query.eventId) queryParams.append("eventId", query.eventId);
  if (query.studentId) queryParams.append("studentId", query.studentId);
  if (query.startDate) queryParams.append("startDate", query.startDate);
  if (query.endDate) queryParams.append("endDate", query.endDate);
  if (query.status) queryParams.append("status", query.status);
  if (query.activityId) queryParams.append("activityId", query.activityId);
  if (query.participantGroupId) queryParams.append("participantGroupId", query.participantGroupId);
  if (query.limit) queryParams.append("limit", query.limit.toString());
  if (query.offset) queryParams.append("offset", query.offset.toString());

  const queryString = queryParams.toString();

  return useQuery<AttendanceHistoryResponse>({
    queryKey: [`/api/attendance/history`, query],
    queryFn: async () => {
      const response = await apiRequest(`/api/attendance/history${queryString ? `?${queryString}` : ""}`);
      return response.json();
    },
  });
}
