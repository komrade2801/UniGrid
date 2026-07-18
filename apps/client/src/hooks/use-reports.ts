import { useQuery } from "@tanstack/react-query";
import { getToken } from "@/lib/auth";

type ReportsQueryParams = {
  period?: "month" | "year" | "custom";
  startDate?: string;
  endDate?: string;
  month?: number;
  year?: number;
  activityId?: string;
  participantGroupId?: string;
  locationId?: string;
  trainerId?: string;
};

type AttendanceReport = {
  stats: {
    averageAttendance: string;
    totalStudents: number;
    totalMissed: number;
    perfectAttendance: number;
  };
  report: Array<{
    id: string;
    student: string;
    group: string;
    attended: number;
    missed: number;
    attendance: string;
    missedReason: string;
  }>;
};

type EventsReport = {
  stats: {
    totalEvents: number;
    totalParticipants: number;
    totalCosts: string;
    totalPrizes: number;
  };
  report: Array<{
    id: string;
    event: string;
    date: string;
    participants: number;
    groups: number;
    costs: string;
    results: string;
  }>;
};

type LocationsReport = {
  stats: {
    averageUtilization: string;
    totalRevenue: string;
    totalProfit: string;
    averageROI: string;
  };
  report: Array<{
    id: string;
    location: string;
    utilization: number;
    revenue: string;
    costs: string;
    profit: string;
    roi: string;
  }>;
};

type TrainersReport = {
  stats: {
    averageUtilization: string;
    totalGroups: number;
    totalStudents: number;
    totalIndividual: number;
  };
  report: Array<{
    id: string;
    trainer: string;
    utilization: number;
    groups: number;
    students: number;
    revenue: string;
    individual: number;
  }>;
};

type GroupsReport = {
  stats: {
    totalGroups: number;
    averageCapacity: string;
    totalRevenue: string;
    totalEvents: number;
  };
  report: Array<{
    id: string;
    group: string;
    capacity: number;
    students: number;
    revenue: string;
    events: number;
    levels: string;
  }>;
};

type PaymentsReport = {
  stats: {
    paid: number;
    debts: number;
    contracts: number;
    expiredCerts: number;
  };
  report: Array<{
    id: string;
    student: string;
    paymentStatus: string;
    contract: string;
    medCert: string;
    certExpiry: string;
  }>;
};

type AthletesReport = {
  stats: {
    totalAthletes: number;
    totalExams: number;
    totalCompetitions: number;
    totalWins: number;
  };
  report: Array<{
    id: string;
    athlete: string;
    level: string;
    exams: number;
    competitions: number;
    wins: number;
    training: number;
    progress: string;
  }>;
};

function buildQueryString(params: ReportsQueryParams): string {
  const query = new URLSearchParams();
  if (params.period) query.append("period", params.period);
  if (params.startDate) query.append("startDate", params.startDate);
  if (params.endDate) query.append("endDate", params.endDate);
  if (params.month) query.append("month", params.month.toString());
  if (params.year) query.append("year", params.year.toString());
  if (params.activityId) query.append("activityId", params.activityId);
  if (params.participantGroupId) query.append("participantGroupId", params.participantGroupId);
  if (params.locationId) query.append("locationId", params.locationId);
  if (params.trainerId) query.append("trainerId", params.trainerId);
  return query.toString();
}

export function useAttendanceReportQuery(params: ReportsQueryParams = {}) {
  const queryString = buildQueryString(params);
  return useQuery<AttendanceReport>({
    queryKey: ["/api/reports/attendance", params],
    queryFn: async () => {
      const url = `/api/reports/attendance${queryString ? `?${queryString}` : ""}`;
      const token = getToken();
      const headers: Record<string, string> = {};
      if (token) {
        headers["Authorization"] = `Bearer ${token}`;
      }
      const response = await fetch(url, {
        credentials: "include",
        headers,
      });
      if (!response.ok) {
        throw new Error("Failed to fetch attendance report");
      }
      return await response.json();
    },
  });
}

