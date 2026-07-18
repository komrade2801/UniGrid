import { lazy, Suspense, useEffect } from "react";
import { Switch, Route, useLocation } from "wouter";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/app-sidebar";
import { ThemeToggle } from "@/components/theme-toggle";
import { NotificationBellContainer } from "@/components/notification-bell-container";
import { LoginForm } from "@/components/login-form";
import { UserProvider } from "@/contexts/user-context";
import { AuthProvider, useAuth } from "@/contexts/auth-context";
import { getUserRole, getUserName } from "@/lib/user-helpers";
import { ProtectedRoute } from "@/components/protected-route";

// Критичный путь — без lazy (логин / календарь / ошибки)
import Calendar from "@/pages/calendar";
import NotFound from "@/pages/not-found";
import Unauthorized from "@/pages/unauthorized";

// Остальные страницы — отдельные чанки
const OwnerDashboard = lazy(() => import("@/pages/owner-dashboard"));
const Events = lazy(() => import("@/pages/events"));
const Attendance = lazy(() => import("@/pages/attendance"));
const AttendanceHistory = lazy(() => import("@/pages/attendance-history"));
const Participants = lazy(() => import("@/pages/participants"));
const OwnerFinances = lazy(() => import("@/pages/owner-finances"));
const OwnerReports = lazy(() => import("@/pages/owner-reports"));
const Locations = lazy(() => import("@/pages/locations"));
const Activities = lazy(() => import("@/pages/activities"));
const ActivityDetail = lazy(() => import("@/pages/activity-detail"));
const Cohorts = lazy(() => import("@/pages/cohorts"));
const CohortDetail = lazy(() => import("@/pages/cohort-detail"));
const ParticipantProfile = lazy(() => import("@/pages/participant-profile"));
const EventDetail = lazy(() => import("@/pages/event-detail"));
const LocationDetail = lazy(() => import("@/pages/location-detail"));
const AdminPayments = lazy(() => import("@/pages/admin-payments"));
const AdminDocuments = lazy(() => import("@/pages/admin-documents"));
const AdminNotifications = lazy(() => import("@/pages/admin-notifications"));
const TrainerStudents = lazy(() => import("@/pages/trainer-students"));
const TrainerNotifications = lazy(() => import("@/pages/trainer-notifications"));
const TrainerReports = lazy(() => import("@/pages/trainer-reports"));
const ParentPayments = lazy(() => import("@/pages/parent-payments"));
const Schedule = lazy(() => import("@/pages/schedule"));
const ParentDocuments = lazy(() => import("@/pages/parent-documents"));
const StudentStatistics = lazy(() => import("@/pages/student-statistics"));
const PersonalSettings = lazy(() => import("@/pages/personal-settings"));
const OrganizationSettings = lazy(() => import("@/pages/organization-settings"));
const PublicRegistration = lazy(() => import("@/pages/public-registration"));

function PageFallback() {
  return (
    <div className="flex min-h-[40vh] items-center justify-center">
      <div className="text-muted-foreground text-sm">Загрузка страницы...</div>
    </div>
  );
}

/**
 * Универсальный роутер приложения
 * Использует ProtectedRoute для защиты маршрутов на основе разрешений
 */
