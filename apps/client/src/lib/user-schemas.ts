import { z } from "zod";

/** Проверка: строка — корректная дата в формате yyyy-MM-dd */
function isValidBirthDate(val: string | undefined): boolean {
  if (!val || val.trim() === "") return true;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(val.trim());
  if (!match) return false;
  const [, y, m, d] = match;
  const year = parseInt(y!, 10);
  const month = parseInt(m!, 10) - 1;
  const day = parseInt(d!, 10);
  const date = new Date(year, month, day);
  return (
    date.getFullYear() === year &&
    date.getMonth() === month &&
    date.getDate() === day
  );
}

/**
 * Базовая схема для создания нового пользователя (фронтенд)
 */
const baseCreateUserFormSchema = z.object({
  login: z.string().min(1, "Логин обязателен"),
  email: z.string().email("Некорректный email").or(z.literal("")).transform(val => val === "" ? undefined : val).optional(),
  password: z.string().min(8, "Пароль должен быть минимум 8 символов"),
  confirmPassword: z.string().min(8, "Пароль должен быть минимум 8 символов"),
  fullName: z.string().min(1, "Имя обязательно"),
  roleId: z.string().uuid("Выберите роль"),
  // Ученик указывается только при роли «Родитель»; для остальных ролей пустая строка → undefined
  childId: z
    .string()
    .or(z.literal(""))
    .transform((val) => (val === "" ? undefined : val))
    .pipe(z.string().uuid("Выберите ученика").optional()),
  phone: z.string().or(z.literal("")).transform(val => val === "" ? undefined : val).optional(),
  telegram: z.string().or(z.literal("")).transform(val => val === "" ? undefined : val).optional(),
  bio: z.string().or(z.literal("")).transform(val => val === "" ? undefined : val).optional(),
  position: z.string().or(z.literal("")).transform(val => val === "" ? undefined : val).optional(),
  birthDate: z.string().or(z.literal("")).transform(val => val === "" ? undefined : val).optional(),
});

/**
 * Схема для создания нового пользователя с условной валидацией
 * @param roles - список ролей для проверки, является ли роль Parent
 */
export function createUserFormSchemaWithRoles(roles?: Array<{ id: string; name: string }>) {
  return baseCreateUserFormSchema
    .refine((data) => {
      // Проверяем совпадение паролей
      return data.password === data.confirmPassword;
    }, {
      message: "Пароли не совпадают",
      path: ["confirmPassword"],
    })
    .refine((data) => {
      // Если указан список ролей, проверяем, что для роли Parent указан childId
      if (roles && data.roleId) {
        const selectedRole = roles.find(r => r.id === data.roleId);
        if (selectedRole?.name === "Parent") {
          return !!data.childId;
        }
      }
      return true;
    }, {
      message: "Для роли Родитель необходимо выбрать ученика",
      path: ["childId"],
    })
    .refine((data) => isValidBirthDate(data.birthDate), {
      message: "Введите дату в формате дд.мм.гггг или выберите в календаре",
      path: ["birthDate"],
    });
}

/**
 * Базовая схема без условной валидации (для обратной совместимости)
 */
export const createUserFormSchema = baseCreateUserFormSchema
  .refine((data) => {
    // Проверяем совпадение паролей
    return data.password === data.confirmPassword;
  }, {
    message: "Пароли не совпадают",
    path: ["confirmPassword"],
  })
  .refine((data) => isValidBirthDate(data.birthDate), {
    message: "Введите дату в формате дд.мм.гггг или выберите в календаре",
    path: ["birthDate"],
  });

export type CreateUserFormData = z.infer<typeof baseCreateUserFormSchema>;

/**
 * Схема для обновления пользователя (фронтенд)
 */
export const updateUserFormSchema = z.object({
  fullName: z.string().min(1, "Имя обязательно"),
  login: z.string().min(1, "Логин обязателен").optional(),
  email: z.string().email("Некорректный email").or(z.literal("")).transform(val => val === "" ? undefined : val).optional(),
  roleId: z.string().uuid("Выберите роль"),
  phone: z.string().or(z.literal("")).transform(val => val === "" ? undefined : val).optional(),
  telegram: z.string().or(z.literal("")).transform(val => val === "" ? undefined : val).optional(),
  bio: z.string().or(z.literal("")).transform(val => val === "" ? undefined : val).optional(),
  position: z.string().or(z.literal("")).transform(val => val === "" ? undefined : val).optional(),
  birthDate: z.string().or(z.literal("")).transform(val => val === "" ? undefined : val).optional(),
  isActive: z.boolean().optional(),
  newPassword: z.string().optional(),
  confirmPassword: z.string().optional(),
}).refine((data) => {
  // Если есть новый пароль, проверяем его длину
  if (data.newPassword && data.newPassword.length > 0) {
    return data.newPassword.length >= 8;
  }
  return true;
}, {
  message: "Пароль должен быть минимум 8 символов",
  path: ["newPassword"],
}).refine((data) => {
  // Если есть новый пароль, проверяем совпадение с подтверждением
  if (data.newPassword && data.newPassword.length > 0) {
    return data.newPassword === data.confirmPassword;
  }
  return true;
}, {
  message: "Пароли не совпадают",
  path: ["confirmPassword"],
}).refine((data) => isValidBirthDate(data.birthDate), {
  message: "Введите дату в формате дд.мм.гггг или выберите в календаре",
  path: ["birthDate"],
});

