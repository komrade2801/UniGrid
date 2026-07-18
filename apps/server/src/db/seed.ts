import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as dotenv from 'dotenv';
import * as schema from '@shared/schema';
import { hash } from 'argon2';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

// Определяем тип RolePermissions локально, так как он не экспортируется из @shared/schema
type RolePermissions = {
  participants?: {
    view?: boolean;
    viewStaff?: boolean;
    viewStudents?: boolean;
    viewParents?: boolean;
    create?: boolean;
    createStaff?: boolean;
    createStudents?: boolean;
    createParents?: boolean;
    edit?: boolean;
    editOwnRank?: boolean;
    editLowerRanks?: boolean;
    editHigherRanks?: boolean;
    delete?: boolean;
    deleteOwnRank?: boolean;
    deleteLowerRanks?: boolean;
    changePassword?: boolean;
    changeRole?: boolean;
    viewProfile?: boolean;
  };
  groups?: {
    view?: boolean;
    create?: boolean;
    edit?: boolean;
    delete?: boolean;
    archive?: boolean;
    scope?: "all" | "assigned_only";
    canAssignStaff?: boolean;
    canManageStudents?: boolean;
    canManageMaterials?: boolean;
  };
  locations?: {
    view?: boolean;
    create?: boolean;
    edit?: boolean;
    delete?: boolean;
    scope?: "all" | "assigned_only";
    canAssignStaff?: boolean;
  };
  finances?: {
    viewPayments?: boolean;
    createPayments?: boolean;
    editPayments?: boolean;
    deletePayments?: boolean;
    processPayments?: boolean;
    viewSalaries?: boolean;
    editSalaries?: boolean;
    calculateSalaries?: boolean;
    viewSubscriptions?: boolean;
    createSubscriptions?: boolean;
    editSubscriptions?: boolean;
    deleteSubscriptions?: boolean;
    viewFinancialReports?: boolean;
    viewPLReports?: boolean;
    exportFinancialData?: boolean;
  };
  schedule?: {
    view?: boolean;
    edit?: boolean;
    create?: boolean;
    delete?: boolean;
    scope?: "all" | "assigned_only";
    canManageRecurrence?: boolean;
  };
  attendance?: {
    view?: boolean;
    mark?: boolean;
    edit?: boolean;
    viewHistory?: boolean;
    exportAttendance?: boolean;
    scope?: "all" | "assigned_only";
  };
  documents?: {
    view?: boolean;
    upload?: boolean;
    approve?: boolean;
    reject?: boolean;
    delete?: boolean;
    scope?: "all" | "assigned_only" | "own" | "students_only";
  };
  settings?: {
    view?: boolean;
    edit?: boolean;
    editOrganization?: boolean;
    manageRoles?: boolean;
    manageMenuVisibility?: boolean;
    manageDashboardWidgets?: boolean;
  };
  reports?: {
    view?: boolean;
    viewAttendanceReports?: boolean;
    viewFinancialReports?: boolean;
    viewStudentReports?: boolean;
    viewStaffReports?: boolean;
    exportReports?: boolean;
    scope?: "all" | "assigned_only" | "own";
  };
  notifications?: {
    view?: boolean;
    manage?: boolean;
    send?: boolean;
  };
  homework?: {
    view?: boolean;
    create?: boolean;
    edit?: boolean;
    delete?: boolean;
    grade?: boolean;
    scope?: "all" | "assigned_only" | "own";
  };
  statistics?: {
    view?: boolean;
    viewOwn?: boolean;
    viewStudents?: boolean;
    viewOrganization?: boolean;
    export?: boolean;
  };
};

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Загружаем переменные окружения только в development
// В production переменные должны быть установлены через Docker/систему
if (process.env.NODE_ENV !== "production") {
  dotenv.config({ path: resolve(__dirname, '../../.env') });
  dotenv.config({ path: resolve(__dirname, '../.env') });
}

