/**
 * Маппинг маршрутов к разрешениям для защиты доступа
 * 
 * Если маршрут отсутствует в этом маппинге, он считается публичным
 * (доступен всем авторизованным пользователям)
 */
export const ROUTE_PERMISSIONS: Record<string, string> = {
  // Dashboard
  "/dashboard": "dashboard.view",
  
  // Groups
  "/groups": "groups.view",
  "/groups/:id": "groups.view",
  
  // Activities
  "/activities": "groups.view",
  "/activities/:id": "groups.view",
  
  // Events/Schedule - Unified routes
  "/events": "schedule.view",
  "/events/:id": "schedule.view",
  "/events/:id/attendance": "attendance.mark",
  
  // Attendance
  "/attendance-history": "attendance.viewHistory",
  
  // Participants/Users
  // Просмотр списка пользователей доступен всем (требует только просмотр профилей)
  "/users": "participants.viewProfile",
  "/users/:id": "participants.viewProfile",
  
  // Locations
  "/locations": "locations.view",
  "/locations/:id": "locations.view",
  
  // Finances
  "/finances": "finances.viewPayments",
  "/payments": "finances.viewPayments",
  
  // Homework
  "/homework": "homework.view",
  
  // Documents
  "/documents": "documents.view",
  
  // Reports
  "/reports": "reports.view",
  
  // Notifications
  "/notifications": "notifications.send",
  
  // Settings
  "/settings": "settings.view",
  
  // Trainer specific routes
  "/trainer/events": "schedule.view",
  "/trainer/events/:id/attendance": "attendance.mark",
  "/trainer/attendance-history": "attendance.viewHistory",
  "/trainer/students": "participants.viewStudents",
  "/trainer/schedule": "schedule.view",
  "/trainer/notifications": "notifications.send",
  "/trainer/reports": "reports.viewAttendanceReports",
  "/trainer/settings": "settings.view",
  
  // Parent specific routes
  "/parent/schedule": "schedule.view",
  "/parent/homework": "homework.view",
  "/parent/payments": "finances.viewPayments",
  "/parent/documents": "documents.view",
  "/parent/settings": "settings.view",
  
  // Student specific routes
  "/student/homework": "homework.view",
  "/student/statistics": "statistics.viewOwn",
  "/student/settings": "settings.view",
  
  // Admin specific routes
  "/admin/events": "schedule.view",
  "/admin/events/:id/attendance": "attendance.mark",
  "/admin/attendance-history": "attendance.viewHistory",
  "/admin/groups": "groups.view",
  "/admin/locations": "locations.view",
  "/admin/payments": "finances.viewPayments",
  "/admin/documents": "documents.view",
  "/admin/notifications": "notifications.send",
  "/admin/settings": "settings.view",
};

/**
 * Получить разрешение для маршрута
 * @param path - путь маршрута (может содержать параметры, например "/users/:id")
 * @returns разрешение или null, если маршрут публичный
 */
export function getRoutePermission(path: string): string | null {
  // Сначала проверяем точное совпадение
  if (ROUTE_PERMISSIONS[path]) {
    return ROUTE_PERMISSIONS[path];
  }
  
  // Затем проверяем паттерны с параметрами
  // Например, "/users/123" должен соответствовать "/users/:id"
  for (const [routePattern, permission] of Object.entries(ROUTE_PERMISSIONS)) {
    if (matchesRoutePattern(path, routePattern)) {
      return permission;
    }
  }
  
  return null;
}

/**
 * Проверяет, соответствует ли путь паттерну маршрута
 * Например, "/users/123" соответствует "/users/:id"
 */
function matchesRoutePattern(path: string, pattern: string): boolean {
  const pathParts = path.split("/");
  const patternParts = pattern.split("/");
  
  if (pathParts.length !== patternParts.length) {
    return false;
  }
  
  for (let i = 0; i < patternParts.length; i++) {
    const patternPart = patternParts[i];
    const pathPart = pathParts[i];
    
    // Если часть паттерна начинается с ":", это параметр - пропускаем проверку
    if (patternPart.startsWith(":")) {
      continue;
    }
    
    // Иначе части должны совпадать
    if (patternPart !== pathPart) {
      return false;
    }
  }
  
  return true;
}

