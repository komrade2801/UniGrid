import type { Group, GroupScheduleConfig, GroupMaterials, OrganizationMember } from "@shared/schema";
import { z } from "zod";

/**
 * Получить название группы (title/name)
 */
export function getGroupTitle(group: Group): string {
  return group.name || "";
}

/**
 * Получить описание группы
 */
export function getGroupDescription(group: Group): string {
  return group.materials?.syllabus || group.materials?.description || "";
}

/**
 * Нормализовать расписание группы (поддержка старой и новой структуры)
 */
export function getGroupSchedule(group: Group): {
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  recurring: boolean;
} | null {
  const config = group.scheduleConfig;
  if (!config) return null;

  // Новая структура: slots[]
  if (config.slots && config.slots.length > 0) {
    const slot = config.slots[0];
    return {
      dayOfWeek: slot.dayOfWeek,
      startTime: slot.startTime,
      endTime: slot.endTime,
      recurring: true, // По умолчанию для slots
    };
  }

  // Старая структура: прямой объект
  if (config.dayOfWeek !== undefined && config.startTime && config.endTime) {
    return {
      dayOfWeek: config.dayOfWeek,
      startTime: config.startTime,
      endTime: config.endTime,
      recurring: config.recurring ?? true,
    };
  }

  return null;
}

/**
 * Получить все слоты расписания (для групп с несколькими временными слотами)
 */
export function getGroupScheduleSlots(group: Group): Array<{
  dayOfWeek: number;
  startTime: string;
  endTime: string;
}> {
  const config = group.scheduleConfig;
  if (!config) return [];

  // Новая структура: slots[]
  if (config.slots && config.slots.length > 0) {
    return config.slots;
  }

  // Старая структура: один слот
  if (config.dayOfWeek !== undefined && config.startTime && config.endTime) {
    return [{
      dayOfWeek: config.dayOfWeek,
      startTime: config.startTime,
      endTime: config.endTime,
    }];
  }

  return [];
}

/**
 * Получить тренеров группы из groupStaff
 * @param group - группа
 * @param staff - массив всех участников организации
 * @param groupStaff - массив связей group_staff (нужно будет получать через API)
 */
export function getGroupTrainers(
  group: Group,
  staff: OrganizationMember[] = [],
  groupStaff: Array<{ groupId: string; staffMemberId: string; roleInGroup: string }> = []
): OrganizationMember[] {
  // Фильтруем по roleInGroup: 'head_coach' или 'trainer'
  const trainerIds = groupStaff
    .filter(gs => gs.groupId === group.id && (gs.roleInGroup === 'head_coach' || gs.roleInGroup === 'trainer'))
    .map(gs => gs.staffMemberId);

  return staff.filter(member => trainerIds.includes(member.id));
}

/**
 * Получить администраторов группы из groupStaff
 */
export function getGroupAdministrators(
  group: Group,
  staff: OrganizationMember[] = [],
  groupStaff: Array<{ groupId: string; staffMemberId: string; roleInGroup: string }> = []
): OrganizationMember[] {
  const adminIds = groupStaff
    .filter(gs => gs.groupId === group.id && gs.roleInGroup === 'administrator')
    .map(gs => gs.staffMemberId);

  return staff.filter(member => adminIds.includes(member.id));
}

/**
 * Получить студентов группы из groupStudents
 * @param group - группа
 * @param students - массив всех участников организации
 * @param groupStudents - массив связей group_students (нужно будет получать через API)
 */
export function getGroupStudents(
  group: Group,
  students: OrganizationMember[] = [],
  groupStudents: Array<{ groupId: string; studentId: string; status: string }> = []
): OrganizationMember[] {
  const studentIds = groupStudents
    .filter(gs => gs.groupId === group.id && gs.status === 'active')
    .map(gs => gs.studentId);

  return students.filter(member => studentIds.includes(member.id));
}

/**
 * Получить ID основного тренера (head_coach)
 */
export function getGroupTrainerId(
  group: Group,
  groupStaff: Array<{ groupId: string; staffMemberId: string; roleInGroup: string }> = []
): string | null {
  const headCoach = groupStaff.find(
    gs => gs.groupId === group.id && gs.roleInGroup === 'head_coach'
  );
  return headCoach?.staffMemberId || null;
}