if (!process.env.DATABASE_URL) {
  throw new Error('❌ DATABASE_URL не найден в .env');
}

// Инициализация подключения
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const db = drizzle(pool, { schema });

/** Пароль демо-учёток (только для локальной/демо среды) */
const DEMO_PASSWORD_PLAIN = "UnigridDemo2026!";
const DEMO_EMAIL_DOMAIN = "demo.unigrid.local";

// Маппинг имен переменных на реальные имена таблиц в БД
const tableNameMap: Record<string, string> = {
  'activities': 'activities',
  'participantGroups': 'participant_groups',
  'participantGroupMembers': 'participant_group_members',
  'activityAssignments': 'activity_assignments',
  'events': 'events',
  'organizationMembers': 'organization_members',
  'users': 'users',
  'organizations': 'organizations',
  'roles': 'roles',
  'locations': 'locations',
  'memberLocations': 'member_locations',
  'userRelationships': 'user_relationships',
  'payments': 'payments',
  'transactions': 'transactions',
  'attendance': 'attendance',
  'studentSubscriptions': 'student_subscriptions',
  'salarySettings': 'salary_settings',
};

const safeDelete = async (table: any, tableName: string) => {
  try {
    await db.delete(table);
    console.log(`✅ Очищена таблица: ${tableName}`);
  } catch (error: any) {
    // 42P01 - undefined_table (таблица не существует)
    if (error.code === '42P01') {
      console.log(`⚠️  Таблица ${tableName} не существует, пропускаем очистку.`);
    } 
    // 23503 - foreign_key_violation (может быть из-за restrict constraints)
    // В этом случае пробуем использовать TRUNCATE CASCADE через прямой SQL
    else if (error.code === '23503') {
      console.log(`⚠️  Ошибка foreign key для ${tableName}, пробуем TRUNCATE CASCADE...`);
      try {
        // Получаем реальное имя таблицы в БД
        const tableNameInDb = tableNameMap[tableName] || tableName.toLowerCase();
        await pool.query(`TRUNCATE TABLE "${tableNameInDb}" CASCADE`);
        console.log(`✅ Очищена таблица ${tableName} (${tableNameInDb}) через TRUNCATE CASCADE`);
      } catch (truncateError: any) {
        console.error(`❌ Не удалось очистить ${tableName}:`, truncateError.message);
        // Не останавливаем выполнение, просто логируем
      }
    } else {
      console.error(`❌ Ошибка при очистке ${tableName}:`, error.message);
      // Не останавливаем выполнение для других ошибок тоже
    }
  }
};