export type UpdateUserFormData = z.infer<typeof updateUserFormSchema>;

/**
 * Схема для публичной регистрации (упрощенная форма)
 * Только имя, фамилия, логин, пароль и контактные данные
 */
export const publicRegistrationFormSchema = z.object({
  firstName: z.string().min(1, "Имя обязательно"),
  lastName: z.string().min(1, "Фамилия обязательна"),
  login: z.string()
    .min(3, "Логин должен быть минимум 3 символа")
    .max(50, "Логин не должен превышать 50 символов")
    .regex(/^[a-zA-Z0-9_]+$/, "Логин может содержать только буквы, цифры и подчеркивание"),
  password: z.string().min(8, "Пароль должен быть минимум 8 символов"),
  confirmPassword: z.string().min(8, "Подтвердите пароль"),
  email: z.string()
    .email("Некорректный email")
    .optional()
    .or(z.literal("")),
  phone: z.string().optional().or(z.literal("")),
  telegram: z.string().optional().or(z.literal("")),
}).refine((data) => {
  // Проверяем совпадение паролей
  return data.password === data.confirmPassword;
}, {
  message: "Пароли не совпадают",
  path: ["confirmPassword"],
}).refine((data) => {
  // Хотя бы один контакт должен быть указан
  return !!(data.email || data.phone || data.telegram);
}, {
  message: "Укажите хотя бы один способ связи (email, телефон или Telegram)",
  path: ["email"],
});

export type PublicRegistrationFormData = z.infer<typeof publicRegistrationFormSchema>;

/**
 * Преобразование данных публичной регистрации в формат API
 */
export function transformPublicRegistrationToAPI(
  formData: PublicRegistrationFormData,
  defaultRoleId: string,
  organizationId: string
) {
  return {
    login: formData.login,
    email: formData.email || undefined,
    password: formData.password,
    fullName: `${formData.firstName} ${formData.lastName}`.trim(),
    roleId: defaultRoleId,
    organizationId: organizationId,
    phone: formData.phone || undefined,
    profileData: {
      telegram: formData.telegram || undefined,
      registrationSource: "public",
    },
    internalProfileData: {
      originalFirstName: formData.firstName,
      originalLastName: formData.lastName,
      registrationDate: new Date().toISOString(),
    },
  };
}

/**
 * Преобразование данных формы создания в формат API
 */
export function transformCreateFormToAPI(formData: CreateUserFormData) {
  return {
    login: formData.login,
    email: formData.email || undefined, // Преобразуем пустую строку в undefined
    password: formData.password,
    fullName: formData.fullName,
    roleId: formData.roleId,
    childId: formData.childId || undefined, // ID ученика для привязки родителя
    phone: formData.phone || undefined, // Преобразуем пустую строку в undefined
    profileData: {
      bio: formData.bio || undefined,
      telegram: formData.telegram || undefined,
      birthDate: formData.birthDate || undefined,
    },
    internalProfileData: {
      position: formData.position || undefined,
    },
  };
}

/**
 * Преобразование данных формы обновления в формат API
 */
export function transformUpdateFormToAPI(formData: UpdateUserFormData) {
  const payload: any = {
    fullName: formData.fullName,
    login: formData.login,
    email: formData.email || undefined, // Преобразуем пустую строку в undefined
    roleId: formData.roleId,
    phone: formData.phone || undefined, // Преобразуем пустую строку в undefined
    isActive: formData.isActive,
    profileData: {
      bio: formData.bio || undefined,
      telegram: formData.telegram || undefined,
      birthDate: formData.birthDate || undefined,
    },
    internalProfileData: {
      position: formData.position || undefined,
    },
  };

  // Добавляем пароль только если он был указан
  if (formData.newPassword && formData.newPassword.length > 0) {
    payload.password = formData.newPassword;
  }

  return payload;
}