/**
 * Получить настройки оплаты
 */
export function getGroupPricing(group: Group): {
  paymentType: "monthly_subscription" | "class_package" | "deposit";
  monthlyPrice?: number;
  classPackageCount?: number;
  classPackagePrice?: number;
  depositPricePerClass?: number;
} | null {
  return group.materials?.pricing || null;
}

/**
 * Получить настройки скидок
 */
export function getGroupDiscount(group: Group): {
  enabled: boolean;
  type: "percentage" | "fixed";
  value: number;
  description?: string;
} | null {
  return group.materials?.discount || null;
}

/**
 * Получить настройки пробных событий
 */
export function getGroupTrialSettings(group: Group): {
  enabled: boolean;
  isFree: boolean;
  discountPercentage?: number;
} | null {
  return group.materials?.trialSettings || null;
}

/**
 * Получить цвет группы
 */
export function getGroupColor(group: Group): string {
  return group.scheduleConfig?.color || "#3b82f6";
}

/**
 * Получить месячную цену (для обратной совместимости)
 */
export function getGroupMonthlyPrice(group: Group): number | null {
  // Сначала проверяем materials.pricing.monthlyPrice
  if (group.materials?.pricing?.monthlyPrice) {
    return group.materials.pricing.monthlyPrice;
  }
  // Затем materials.monthlyPrice (старая схема Group)
  if (group.materials?.monthlyPrice) {
    return group.materials.monthlyPrice;
  }
  return null;
}

/**
 * Получить максимальную вместимость группы
 */
export function getGroupCapacity(group: Group): number | null {
  return group.materials?.capacity || null;
}

/**
 * Получить локацию группы (название по ID)
 * @param group - группа
 * @param locations - массив всех локаций
 */
export function getGroupLocation(
  group: Group,
  locations: Array<{ id: string; name: string }> = []
): string | null {
  if (!group.defaultLocationId) return null;
  const location = locations.find(loc => loc.id === group.defaultLocationId);
  return location?.name || null;
}

/**
 * Преобразовать Group в старый формат Class (для обратной совместимости)
 * ВНИМАНИЕ: Эта функция временная, для плавной миграции
 */
export function groupToLegacyClass(
  group: Group,
  staff: OrganizationMember[] = [],
  students: OrganizationMember[] = [],
  locations: Array<{ id: string; name: string }> = [],
  groupStaff: Array<{ groupId: string; staffMemberId: string; roleInGroup: string }> = [],
  groupStudents: Array<{ groupId: string; studentId: string; status: string }> = []
): {
  id: string;
  title: string;
  description: string;
  trainers: string[];
  administrators: string[];
  students: string[];
  schedule: { dayOfWeek: number; startTime: string; endTime: string; recurring: boolean } | null;
  pricing: ReturnType<typeof getGroupPricing>;
  discount: ReturnType<typeof getGroupDiscount>;
  trialSettings: ReturnType<typeof getGroupTrialSettings>;
  location: string | null;
  color: string;
  groupId?: string;
} {
  const schedule = getGroupSchedule(group);
  const trainers = getGroupTrainers(group, staff, groupStaff);
  const administrators = getGroupAdministrators(group, staff, groupStaff);
  const groupStudentsList = getGroupStudents(group, students, groupStudents);

  return {
    id: group.id,
    title: getGroupTitle(group),
    description: getGroupDescription(group),
    trainers: trainers.map(t => t.id), // Или fullName, если доступно
    administrators: administrators.map(a => a.id),
    students: groupStudentsList.map(s => s.id),
    schedule,
    pricing: getGroupPricing(group),
    discount: getGroupDiscount(group),
    trialSettings: getGroupTrialSettings(group),
    location: getGroupLocation(group, locations),
    color: getGroupColor(group),
    groupId: group.id,
  };
}

/**
 * Zod схемы для валидации LegacyGroupFormData
 */
const scheduleSchema = z.object({
  dayOfWeek: z.number().min(0).max(6),
  startTime: z.string().regex(/^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$/, "Формат времени: HH:mm"),
  endTime: z.string().regex(/^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$/, "Формат времени: HH:mm"),
  recurring: z.boolean(),
});