function AppRouter() {
  return (
    <Suspense fallback={<PageFallback />}>
      <Switch>
        {/* Публичные маршруты (доступны всем авторизованным пользователям) */}
        <Route path="/" component={Calendar} />
        <Route path="/calendar" component={Calendar} />
        <Route path="/unauthorized" component={Unauthorized} />
        <Route path="/profile" component={PersonalSettings} />

        {/* Публичная регистрация (доступна без авторизации) */}
        <Route path="/register" component={PublicRegistration} />

        {/* Dashboard */}
        <ProtectedRoute path="/dashboard" component={OwnerDashboard} permission="dashboard.view" />

        {/* Activities */}
        <ProtectedRoute path="/activities" component={Activities} permission="groups.view" />
        <ProtectedRoute path="/activities/:id" component={ActivityDetail} permission="groups.view" />

        {/* Cohorts */}
        <ProtectedRoute path="/cohorts" component={Cohorts} permission="groups.view" />
        <ProtectedRoute path="/cohorts/:id" component={CohortDetail} permission="groups.view" />

        {/* Legacy Groups Support - Redirect or Aliases if needed */}
        <ProtectedRoute path="/groups" component={Activities} permission="groups.view" />

        {/* Events/Schedule - Unified route for all roles */}
        <ProtectedRoute path="/events" component={Events} permission="schedule.view" />
        <ProtectedRoute path="/events/:id" component={EventDetail} permission="schedule.view" />
        <ProtectedRoute path="/events/:id/attendance" component={Attendance} permission="attendance.mark" />

        {/* Attendance */}
        <ProtectedRoute path="/attendance-history" component={AttendanceHistory} permission="attendance.viewHistory" />

        {/* Participants/Users */}
        <ProtectedRoute path="/users" component={Participants} permission="participants.viewProfile" />
        <ProtectedRoute path="/users/:id" component={ParticipantProfile} permission="participants.viewProfile" />

        {/* Locations */}
        <ProtectedRoute path="/locations" component={Locations} permission="locations.view" />
        <ProtectedRoute path="/locations/:id" component={LocationDetail} permission="locations.view" />

        {/* Finances */}
        <ProtectedRoute path="/finances" component={OwnerFinances} permission="finances.viewPayments" />
        <ProtectedRoute path="/payments" component={AdminPayments} permission="finances.viewPayments" />

        {/* Documents */}
        <ProtectedRoute path="/documents" component={AdminDocuments} permission="documents.view" />

        {/* Reports */}
        <ProtectedRoute path="/reports" component={OwnerReports} permission="reports.view" />

        {/* Notifications */}
        <ProtectedRoute path="/notifications" component={AdminNotifications} permission="notifications.send" />

        {/* Settings */}
        <ProtectedRoute path="/organization/settings" component={OrganizationSettings} permission="settings.view" />

        {/* Schedule - Unified route for all roles */}
        <ProtectedRoute path="/schedule" component={Schedule} permission="schedule.view" />

        {/* Trainer specific routes */}
        <ProtectedRoute path="/trainer/events/:id/attendance" component={Attendance} permission="attendance.mark" />
        <ProtectedRoute path="/trainer/attendance-history" component={AttendanceHistory} permission="attendance.viewHistory" />
        <ProtectedRoute path="/trainer/students" component={TrainerStudents} permission="participants.viewStudents" />
        <ProtectedRoute path="/trainer/schedule" component={Schedule} permission="schedule.view" />
        <ProtectedRoute path="/trainer/notifications" component={TrainerNotifications} permission="notifications.send" />
        <ProtectedRoute path="/trainer/reports" component={TrainerReports} permission="reports.viewAttendanceReports" />

        {/* Parent specific routes */}
        <ProtectedRoute path="/parent/schedule" component={Schedule} permission="schedule.view" />
        <ProtectedRoute path="/parent/payments" component={ParentPayments} permission="finances.viewPayments" />
        <ProtectedRoute path="/parent/documents" component={ParentDocuments} permission="documents.view" />

        {/* Student specific routes */}
        <ProtectedRoute path="/student/statistics" component={StudentStatistics} permission="statistics.viewOwn" />

        {/* Admin specific routes */}
        <ProtectedRoute path="/admin/events/:id/attendance" component={Attendance} permission="attendance.mark" />
        <ProtectedRoute path="/admin/attendance-history" component={AttendanceHistory} permission="attendance.viewHistory" />
        <ProtectedRoute path="/admin/locations" component={Locations} permission="locations.view" />
        <ProtectedRoute path="/admin/payments" component={AdminPayments} permission="finances.viewPayments" />
        <ProtectedRoute path="/admin/documents" component={AdminDocuments} permission="documents.view" />
        <ProtectedRoute path="/admin/notifications" component={AdminNotifications} permission="notifications.send" />

        {/* Fallback для несуществующих маршрутов */}
        <Route component={NotFound} />
      </Switch>
    </Suspense>
  );
}

function AppContent() {
  const { user, userProfile, isLoading, isAuthenticated, logout } = useAuth();
  const [location, setLocation] = useLocation();

  // Редирект на календарь, если находимся на корневой странице
  // ВАЖНО: хуки должны вызываться до любых условных возвратов
  useEffect(() => {
    if (isAuthenticated && user && userProfile) {
      const currentPath = window.location.pathname;
      if (currentPath === "/" || currentPath === "/login") {
        setLocation("/calendar");
      }
    }
  }, [isAuthenticated, user, userProfile, setLocation]);

  const style = {
    "--sidebar-width": "16rem",
    "--sidebar-width-icon": "4rem",
  };

  // Разрешаем доступ к странице регистрации без авторизации
  const isPublicRoute = location === "/register";

  // Если это публичный маршрут (регистрация), показываем его без сайдбара и хедера
  if (isPublicRoute) {
    return (
      <div className="min-h-screen">
        <AppRouter />
      </div>
    );
  }

  // Показываем форму логина, если пользователь не авторизован и не идет загрузка
  if (!isAuthenticated && !isLoading) {
    return <LoginForm />;
  }

  // Показываем загрузку, если идет проверка аутентификации
  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="text-center">
          <div className="text-lg">Загрузка...</div>
        </div>
      </div>
    );
  }

  // Если пользователь авторизован, показываем основное приложение
  if (isAuthenticated && user && userProfile) {
    const currentRole = getUserRole(userProfile);
    const userName = getUserName(userProfile);

    return (
      <SidebarProvider style={style as React.CSSProperties}>
        <div className="flex h-screen w-full">
          <AppSidebar role={currentRole} userName={userName} onLogout={logout} />
          <div className="flex flex-col flex-1 overflow-hidden">
            <header className="flex items-center justify-between gap-2 border-b p-2 sm:p-3">
              <SidebarTrigger data-testid="button-sidebar-toggle" />
              <div className="flex items-center gap-2">
                <NotificationBellContainer role={currentRole} />
                <ThemeToggle />
              </div>
            </header>
            <main className="flex-1 overflow-auto p-4 sm:p-6">
              <UserProvider userName={userName} userRole={currentRole}>
                <AppRouter />
              </UserProvider>
            </main>
          </div>
        </div>
      </SidebarProvider>
    );
  }

  // Fallback - показываем форму логина
  return <LoginForm />;
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <TooltipProvider>
          <AppContent />
          <Toaster />
        </TooltipProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
}

export default App;
