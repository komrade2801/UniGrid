import { client } from "@/lib/api";
import type { CreateUserFormData, UpdateUserFormData } from "@/lib/user-schemas";
import { transformCreateFormToAPI, transformUpdateFormToAPI } from "@/lib/user-schemas";

/**
 * Типы ответов от API
 */
export interface ParticipantResponse {
  id: string;
  fullName: string;
  login: string | null;
  email: string | null;
  phone: string | null;
  avatarUrl: string | null;
  role: string;
  roleId: string;
  isActive: boolean;
  createdAt: string;
  userId: string;
  bio: string | null;
  telegram: string | null;
  whatsapp: string | null;
  theme: string | null;
  birthDate: string | null;
  position: string | null;
  notes: string | null;
  parent: {
    email: string | null;
    phone: string | null;
  } | null;
  childId: string | null;
}

export interface Role {
  id: string;
  name: string;
  isSystem: boolean;
}

/**
 * Получить список всех участников организации
 */
export async function getParticipants(): Promise<ParticipantResponse[]> {
  const response = await client.api.participants.$get();
  
  if (!response.ok) {
    const error = await response.json();
    throw new Error(error.error || "Не удалось получить список участников");
  }
  
  return await response.json();
}

/**
 * Получить одного участника по ID
 */
export async function getParticipant(id: string): Promise<ParticipantResponse> {
  const response = await client.api.participants[":id"].$get({
    param: { id },
  });
  
  if (!response.ok) {
    const error = await response.json();
    throw new Error(error.error || "Не удалось получить участника");
  }
  
  return await response.json();
}

/**
 * Создать нового участника
 */
export async function createParticipant(data: CreateUserFormData): Promise<ParticipantResponse> {
  const response = await client.api.participants.$post({
    json: transformCreateFormToAPI(data),
  });
  
  if (!response.ok) {
    const errorData = await response.json();
    const error: any = new Error(errorData.error || "Не удалось создать участника");
    error.response = { data: errorData, status: response.status };
    error.data = errorData;
    throw error;
  }
  
  return await response.json();
}

/**
 * Публичная регистрация нового участника (без авторизации)
 */
export async function publicRegister(data: CreateUserFormData & { organizationId?: string }): Promise<ParticipantResponse> {
  const apiUrl = import.meta.env.VITE_API_URL;
  let url: URL;
  
  if (apiUrl) {
    // Если VITE_API_URL установлен, используем его
    url = new URL(`${apiUrl}/api/public/register`);
  } else {
    // Иначе используем относительный путь (будет работать через Vite прокси)
    url = new URL('/api/public/register', window.location.origin);
  }
  
  // Если organizationId есть в данных, передаем его в query параметре
  if (data.organizationId) {
    url.searchParams.append('organizationId', data.organizationId);
  }
  
  // Удаляем organizationId из тела запроса перед отправкой
  const { organizationId, ...requestBody } = data;
  
  const response = await fetch(url.toString(), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(transformCreateFormToAPI(requestBody as CreateUserFormData)),
  });
  
  if (!response.ok) {
    const errorData = await response.json().catch(() => ({ error: 'Не удалось завершить регистрацию' }));
    const error: any = new Error(errorData.error || "Не удалось завершить регистрацию");
    error.response = { data: errorData, status: response.status };
    error.data = errorData;
    throw error;
  }
  
  return await response.json();
}

/**
 * Обновить участника
 */
export async function updateParticipant(
  id: string,
  data: UpdateUserFormData
): Promise<ParticipantResponse> {
  const response = await client.api.participants[":id"].$put({
    param: { id },
    json: transformUpdateFormToAPI(data),
  });
  
  if (!response.ok) {
    const error = await response.json();
    throw new Error(error.error || "Не удалось обновить участника");
  }
  
  return await response.json();
}

/**
 * Удалить участника из организации
 */
export async function deleteParticipant(id: string): Promise<void> {
  const response = await client.api.participants[":id"].$delete({
    param: { id },
  });
  
  if (!response.ok) {
    const error = await response.json();
    throw new Error(error.error || "Не удалось удалить участника");
  }
}

/**
 * Получить список ролей
 */
export async function getRoles(): Promise<Role[]> {
  const response = await client.api.roles.$get();
  
  if (!response.ok) {
    const error = await response.json();
    throw new Error(error.error || "Не удалось получить список ролей");
  }
  
  return await response.json();
}

/**
 * Получить список ролей (публичный endpoint, без авторизации)
 */
export async function getRolesPublic(): Promise<Role[]> {
  const apiUrl = import.meta.env.VITE_API_URL;
  let url: string;
  
  if (apiUrl) {
    // Если VITE_API_URL установлен, используем его
    url = `${apiUrl}/api/roles/public`;
  } else {
    // Иначе используем относительный путь (будет работать через Vite прокси)
    url = '/api/roles/public';
  }
  
  const response = await fetch(url, {
    method: 'GET',
    headers: {
      'Content-Type': 'application/json',
    },
  });
  
  if (!response.ok) {
    const error = await response.json().catch(() => ({ error: 'Не удалось получить список ролей' }));
    throw new Error(error.error || "Не удалось получить список ролей");
  }
  
  return await response.json();
}