const paymentTypeSchema = z.enum(["monthly_subscription", "class_package", "deposit"]);

const pricingSchema = z.object({
  paymentType: paymentTypeSchema,
  monthlyPrice: z.number().min(0).optional(),
  classPackageCount: z.number().min(1).optional(),
  classPackagePrice: z.number().min(0).optional(),
  depositPricePerClass: z.number().min(0).optional(),
});

const discountSchema = z.object({
  enabled: z.boolean(),
  type: z.enum(["percentage", "fixed"]),
  value: z.number().min(0),
  description: z.string().optional(),
}).optional();

const trialSettingsSchema = z.object({
  enabled: z.boolean(),
  isFree: z.boolean(),
  discountPercentage: z.number().min(0).max(100).optional(),
}).optional();

/**
 * Zod схема для формы создания/редактирования группы (старый формат для обратной совместимости)
 */
export const legacyGroupFormDataSchema = z.object({
  title: z.string().min(1, "Название обязательно"),
  description: z.string().optional(),
  trainers: z.array(z.string()).default([]),
  administrators: z.array(z.string()).default([]),
  students: z.array(z.string()).default([]),
  schedule: scheduleSchema,
  pricing: pricingSchema,
  discount: discountSchema,
  trialSettings: trialSettingsSchema,
  location: z.string().optional(),
  color: z.string().regex(/^#[0-9A-Fa-f]{6}$/, "Цвет должен быть в формате #RRGGBB").default("#3b82f6"),
  groupId: z.string().optional(),
});

/**
 * Тип для формы создания/редактирования группы (старый формат для обратной совместимости)
 */
export type LegacyGroupFormData = z.infer<typeof legacyGroupFormDataSchema>;

/**
 * Преобразовать данные формы в InsertGroup (новая схема)
 */
export function legacyFormDataToInsertGroup(
  data: LegacyGroupFormData,
  organizationId: string
): {
  organizationId: string;
  name: string;
  tags?: string[];
  defaultLocationId?: string;
  scheduleConfig?: {
    dayOfWeek?: number;
    startTime?: string;
    endTime?: string;
    recurring?: boolean;
    color?: string;
  };
  materials?: {
    syllabus?: string;
    description?: string;
    pricing?: LegacyGroupFormData["pricing"];
    discount?: LegacyGroupFormData["discount"];
    trialSettings?: LegacyGroupFormData["trialSettings"];
  };
} {
  return {
    organizationId,
    name: data.title,
    scheduleConfig: data.schedule ? {
      dayOfWeek: data.schedule.dayOfWeek,
      startTime: data.schedule.startTime,
      endTime: data.schedule.endTime,
      recurring: data.schedule.recurring,
      color: data.color,
    } : undefined,
    materials: {
      syllabus: data.description,
      description: data.description,
      pricing: data.pricing,
      discount: data.discount,
      trialSettings: data.trialSettings,
    },
    // defaultLocationId будет установлен отдельно, если location - это ID
    // Если location - это название, нужно найти ID
  };
}

/**
 * Преобразовать Group в данные формы (старый формат)
 */
export function groupToLegacyFormData(group: Group): LegacyGroupFormData {
  const schedule = getGroupSchedule(group);
  const pricing = getGroupPricing(group);
  const discount = getGroupDiscount(group);
  const trialSettings = getGroupTrialSettings(group);

  return {
    title: getGroupTitle(group),
    description: getGroupDescription(group),
    trainers: [], // Будет заполнено через groupStaff
    administrators: [], // Будет заполнено через groupStaff
    students: [], // Будет заполнено через groupStudents
    schedule: schedule || {
      dayOfWeek: 1,
      startTime: "10:00",
      endTime: "11:00",
      recurring: true,
    },
    pricing: pricing || {
      paymentType: "monthly_subscription",
      monthlyPrice: 5000,
    },
    discount: discount || {
      enabled: false,
      type: "percentage",
      value: 0,
    },
    trialSettings: trialSettings || {
      enabled: false,
      isFree: false,
    },
    color: getGroupColor(group),
    groupId: group.id,
  };
}

