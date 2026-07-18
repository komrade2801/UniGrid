import { useQuery, useQueries } from "@tanstack/react-query";
import { useRoute, useLocation } from "wouter";
import { useMemo } from "react";
import { type Activity } from "@shared/schema";
import { getParticipant, getParticipants, type ParticipantResponse } from "@/lib/api-participants";
import { useActivitiesQuery } from "@/hooks/use-activities";
import { useAssignmentsQuery } from "@/hooks/use-assignments";
import { getActivityColor, getActivityScheduleSlots } from "@/lib/activity-helpers";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Mail, Phone, Calendar, Users, User, BookOpen } from "lucide-react";
import { SiTelegram, SiWhatsapp } from "react-icons/si";
import { client } from "@/lib/api";

const ROLE_LABELS: Record<string, string> = {
  trainer: "Тренер",
  administrator: "Администратор",
  student: "Ученик",
  parent: "Родитель",
};

const WEEK_DAYS = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];

export default function OrganizationMemberProfile() {
  const [, params] = useRoute("/users/:id");
  const [, setLocation] = useLocation();
  const participantId = params?.id;

  const { data: participant, isLoading: isLoadingOrganizationMember } = useQuery<ParticipantResponse>({
    queryKey: ["/api/participants", participantId],
    queryFn: () => getParticipant(participantId!),
    enabled: !!participantId,
  });

  // Используем правильный хук для получения активностей
  const { data: allActivities = [], isLoading: isLoadingActivities } = useActivitiesQuery();

  // Получаем назначения для всех активностей (чтобы проверить, к каким относится участник)
  // ВАЖНО: useQueries должен быть вызван до всех условных возвратов (правила хуков)
  const assignmentsQueries = useQueries({
    queries: allActivities.map((activity: Activity) => ({
      queryKey: ["assignments", activity.id],
      queryFn: async () => {
        const response = await client.api.assignments.$get({
          query: { activityId: activity.id },
        });
        if (!response.ok) {
          throw new Error("Failed to fetch assignments");
        }
        return await response.json();
      },
      enabled: !!activity.id && !!participantId,
    })),
  });

  // Получаем когорты участника (если он в них состоит)
  const { data: allCohorts = [] } = useQuery({
    queryKey: ["/api/cohorts"],
    queryFn: async () => {
      const response = await client.api.cohorts.$get();
      if (!response.ok) {
        throw new Error("Failed to fetch cohorts");
      }
      return await response.json();
    },
  });

  // Получаем участников когорт, чтобы проверить, состоит ли наш участник в них
  const cohortMembersQueries = useQueries({
    queries: allCohorts.map((cohort: { id: string }) => ({
      queryKey: ["cohorts", cohort.id, "members"],
      queryFn: async () => {
        const response = await client.api.cohorts[":id"].members.$get({
          param: { id: cohort.id },
        });
        if (!response.ok) {
          throw new Error("Failed to fetch cohort members");
        }
        return await response.json();
      },
      enabled: !!cohort.id && !!participantId,
    })),
  });

  // Загружаем всех участников для определения ролей (нужно для подсчета учеников)
  const { data: allParticipants = [] } = useQuery<ParticipantResponse[]>({
    queryKey: ["/api/participants"],
    queryFn: getParticipants,
  });

  // Когорты, в которых состоит участник
  const participantCohorts = useMemo(() => {
    if (!allCohorts.length || !participantId) return [];

    return allCohorts.filter((_cohort: { id: string }, index: number) => {
      const query = cohortMembersQueries[index];
      if (!query?.data || !Array.isArray(query.data)) return false;
      return query.data.some(
        (member: { id: string }) => member.id === participantId
      );
    });
  }, [allCohorts, participantId, cohortMembersQueries]);

  // Подсчёт участников для каждой когорты
  const cohortMemberCounts = useMemo(() => {
    const counts = new Map<string, number>();
    allCohorts.forEach((_cohort: { id: string }, index: number) => {
      const query = cohortMembersQueries[index];
      const memberCount = query?.data && Array.isArray(query.data) ? query.data.length : 0;
      counts.set(_cohort.id, memberCount);
    });
    return counts;
  }, [allCohorts, cohortMembersQueries]);

  // Фильтруем тренировки по назначениям участника
  // ВАЖНО: useMemo должен быть вызван до всех условных возвратов (правила хуков)
  const relatedActivities = useMemo(() => {
    if (!allActivities.length || !participantId) return [];

    // Собираем ID когорт, в которых состоит участник
    // Используем индекс массива, т.к. cohortMembersQueries и allCohorts индексированы одинаково
    const participantCohortIds = new Set<string>();
    cohortMembersQueries.forEach((query, index) => {
      if (query.data && Array.isArray(query.data)) {
        const isInCohort = query.data.some(
          (member: { id: string }) => member.id === participantId
        );
        if (isInCohort) {
          const cohortId = allCohorts[index]?.id;
          if (cohortId) participantCohortIds.add(cohortId);
        }
      }
    });

    // Фильтруем активности: показываем только те, где есть назначение для участника
    return allActivities.filter((activity: Activity, index: number) => {
      if (activity.isArchived) return false;

      const assignments = assignmentsQueries[index]?.data;
      if (!assignments || !Array.isArray(assignments)) return false;

      // Проверяем прямые назначения
      const hasDirectAssignment = assignments.some(
        (assignment: { memberId?: string }) => assignment.memberId === participantId
      );
      if (hasDirectAssignment) return true;

      // Проверяем назначения через когорты
      const hasCohortAssignment = assignments.some(
        (assignment: { participantGroupId?: string }) =>
          assignment.participantGroupId && participantCohortIds.has(assignment.participantGroupId)
      );
      return hasCohortAssignment;
    });
  }, [allActivities, participantId, assignmentsQueries, cohortMembersQueries, allCohorts]);

  // Подсчёт учеников для каждой активности (прямые назначения + из когорт)
  const activityStudentCounts = useMemo(() => {
    const counts = new Map<string, number>();
    if (!allActivities.length || !allParticipants.length) return counts;

    allActivities.forEach((activity: Activity, index: number) => {
      const assignments = assignmentsQueries[index]?.data;
      if (!assignments || !Array.isArray(assignments)) {
        counts.set(activity.id, 0);
        return;
      }

      const studentIds = new Set<string>();

      // 1. Прямые назначения: memberId, если участник — ученик
      assignments.forEach((assignment: { memberId?: string; participantGroupId?: string }) => {
        if (assignment.memberId) {
          const participant = allParticipants.find((p: ParticipantResponse) => p.id === assignment.memberId);
          if (participant) {
            const roleName = typeof participant.role === 'string' ? participant.role : "";
            if (roleName === "Student" || roleName.toLowerCase() === "student") {
              studentIds.add(assignment.memberId);
            }
          }
        }
      });

      // 2. Из когорт: для каждого participantGroupId находим участников когорты
      assignments.forEach((assignment: { memberId?: string; participantGroupId?: string }) => {
        if (assignment.participantGroupId) {
          const cohortIndex = allCohorts.findIndex((c: { id: string }) => c.id === assignment.participantGroupId);
          if (cohortIndex >= 0 && cohortIndex < cohortMembersQueries.length) {
            const cohortMembers = cohortMembersQueries[cohortIndex]?.data;
            if (cohortMembers && Array.isArray(cohortMembers)) {
              cohortMembers.forEach((member: { id: string }) => {
                const participant = allParticipants.find((p: ParticipantResponse) => p.id === member.id);
                if (participant) {
                  const roleName = typeof participant.role === 'string' ? participant.role : "";
                  if (roleName === "Student" || roleName.toLowerCase() === "student") {
                    studentIds.add(member.id);
                  }
                }
              });
            }
          }
        }
      });

      counts.set(activity.id, studentIds.size);
    });

    return counts;
  }, [allActivities, allParticipants, assignmentsQueries, allCohorts, cohortMembersQueries]);

  if (!participantId) {
    return <div>Участник не найден</div>;
  }

  const isLoadingAssignments = assignmentsQueries.some((query) => query.isLoading);
  const isLoadingCohortMembers = cohortMembersQueries.some((query) => query.isLoading);

  if (isLoadingOrganizationMember || isLoadingActivities || isLoadingAssignments || isLoadingCohortMembers) {
    return (
      <div className="space-y-6 p-6">
        <div className="flex items-start gap-6">
          <Skeleton className="h-24 w-24 rounded-full" />
          <div className="space-y-2 flex-1">
            <Skeleton className="h-8 w-64" />
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-4 w-48" />
          </div>
        </div>
        <Skeleton className="h-40" />
      </div>
    );
  }

  if (!participant) {
    return <div className="p-6">Участник не найден</div>;
  }

  const getInitials = (name: string) => {
    const parts = name.split(" ");
    return parts.map(p => p[0]).join("").slice(0, 2).toUpperCase();
  };

  return (
    <div className="p-6 space-y-6">
      <Card>
        <CardContent className="pt-6">
          <div className="flex flex-col md:flex-row items-start gap-6">
            <Avatar className="h-24 w-24">
              <AvatarFallback className="text-2xl" data-testid="avatar-fallback">
                {getInitials(participant.fullName)}
              </AvatarFallback>
            </Avatar>

            <div className="flex-1 space-y-4">
              <div>
                <h1 className="text-3xl font-bold mb-2" data-testid="text-participant-name">
                  {participant.fullName}
                </h1>
                <Badge variant="secondary" data-testid="badge-participant-role">
                  <User className="h-3 w-3 mr-1" />
                  {ROLE_LABELS[participant.role] || participant.role}
                </Badge>
              </div>

              {participant.bio && (
                <p className="text-muted-foreground" data-testid="text-participant-bio">
                  {participant.bio}
                </p>
              )}

              <div className="flex flex-col gap-2">
                {participant.email && (
                  <div className="flex items-center gap-2 text-sm" data-testid="contact-email">
                    <Mail className="h-4 w-4 text-muted-foreground" />
                    <a 
                      href={`mailto:${participant.email}`} 
                      className="text-primary hover:underline"
                    >
                      {participant.email}
                    </a>
                  </div>
                )}

                {participant.phone && (
                  <div className="flex items-center gap-2 text-sm" data-testid="contact-phone">
                    <Phone className="h-4 w-4 text-muted-foreground" />
                    <a 
                      href={`tel:${participant.phone}`} 
                      className="text-primary hover:underline"
                    >
                      {participant.phone}
                    </a>
                  </div>
                )}

                {participant.telegram && (
                  <div className="flex items-center gap-2 text-sm" data-testid="contact-telegram">
                    <SiTelegram className="h-4 w-4 text-muted-foreground" />
                    <a 
                      href={`https://t.me/${participant.telegram}`} 
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-primary hover:underline"
                    >
                      @{participant.telegram}
                    </a>
                  </div>
                )}

                {participant.whatsapp && (
                  <div className="flex items-center gap-2 text-sm" data-testid="contact-whatsapp">
                    <SiWhatsapp className="h-4 w-4 text-muted-foreground" />
                    <a 
                      href={`https://wa.me/${participant.whatsapp.replace(/[^0-9]/g, '')}`} 
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-primary hover:underline"
                    >
                      {participant.whatsapp}
                    </a>
                  </div>
                )}
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Users className="h-5 w-5" />
            Группы
          </CardTitle>
        </CardHeader>
        <CardContent>
          {participantCohorts.length === 0 ? (
            <p className="text-muted-foreground text-center py-8" data-testid="text-no-cohorts">
              Не состоит ни в одной группе
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {participantCohorts.map((cohort: { id: string; name: string; description?: string | null; type?: string | null }) => (
                <Card
                  key={cohort.id}
                  className="hover-elevate cursor-pointer"
                  data-testid={`cohort-card-${cohort.id}`}
                  onClick={() => setLocation(`/cohorts/${cohort.id}`)}
                >
                  <CardHeader className="pb-3">
                    <CardTitle className="text-lg">{cohort.name}</CardTitle>
                    {cohort.description && (
                      <p className="text-sm text-muted-foreground">{cohort.description}</p>
                    )}
                  </CardHeader>
                  <CardContent>
                    <div className="flex items-center gap-2 text-sm">
                      <Users className="h-4 w-4 text-muted-foreground" />
                      <span>{cohortMemberCounts.get(cohort.id) ?? 0} участников</span>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <BookOpen className="h-5 w-5" />
            {participant.role === "trainer" && "Тренировки, которые веду"}
            {participant.role === "administrator" && "Тренировки, которыми управляю"}
            {participant.role === "student" && "Мои тренировки"}
            {participant.role === "parent" && "Тренировки моего ребенка"}
            {!["trainer", "administrator", "student", "parent"].includes(participant.role) && "Связанные тренировки"}
          </CardTitle>
        </CardHeader>
        <CardContent>
          {relatedActivities.length === 0 ? (
            <p className="text-muted-foreground text-center py-8" data-testid="text-no-classes">
              Нет связанных тренировок
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {relatedActivities.map((activity) => {
                // Правильное извлечение данных из Activity
                const materials = activity.materials as { color?: string; description?: string } | null;
                const color = getActivityColor(activity);
                const description = materials?.description;
                
                // Получаем расписание из scheduleConfig
                const scheduleSlots = getActivityScheduleSlots(activity);
                const scheduleText = scheduleSlots.length > 0
                  ? scheduleSlots.length === 1
                    ? `${WEEK_DAYS[(scheduleSlots[0].dayOfWeek + 6) % 7]} ${scheduleSlots[0].startTime}-${scheduleSlots[0].endTime}`
                    : `${scheduleSlots.length} слотов в неделю`
                  : "Расписание не указано";

                return (
                  <Card 
                    key={activity.id} 
                    className="hover-elevate cursor-pointer" 
                    data-testid={`class-card-${activity.id}`}
                    onClick={() => setLocation(`/activities/${activity.id}`)}
                  >
                    <CardHeader className="pb-3">
                      <div className="flex items-start justify-between gap-2">
                        <CardTitle className="text-lg">{activity.name}</CardTitle>
                        <div 
                          className="w-4 h-4 rounded-full flex-shrink-0" 
                          style={{ backgroundColor: color }}
                        />
                      </div>
                      {description && (
                        <p className="text-sm text-muted-foreground">{description}</p>
                      )}
                    </CardHeader>
                    <CardContent className="space-y-2">
                      <div className="flex items-center gap-2 text-sm">
                        <Calendar className="h-4 w-4 text-muted-foreground" />
                        <span>{scheduleText}</span>
                      </div>
                      <div className="flex items-center gap-2 text-sm">
                        <Users className="h-4 w-4 text-muted-foreground" />
                        <span>{activityStudentCounts.get(activity.id) ?? 0} учеников</span>
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
