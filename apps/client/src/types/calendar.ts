export interface CalendarEvent {
  id: string;
  title: string;
  date: string;
  startTime: string;
  endTime: string;
  color: string;
  classId?: string;
  eventId?: string;
  location?: string;
  hasStaffOverride?: boolean; // Есть ли замена тренера
  trainerName?: string; // Имя тренера (если доступно)
  trainerNames?: string[]; // Список имен тренеров (если доступно)
  isReplacement?: boolean; // Является ли событие заменой тренера
  /** Количество учеников в событии (все записи в attendance с любым статусом) */
  studentsCount?: number;
}