export function useEventsReportQuery(params: ReportsQueryParams = {}) {
  const queryString = buildQueryString(params);
  return useQuery<EventsReport>({
    queryKey: ["/api/reports/events", params],
    queryFn: async () => {
      const url = `/api/reports/events${queryString ? `?${queryString}` : ""}`;
      const token = getToken();
      const headers: Record<string, string> = {};
      if (token) {
        headers["Authorization"] = `Bearer ${token}`;
      }
      const response = await fetch(url, {
        credentials: "include",
        headers,
      });
      if (!response.ok) {
        throw new Error("Failed to fetch events report");
      }
      return await response.json();
    },
  });
}

export function useLocationsReportQuery(params: ReportsQueryParams = {}) {
  const queryString = buildQueryString(params);
  return useQuery<LocationsReport>({
    queryKey: ["/api/reports/locations", params],
    queryFn: async () => {
      const url = `/api/reports/locations${queryString ? `?${queryString}` : ""}`;
      const token = getToken();
      const headers: Record<string, string> = {};
      if (token) {
        headers["Authorization"] = `Bearer ${token}`;
      }
      const response = await fetch(url, {
        credentials: "include",
        headers,
      });
      if (!response.ok) {
        throw new Error("Failed to fetch locations report");
      }
      return await response.json();
    },
  });
}

export function useTrainersReportQuery(params: ReportsQueryParams = {}) {
  const queryString = buildQueryString(params);
  return useQuery<TrainersReport>({
    queryKey: ["/api/reports/trainers", params],
    queryFn: async () => {
      const url = `/api/reports/trainers${queryString ? `?${queryString}` : ""}`;
      const token = getToken();
      const headers: Record<string, string> = {};
      if (token) {
        headers["Authorization"] = `Bearer ${token}`;
      }
      const response = await fetch(url, {
        credentials: "include",
        headers,
      });
      if (!response.ok) {
        throw new Error("Failed to fetch trainers report");
      }
      return await response.json();
    },
  });
}

export function useGroupsReportQuery(params: ReportsQueryParams = {}) {
  const queryString = buildQueryString(params);
  return useQuery<GroupsReport>({
    queryKey: ["/api/reports/groups", params],
    queryFn: async () => {
      const url = `/api/reports/groups${queryString ? `?${queryString}` : ""}`;
      const token = getToken();
      const headers: Record<string, string> = {};
      if (token) {
        headers["Authorization"] = `Bearer ${token}`;
      }
      const response = await fetch(url, {
        credentials: "include",
        headers,
      });
      if (!response.ok) {
        throw new Error("Failed to fetch groups report");
      }
      return await response.json();
    },
  });
}

export function usePaymentsReportQuery(params: ReportsQueryParams = {}) {
  const queryString = buildQueryString(params);
  return useQuery<PaymentsReport>({
    queryKey: ["/api/reports/payments", params],
    queryFn: async () => {
      const url = `/api/reports/payments${queryString ? `?${queryString}` : ""}`;
      const token = getToken();
      const headers: Record<string, string> = {};
      if (token) {
        headers["Authorization"] = `Bearer ${token}`;
      }
      const response = await fetch(url, {
        credentials: "include",
        headers,
      });
      if (!response.ok) {
        throw new Error("Failed to fetch payments report");
      }
      return await response.json();
    },
  });
}

export function useAthletesReportQuery(params: ReportsQueryParams = {}) {
  const queryString = buildQueryString(params);
  return useQuery<AthletesReport>({
    queryKey: ["/api/reports/athletes", params],
    queryFn: async () => {
      const url = `/api/reports/athletes${queryString ? `?${queryString}` : ""}`;
      const token = getToken();
      const headers: Record<string, string> = {};
      if (token) {
        headers["Authorization"] = `Bearer ${token}`;
      }
      const response = await fetch(url, {
        credentials: "include",
        headers,
      });
      if (!response.ok) {
        throw new Error("Failed to fetch athletes report");
      }
      return await response.json();
    },
  });
}