async function seed() {
  console.log('🌱 Начинаем посев данных (Seeding)...');

  try {
    // =========================================================================
    // 0. ИСПРАВЛЕНИЕ СУЩЕСТВУЮЩИХ ДАННЫХ
    // Устанавливаем isActive = true для всех существующих записей
    // =========================================================================
    console.log('🔧 Исправление существующих данных...');
    try {
      await pool.query(`
        UPDATE organization_members 
        SET is_active = true 
        WHERE is_active IS NULL OR is_active = false;
      `);
      console.log('✅ Существующие записи обновлены (isActive = true)');
    } catch (error: any) {
      console.log(`⚠️  Не удалось обновить существующие записи: ${error.message}`);
      // Продолжаем выполнение, это не критично
    }

    // =========================================================================
    // 1. ОЧИСТКА БАЗЫ (Teardown)
    // Удаляем в обратном порядке зависимостей (сначала дочерние, потом родительские)
    // =========================================================================
    console.log('🧹 Очистка старых данных...');
    
    // Финансы и посещаемость
    await safeDelete(schema.payments, 'payments');
    await safeDelete(schema.transactions, 'transactions');
    await safeDelete(schema.attendance, 'attendance');
    await safeDelete(schema.studentSubscriptions, 'studentSubscriptions');
    await safeDelete(schema.salarySettings, 'salarySettings');
    
    // Стаффинг (удалено - используем JSONB event_staff в events)
    
    // Учебный процесс
    await safeDelete(schema.events, 'events');
    await safeDelete(schema.activityAssignments, 'activityAssignments');
    await safeDelete(schema.participantGroupMembers, 'participantGroupMembers');
    await safeDelete(schema.activities, 'activities');
    await safeDelete(schema.participantGroups, 'participantGroups');
    await safeDelete(schema.memberLocations, 'memberLocations');
    await safeDelete(schema.locations, 'locations');
    
    // Пользователи и Организации
    await safeDelete(schema.organizationMembers, 'organizationMembers');
    await safeDelete(schema.roles, 'roles');
    await safeDelete(schema.organizations, 'organizations');
    await safeDelete(schema.userRelationships, 'userRelationships');
    await safeDelete(schema.users, 'users');

    console.log('✅ База очищена.');

    // =========================================================================
    // 2. СОЗДАНИЕ СИСТЕМНЫХ РОЛЕЙ (ШАБЛОНЫ)
    // organization_id = NULL означает, что это глобальные шаблоны
    // =========================================================================
    console.log('🎭 Создание системных ролей...');

    const rolesData: Array<{
      name: string;
      organizationId: string | null;
      isEditable: boolean;
      permissionsConfig: RolePermissions;
    }> = [
      {
        name: 'Owner',
        organizationId: null, // Системный шаблон
        isEditable: false, // Нельзя менять структуру прав владельца
        permissionsConfig: {
          participants: {
            view: true,
            viewStaff: true,
            viewStudents: true,
            viewParents: true,
            create: true,
            createStaff: true,
            createStudents: true,
            createParents: true,
            edit: true,
            editOwnRank: false, // Owner не может редактировать других Owner
            editLowerRanks: true,
            editHigherRanks: false,
            delete: true,
            deleteOwnRank: false,
            deleteLowerRanks: true,
            changePassword: true,
            changeRole: true,
            viewProfile: true,
          },
          groups: {
            view: true,
            create: true,
            edit: true,
            delete: true,
            archive: true,
            scope: 'all',
            canAssignStaff: true,
            canManageStudents: true,
            canManageMaterials: true,
          },
          locations: {
            view: true,
            create: true,
            edit: true,
            delete: true,
            scope: 'all',
            canAssignStaff: true,
          },
          finances: {
            viewPayments: true,
            createPayments: true,
            editPayments: true,
            deletePayments: true,
            processPayments: true,
            viewSalaries: true,
            editSalaries: true,
            calculateSalaries: true,
            viewSubscriptions: true,
            createSubscriptions: true,
            editSubscriptions: true,
            deleteSubscriptions: true,
            viewFinancialReports: true,
            viewPLReports: true,
            exportFinancialData: true,
          },
          schedule: {
            view: true,
            edit: true,
            create: true,
            delete: true,
            scope: 'all',
            canManageRecurrence: true,
          },
          attendance: {
            view: true,
            mark: true,
            edit: true,
            viewHistory: true,
            exportAttendance: true,
            scope: 'all',
          },
          documents: {
            view: true,
            upload: true,
            approve: true,
            reject: true,
            delete: true,
            scope: 'all',
          },
          settings: {
            view: true,
            edit: true,
            editOrganization: true,
            manageRoles: true,
            manageMenuVisibility: true,
            manageDashboardWidgets: true,
          },
          reports: {
            view: true,
            viewAttendanceReports: true,
            viewFinancialReports: true,
            viewStudentReports: true,
            viewStaffReports: true,
            exportReports: true,
            scope: 'all',
          },
          notifications: {
            view: true,
            manage: true,
            send: true,
          },
          homework: {
            view: true,
            create: true,
            edit: true,
            delete: true,
            grade: true,
            scope: 'all',
          },
          statistics: {
            view: true,
            viewOwn: true,
            viewStudents: true,
            viewOrganization: true,
            export: true,
          },
        },
      },
      {
        name: 'Admin',
        organizationId: null, // Системный шаблон
        isEditable: true,
        permissionsConfig: {
          participants: {
            view: true,
            viewStaff: true, // Администраторы видят персонал
            viewStudents: true,
            viewParents: true,
            create: true,
            createStaff: true,
            createStudents: true,
            createParents: true,
            edit: true,
            editOwnRank: false, // Не может редактировать других Admin
            editLowerRanks: true, // Может редактировать Trainer, Parent, Student
            editHigherRanks: false,
            delete: true,
            deleteOwnRank: false,
            deleteLowerRanks: true,
            changePassword: true,
            changeRole: true,
            viewProfile: true,
          },
          groups: {
            view: true,
            create: true,
            edit: true,
            delete: true,
            archive: true,
            scope: 'all', // Администраторы видят все группы
            canAssignStaff: true,
            canManageStudents: true,
            canManageMaterials: true,
          },
          locations: {
            view: true,
            create: true,
            edit: true,
            delete: true,
            scope: 'all',
            canAssignStaff: true,
          },
          finances: {
            viewPayments: true,
            createPayments: true,
            editPayments: true,
            deletePayments: false,
            processPayments: true,
            viewSalaries: false, // Админ не видит зарплаты
            editSalaries: false,
            calculateSalaries: false,
            viewSubscriptions: true,
            createSubscriptions: true,
            editSubscriptions: true,
            deleteSubscriptions: false,
            viewFinancialReports: false, // Нет доступа к финансовым отчетам
            viewPLReports: false,
            exportFinancialData: false,
          },
          schedule: {
            view: true,
            edit: true,
            create: true,
            delete: true,
            scope: 'all',
            canManageRecurrence: true,
          },
          attendance: {
            view: true,
            mark: true,
            edit: true,
            viewHistory: true,
            exportAttendance: true,
            scope: 'all',
          },
          documents: {
            view: true,
            upload: false,
            approve: true,
            reject: true,
            delete: false,
            scope: 'all',
          },
          settings: {
            view: true,
            edit: false, // Только личные настройки
            editOrganization: false,
            manageRoles: false,
            manageMenuVisibility: false,
            manageDashboardWidgets: false,
          },
          reports: {
            view: true,
            viewAttendanceReports: true,
            viewFinancialReports: false,
            viewStudentReports: true,
            viewStaffReports: true,
            exportReports: true,
            scope: 'all',
          },
          notifications: {
            view: true,
            manage: true,
            send: true,
          },
          homework: {
            view: true,
            create: false,
            edit: false,
            delete: false,
            grade: false,
            scope: 'all',
          },
          statistics: {
            view: true,
            viewOwn: true,
            viewStudents: true,
            viewOrganization: true,
            export: true,
          },
        },
      },
      {
        name: 'Trainer',
        organizationId: null, // Системный шаблон
        isEditable: true,
        permissionsConfig: {
          participants: {
            view: true,
            viewStaff: false,
            viewStudents: true, // Видит своих учеников
            viewParents: false,
            create: true, // Может создавать учеников
            createStaff: false,
            createStudents: true,
            createParents: false,
            edit: false,
            editOwnRank: false,
            editLowerRanks: false,
            editHigherRanks: false,
            delete: false,
            deleteOwnRank: false,
            deleteLowerRanks: false,
            changePassword: false,
            changeRole: false,
            viewProfile: true, // Нужно для API, но пункт меню скрыт через hideForRoles
          },
          groups: {
            view: true,
            create: false,
            edit: false,
            delete: false,
            archive: false,
            scope: 'assigned_only', // Только группы, где он в штате
            canAssignStaff: false,
            canManageStudents: true, // Может управлять учениками в своих группах
            canManageMaterials: false,
          },
          locations: {
            view: true,
            create: false,
            edit: false,
            delete: false,
            scope: 'assigned_only',
            canAssignStaff: false,
          },
          finances: {
            viewPayments: false,
            createPayments: false,
            editPayments: false,
            deletePayments: false,
            processPayments: false,
            viewSalaries: false,
            editSalaries: false,
            calculateSalaries: false,
            viewSubscriptions: false,
            createSubscriptions: false,
            editSubscriptions: false,
            deleteSubscriptions: false,
            viewFinancialReports: false,
            viewPLReports: false,
            exportFinancialData: false,
          },
          schedule: {
            view: true,
            edit: false, // Тренер не может редактировать расписание
            create: false,
            delete: false,
            scope: 'assigned_only', // Только свои занятия
            canManageRecurrence: false,
          },
          attendance: {
            view: true,
            mark: true, // Может отмечать посещаемость
            edit: true, // Может редактировать свои отметки
            viewHistory: true,
            exportAttendance: false,
            scope: 'assigned_only',
          },
          documents: {
            view: false,
            upload: false,
            approve: false,
            reject: false,
            delete: false,
            scope: 'own',
          },
          settings: {
            view: false,
            edit: false,
            editOrganization: false,
            manageRoles: false,
            manageMenuVisibility: false,
            manageDashboardWidgets: false,
          },
          reports: {
            view: true,
            viewAttendanceReports: true,
            viewFinancialReports: false,
            viewStudentReports: true,
            viewStaffReports: false,
            exportReports: false,
            scope: 'assigned_only', // Только свои занятия
          },
          notifications: {
            view: true,
            manage: false,
            send: false,
          },
          homework: {
            view: true,
            create: true,
            edit: true,
            delete: true,
            grade: true,
            scope: 'assigned_only', // Только для своих групп
          },
          statistics: {
            view: true,
            viewOwn: true,
            viewStudents: true, // Статистика своих учеников
            viewOrganization: false,
            export: false,
          },
        },
      },
      {
        name: 'Parent',
        organizationId: null, // Системный шаблон
        isEditable: true,
        permissionsConfig: {
          participants: {
            view: false,
            viewStaff: false,
            viewStudents: true, // Видит своих детей
            viewParents: false,
            create: false,
            createStaff: false,
            createStudents: false,
            createParents: false,
            edit: false,
            editOwnRank: false,
            editLowerRanks: false,
            editHigherRanks: false,
            delete: false,
            deleteOwnRank: false,
            deleteLowerRanks: false,
            changePassword: false,
            changeRole: false,
            viewProfile: true, // Нужно для API, но пункт меню скрыт через hideForRoles
          },
          groups: {
            view: true,
            create: false,
            edit: false,
            delete: false,
            archive: false,
            scope: 'assigned_only', // Только группы своих детей
            canAssignStaff: false,
            canManageStudents: false,
            canManageMaterials: false,
          },
          locations: {
            view: true, // Нужно для календаря, но пункт меню скрыт через hideForRoles
            create: false,
            edit: false,
            delete: false,
            scope: 'all', // Все локации для просмотра в календаре
            canAssignStaff: false,
          },
          finances: {
            viewPayments: true, // Видит платежи своих детей
            createPayments: true, // Может оплачивать
            editPayments: false,
            deletePayments: false,
            processPayments: false,
            viewSalaries: false,
            editSalaries: false,
            calculateSalaries: false,
            viewSubscriptions: true,
            createSubscriptions: false,
            editSubscriptions: false,
            deleteSubscriptions: false,
            viewFinancialReports: false,
            viewPLReports: false,
            exportFinancialData: false,
          },
          schedule: {
            view: true,
            edit: false,
            create: false,
            delete: false,
            scope: 'assigned_only', // Только расписание своих детей
            canManageRecurrence: false,
          },
          attendance: {
            view: true,
            mark: false,
            edit: false,
            viewHistory: true,
            exportAttendance: false,
            scope: 'assigned_only',
          },
          documents: {
            view: true,
            upload: true, // Может загружать документы детей
            approve: false,
            reject: false,
            delete: false,
            scope: 'students_only', // Только документы детей
          },
          settings: {
            view: false,
            edit: false,
            editOrganization: false,
            manageRoles: false,
            manageMenuVisibility: false,
            manageDashboardWidgets: false,
          },
          reports: {
            view: false,
            viewAttendanceReports: false,
            viewFinancialReports: false,
            viewStudentReports: false,
            viewStaffReports: false,
            exportReports: false,
            scope: 'own',
          },
          notifications: {
            view: true,
            manage: false,
            send: false,
          },
          homework: {
            view: true, // Видит домашние задания детей
            create: false,
            edit: false,
            delete: false,
            grade: false,
            scope: 'assigned_only',
          },
          statistics: {
            view: true,
            viewOwn: false,
            viewStudents: true, // Статистика детей
            viewOrganization: false,
            export: false,
          },
        },
      },
      {
        name: 'Student',
        organizationId: null, // Системный шаблон
        isEditable: true,
        permissionsConfig: {
          participants: {
            view: false,
            viewStaff: false,
            viewStudents: false,
            viewParents: false,
            create: false,
            createStaff: false,
            createStudents: false,
            createParents: false,
            edit: false,
            editOwnRank: false,
            editLowerRanks: false,
            editHigherRanks: false,
            delete: false,
            deleteOwnRank: false,
            deleteLowerRanks: false,
            changePassword: false,
            changeRole: false,
            viewProfile: true, // Нужно для API, но пункт меню скрыт через hideForRoles
          },
          groups: {
            view: true,
            create: false,
            edit: false,
            delete: false,
            archive: false,
            scope: 'assigned_only', // Только свои группы
            canAssignStaff: false,
            canManageStudents: false,
            canManageMaterials: false,
          },
          locations: {
            view: true, // Нужно для календаря, но пункт меню скрыт через hideForRoles
            create: false,
            edit: false,
            delete: false,
            scope: 'all', // Все локации для просмотра в календаре
            canAssignStaff: false,
          },
          finances: {
            viewPayments: true, // Видит свои платежи
            createPayments: false,
            editPayments: false,
            deletePayments: false,
            processPayments: false,
            viewSalaries: false,
            editSalaries: false,
            calculateSalaries: false,
            viewSubscriptions: true,
            createSubscriptions: false,
            editSubscriptions: false,
            deleteSubscriptions: false,
            viewFinancialReports: false,
            viewPLReports: false,
            exportFinancialData: false,
          },
          schedule: {
            view: true,
            edit: false,
            create: false,
            delete: false,
            scope: 'assigned_only', // Только своё расписание
            canManageRecurrence: false,
          },
          attendance: {
            view: true,
            mark: false,
            edit: false,
            viewHistory: true,
            exportAttendance: false,
            scope: 'assigned_only',
          },
          documents: {
            view: true,
            upload: true, // Может загружать свои документы
            approve: false,
            reject: false,
            delete: true, // Может удалять свои документы
            scope: 'own',
          },
          settings: {
            view: false,
            edit: false,
            editOrganization: false,
            manageRoles: false,
            manageMenuVisibility: false,
            manageDashboardWidgets: false,
          },
          reports: {
            view: false,
            viewAttendanceReports: false,
            viewFinancialReports: false,
            viewStudentReports: false,
            viewStaffReports: false,
            exportReports: false,
            scope: 'own',
          },
          notifications: {
            view: true,
            manage: false,
            send: false,
          },
          homework: {
            view: true,
            create: false,
            edit: false,
            delete: false,
            grade: false,
            scope: 'own', // Только свои задания
          },
          statistics: {
            view: true,
            viewOwn: true, // Своя статистика
            viewStudents: false,
            viewOrganization: false,
            export: false,
          },
        },
      },
    ];

    // Вставляем роли и сохраняем их ID в мапу для дальнейшего использования
    const insertedRoles = await db.insert(schema.roles).values(rolesData).returning();
    const roleMap = insertedRoles.reduce((acc, role) => {
      acc[role.name] = role.id;
      return acc;
    }, {} as Record<string, string>);

    console.log('✅ Роли созданы.');

    // =========================================================================
    // 3. СОЗДАНИЕ ВЛАДЕЛЬЦА (ROOT USER)
    // =========================================================================
    console.log('👤 Создание владельца...');

    const defaultPassword = await hash(DEMO_PASSWORD_PLAIN);

    const [ownerUser] = await db.insert(schema.users).values({
      login: 'owner',
      email: `owner@${DEMO_EMAIL_DOMAIN}`,
      passwordHash: defaultPassword,
      fullName: 'Николай Векторов',
      phone: '+79001110001',
      profileData: {
        theme: 'dark',
        language: 'ru',
        notificationPreferences: {
          email: true,
          push: true,
          sms: false,
        },
      },
    }).returning();

    // =========================================================================
    // 4. СОЗДАНИЕ ОРГАНИЗАЦИИ
    // =========================================================================
    console.log('🏢 Создание организации...');

    const [myOrg] = await db.insert(schema.organizations).values({
      name: 'Демо-клуб «Вектор»',
      ownerId: ownerUser.id,
      settings: {
        currency: 'RUB',
        timezone: 'Europe/Moscow', // Часовой пояс для корректной работы с датами
        branding: {
          primaryColor: '#2563eb',
        },
        subscriptionTypes: [],
        workingHours: {
          start: '09:00',
          end: '21:00',
        },
      },
    }).returning();

    // =========================================================================
    // 5. ПРИВЯЗКА ВЛАДЕЛЬЦА К ОРГАНИЗАЦИИ
    // Создаем запись в organization_members
    // =========================================================================
    console.log('🔗 Привязка владельца...');

    await db.insert(schema.organizationMembers).values({
      userId: ownerUser.id,
      organizationId: myOrg.id,
      roleId: roleMap['Owner'], // Используем ID системной роли Owner
      isActive: true,
      internalProfileData: {
        notes: 'Владелец организации',
      },
    });

    // =========================================================================
    // 5.1 СОЗДАНИЕ АДМИНИСТРАТОРА
    // =========================================================================
    console.log('👤 Создание администратора...');
    const [adminUser] = await db.insert(schema.users).values({
      login: 'admin',
      email: `admin@${DEMO_EMAIL_DOMAIN}`,
      passwordHash: defaultPassword,
      fullName: 'София Орлова',
      phone: '+79001110002',
      profileData: { theme: 'system' },
    }).returning();

    await db.insert(schema.organizationMembers).values({
      userId: adminUser.id,
      organizationId: myOrg.id,
      roleId: roleMap['Admin'],
      isActive: true,
      internalProfileData: { notes: 'Администратор' },
    });

    // =========================================================================
    // 6. СОЗДАНИЕ ЛОКАЦИИ
    // =========================================================================
    console.log('📍 Создание локации...');
    const [mainLocation] = await db.insert(schema.locations).values({
      organizationId: myOrg.id,
      name: 'Главный зал',
      metadata: {
        address: 'ул. Примерная, 10',
        capacity: 50,
      },
    }).returning();

    // =========================================================================
    // 7. СОЗДАНИЕ ТРЕНЕРА, РОДИТЕЛЯ И УЧЕНИКА
    // =========================================================================
    console.log('👥 Создание персонала и клиентов...');

    // Trainers
    console.log('🏋️ Создание тренеров...');
    const trainerLogins = ['trainer1', 'trainer2', 'trainer3'];
    const trainerNames = [
      'Дмитрий Козлов',
      'Виктория Семёнова',
      'Артём Новиков',
    ];
    const trainerPhones = ['+79001110011', '+79001110012', '+79001110013'];
    const trainerRanks = ['КМС', 'МС', 'МСМК'];
    const trainerMembers: Array<{ id: string; userId: string }> = [];

    for (let i = 0; i < trainerLogins.length; i++) {
      const [trainerUser] = await db.insert(schema.users).values({
        login: trainerLogins[i],
        email: `${trainerLogins[i]}@${DEMO_EMAIL_DOMAIN}`,
        passwordHash: defaultPassword,
        fullName: trainerNames[i],
        phone: trainerPhones[i],
        profileData: { theme: 'system' },
      }).returning();

      const [trainerMember] = await db.insert(schema.organizationMembers).values({
        userId: trainerUser.id,
        organizationId: myOrg.id,
        roleId: roleMap['Trainer'],
        isActive: true,
        internalProfileData: { sportData: { rank: trainerRanks[i] } },
      }).returning();

      trainerMembers.push({ id: trainerMember.id, userId: trainerUser.id });
    }

    const [parentUser] = await db.insert(schema.users).values({
      login: 'parent',
      email: `parent@${DEMO_EMAIL_DOMAIN}`,
      passwordHash: defaultPassword,
      fullName: 'Ирина Петрова',
      phone: '+79001110021',
      profileData: { theme: 'light' },
    }).returning();

    const [parentMember] = await db.insert(schema.organizationMembers).values({
      userId: parentUser.id,
      organizationId: myOrg.id,
      roleId: roleMap['Parent'],
      isActive: true,
      internalProfileData: {},
    }).returning();

    // Students (5, 55, 555, 5555, 55555)
    console.log('🎓 Создание учеников...');
    const studentLogins = ['student1', 'student2', 'student3', 'student4', 'student5'];
    const studentNames = [
      'Максим Соколов',
      'Алина Морозова',
      'Егор Волков',
      'Полина Лебедева',
      'Тимур Громов',
    ];
    const studentPhones = [
      '+79001110031',
      '+79001110032',
      '+79001110033',
      '+79001110034',
      '+79001110035',
    ];
    const studentMembers: Array<{ id: string; userId: string }> = [];

    for (let i = 0; i < studentLogins.length; i++) {
      const [studentUser] = await db.insert(schema.users).values({
        login: studentLogins[i],
        email: `${studentLogins[i]}@${DEMO_EMAIL_DOMAIN}`,
        passwordHash: defaultPassword,
        fullName: studentNames[i],
        phone: studentPhones[i],
        profileData: { theme: 'light' },
      }).returning();

      const [studentMember] = await db.insert(schema.organizationMembers).values({
        userId: studentUser.id,
        organizationId: myOrg.id,
        roleId: roleMap['Student'],
        isActive: true,
        internalProfileData: { docs: { contractNumber: `${123 + i}/25` } },
      }).returning();

      studentMembers.push({ id: studentMember.id, userId: studentUser.id });
    }

    // Link Parent and first Student
    console.log('👨‍👩‍👦 Связывание родителя и ученика...');
    await db.insert(schema.userRelationships).values({
      parentId: parentUser.id,
      childId: studentMembers[0].userId,
      relationshipType: 'mother',
    });



    console.log('🎉 SEED ВЫПОЛНЕН УСПЕШНО!');
    console.log('------------------------------------------------');
    console.log(`Организация: ${myOrg.name}`);

    if (process.env.NODE_ENV !== "production") {
      console.log(`Пароль для всех демо-учёток: ${DEMO_PASSWORD_PLAIN}`);
      console.log('Владелец:    login: owner');
      console.log('Админ:       login: admin');
      console.log('Тренеры:');
      trainerLogins.forEach((login, i) => {
        console.log(`  - login: ${login} (${trainerNames[i]})`);
      });
      console.log('Родитель:    login: parent');
      console.log('Ученики:');
      studentLogins.forEach((login, i) => {
        console.log(`  - login: ${login} (${studentNames[i]})`);
      });
    } else {
      console.log('Демо-учётки созданы. Пароли не выводятся в production.');
    }
    console.log('------------------------------------------------');

  } catch (error) {
    console.error('❌ Ошибка при выполнении seed:', error);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

seed();

