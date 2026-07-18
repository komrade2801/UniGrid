import { z } from "zod";
import { userProfileDataSchema, memberInternalProfileSchema, loginSchema, emailSchema, phoneSchema } from "@shared/schema";

/** Опциональный email (пустая строка → undefined) */
const optionalEmail = emailSchema.or(z.literal("")).transform((val) => (val === "" ? undefined : val)).optional();
/** Опциональный телефон (пустая строка → undefined) */
const optionalPhone = z.union([phoneSchema, z.literal("")]).transform((val) => (val === "" ? undefined : val)).optional();

/**
 * DTO для создания члена организации
 */
export const createMemberDto = z.object({
  // === ОБЯЗАТЕЛЬНЫЕ ПОЛЯ ===
  login: loginSchema,
  email: optionalEmail,
  password: z.string().min(8, "Пароль должен быть минимум 8 символов"),
  fullName: z.string().min(1, "Имя обязательно"),
  roleId: z.string().uuid("Некорректный ID роли"),
  
  // === ОПЦИОНАЛЬНЫЕ ПОЛЯ ===
  childId: z.string().uuid("Некорректный ID ученика").optional(), // ID ученика для привязки родителя
  phone: optionalPhone,
  avatarUrl: z.string().url("Некорректный URL").optional(),
  
  // === ПОЛЯ для users.profile_data (JSONB) ===
  profileData: z.object({
    bio: z.string().optional(),
    telegram: z.string().optional(),
    theme: z.enum(["light", "dark", "system"]).optional(),
    language: z.string().optional(),
    birthDate: z.string().optional(),
    address: z.string().optional(),
    notificationPreferences: z.object({
      email: z.boolean().optional(),
      push: z.boolean().optional(),
      sms: z.boolean().optional(),
    }).optional(),
  }).optional(),
  
  // === ПОЛЯ для organization_members.internal_profile_data (JSONB) ===
  internalProfileData: z.object({
    position: z.string().optional(),
    notes: z.string().optional(),
    hireDate: z.string().optional(),
    emergencyContact: z.object({
      name: z.string(),
      phone: z.string(),
      relationship: z.string(),
    }).optional(),
  }).optional(),
});

export type CreateMemberDto = z.infer<typeof createMemberDto>;

/**
 * DTO для обновления члена организации
 */
export const updateMemberDto = z.object({
  fullName: z.string().min(1).optional(),
  login: loginSchema.optional(),
  email: optionalEmail,
  password: z.string().min(8, "Пароль должен быть минимум 8 символов").optional(),
  phone: optionalPhone,
  avatarUrl: z.string().url().optional(),
  roleId: z.string().uuid().optional(),
  isActive: z.boolean().optional(),
  childId: z.string().uuid("Некорректный ID ученика").optional(), // ID ученика для привязки родителя
  
  // Обновление profile_data (частичное)
  profileData: z.object({
    bio: z.string().optional(),
    telegram: z.string().optional(),
    theme: z.enum(["light", "dark", "system"]).optional(),
    language: z.string().optional(),
    birthDate: z.string().optional(),
    address: z.string().optional(),
    notificationPreferences: z.object({
      email: z.boolean().optional(),
      push: z.boolean().optional(),
      sms: z.boolean().optional(),
    }).optional(),
  }).optional(),
  
  // Обновление internal_profile_data (частичное)
  internalProfileData: z.object({
    position: z.string().optional(),
    notes: z.string().optional(),
    hireDate: z.string().optional(),
    emergencyContact: z.object({
      name: z.string(),
      phone: z.string(),
      relationship: z.string(),
    }).optional(),
  }).optional(),
});

export type UpdateMemberDto = z.infer<typeof updateMemberDto>;

