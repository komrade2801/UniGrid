import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  SidebarHeader,
  SidebarFooter,
  useSidebar,
} from "@/components/ui/sidebar";
import {
  LayoutDashboard,
  Users,
  Calendar,
  DollarSign,
  FileText,
  Settings,
  Bell,
  MapPin,
  ClipboardCheck,
  BarChart3,
  GraduationCap,
  ClipboardList,
  UsersRound,
  ChevronRight,
  User,
  Dumbbell,
} from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Link, useLocation } from "wouter";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { usePermissions, useRole } from "@/hooks/use-permissions";
import { useAuth } from "@/contexts/auth-context";

export type UserRole = "owner" | "admin" | "trainer" | "parent" | "student";

interface AppSidebarProps {
  role: UserRole;
  userName: string;
  userAvatar?: string;
  onLogout: () => void;
}

import type { MenuVisibilityKey, MenuVisibilityPrefs } from "@/lib/menu-visibility";

type MenuItem = {
  title: string;
  url?: string;
  icon: any;
  menuKey?: MenuVisibilityKey; // Ключ для настройки видимости в профиле (Интерфейс)
  permission?: string; // Разрешение для проверки доступа
  hideForRoles?: UserRole[]; // Роли, для которых скрыть этот пункт
  items?: { 
    title: string; 
    url: string; 
    icon: any;
    menuKey?: MenuVisibilityKey;
    permission?: string;
    hideForRoles?: UserRole[];
  }[];
};

/**
 * Все возможные пункты меню с их разрешениями
 * Меню формируется динамически на основе разрешений пользователя
 */
const allMenuItems: MenuItem[] = [
  { 
    title: "Календарь", 
    url: "/calendar", 
    icon: Calendar,
    menuKey: "calendar",
  },
  { 
    title: "Дашборд", 
    url: "/dashboard", 
    icon: LayoutDashboard,
    menuKey: "dashboard",
    permission: "dashboard.view",
  },
  {
    title: "Управление событиями",
    icon: ClipboardCheck,
    permission: "schedule.view",
    hideForRoles: ["parent", "student"],
    items: [
      { title: "События", url: "/events", icon: Calendar, menuKey: "events", permission: "schedule.view" },
      { title: "Учебные группы", url: "/cohorts", icon: Users, menuKey: "cohorts", permission: "groups.view" },
      { title: "Тренировки", url: "/activities", icon: Dumbbell, menuKey: "activities", permission: "groups.view" },
      { title: "История посещаемости", url: "/attendance-history", icon: ClipboardList, menuKey: "attendanceHistory", permission: "attendance.viewHistory" },
    ],
  },
  { 
    title: "Пользователи", 
    url: "/users", 
    icon: Users,
    menuKey: "users",
    permission: "participants.viewProfile",
    hideForRoles: ["trainer", "parent", "student"],
  },
  { 
    title: "Локации", 
    url: "/locations", 
    icon: MapPin,
    menuKey: "locations",
    permission: "locations.view",
    hideForRoles: ["parent", "student"],
  },
  { 
    title: "Уведомления", 
    url: "/notifications", 
    icon: Bell,
    menuKey: "notifications",
    permission: "notifications.send",
  },
  { 
    title: "Мои ученики", 
    url: "/trainer/students", 
    icon: GraduationCap,
    menuKey: "trainerStudents",
    permission: "participants.viewStudents",
    hideForRoles: ["owner", "admin", "parent", "student"],
  },
  { 
    title: "Расписание", 
    url: "/schedule", 
    icon: ClipboardCheck,
    menuKey: "schedule",
    permission: "schedule.view",
    hideForRoles: ["owner", "admin"],
  },
  {
    title: "Настройки школы",
    url: "/organization/settings",
    icon: Settings,
    menuKey: "organizationSettings",
    permission: "settings.view",
  },
];

const roleLabels = {
  owner: "Владелец",
  admin: "Администратор",
  trainer: "Тренер",
  parent: "Родитель",
  student: "Ученик",
};

/**
 * Фильтрует пункты меню на основе разрешений пользователя и роли
 */
function filterMenuItems(
  items: MenuItem[], 
  can: (permission: string) => boolean,
  currentRole: UserRole
): MenuItem[] {
  return items
    .filter((item) => {
      if (item.hideForRoles?.includes(currentRole)) return false;
      if (!item.permission) return true;
      return can(item.permission);
    })
    .map((item) => {
      if (item.items) {
        const filteredSubItems = item.items.filter((subItem) => {
          if (subItem.hideForRoles?.includes(currentRole)) return false;
          if (!subItem.permission) return true;
          return can(subItem.permission);
        });
        if (filteredSubItems.length === 0) return null;
        return { ...item, items: filteredSubItems };
      }
      return item;
    })
    .filter((item): item is MenuItem => item !== null);
}

/** Скрывает пункты/подпункты по настройкам видимости из профиля (Интерфейс) */
function applyMenuVisibilityFilter(items: MenuItem[], menuVisibility: MenuVisibilityPrefs | null | undefined): MenuItem[] {
  if (!menuVisibility || typeof menuVisibility !== "object") return items;
  return items
    .filter((item) => {
      if (item.menuKey && menuVisibility[item.menuKey] === false) return false;
      if (item.items) {
        const visibleSub = item.items.filter(
          (sub) => sub.menuKey === undefined || menuVisibility[sub.menuKey] !== false
        );
        return visibleSub.length > 0;
      }
      return true;
    })
    .map((item) => {
      if (item.items) {
        const filteredSubItems = item.items.filter(
          (sub) => sub.menuKey === undefined || menuVisibility[sub.menuKey as MenuVisibilityKey] !== false
        );
        return { ...item, items: filteredSubItems };
      }
      return item;
    });
}

export function AppSidebar({ role, userName, userAvatar, onLogout }: AppSidebarProps) {
  const [location, setLocation] = useLocation();
  const { setOpenMobile } = useSidebar();
  const permissions = usePermissions();
  const currentRole = useRole();
  const { userProfile } = useAuth();
  const menuVisibility = userProfile?.user?.profileData?.menuVisibility as MenuVisibilityPrefs | undefined;

  const can = (permission: string): boolean => {
    const parts = permission.split(".");
    let current: any = permissions;
    for (const part of parts) {
      if (current === null || current === undefined) return false;
      current = current[part];
    }
    return Boolean(current);
  };

  const byPermission = filterMenuItems(allMenuItems, can, role);
  const visibleItems = applyMenuVisibilityFilter(byPermission, menuVisibility);

  const handleProfileClick = () => {
    setLocation("/profile");
  };

  const isSubItemActive = (subItems: { url: string }[]) => {
    return subItems.some(subItem => location === subItem.url);
  };

  // Получаем название роли для отображения
  const roleLabel = currentRole 
    ? roleLabels[role] || currentRole
    : roleLabels[role];

  return (
    <Sidebar>
      <SidebarHeader className="p-4">
        <div 
          onClick={onLogout} 
          data-testid="link-logo"
          className="flex items-center gap-2 cursor-pointer hover-elevate rounded-lg p-2 -m-2 active-elevate-2"
        >
          <div className="flex h-10 w-10 items-center justify-center rounded-xl overflow-hidden">
            <img src="/logo.png" alt="UniGrid" className="h-full w-full object-cover" />
          </div>
          <div>
            <h2 className="text-xl font-bold text-foreground">UniGrid</h2>
            <p className="text-xs text-muted-foreground">Личный кабинет</p>
          </div>
        </div>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>{roleLabel}</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {visibleItems.map((item) => {
                // Если есть подменю
                if (item.items) {
                  return (
                    <Collapsible
                      key={item.title}
                      asChild
                      defaultOpen={isSubItemActive(item.items)}
                    >
                      <SidebarMenuItem>
                        <CollapsibleTrigger asChild>
                          <SidebarMenuButton 
                            data-testid={`button-sidebar-${item.title.toLowerCase().replace(/\s+/g, '-')}`}
                          >
                            <item.icon className="h-4 w-4" />
                            <span>{item.title}</span>
                            <ChevronRight className="ml-auto h-4 w-4 transition-transform duration-200 group-data-[state=open]/collapsible:rotate-90" />
                          </SidebarMenuButton>
                        </CollapsibleTrigger>
                        <CollapsibleContent>
                          <SidebarMenuSub>
                            {item.items.map((subItem) => (
                              <SidebarMenuSubItem key={subItem.title}>
                                <SidebarMenuSubButton 
                                  asChild 
                                  isActive={location === subItem.url}
                                >
                                  <Link
                                    href={subItem.url}
                                    data-testid={`link-sidebar-${subItem.title.toLowerCase().replace(/\s+/g, '-')}`}
                                    onClick={() => setOpenMobile(false)}
                                  >
                                    <subItem.icon className="h-4 w-4" />
                                    <span>{subItem.title}</span>
                                  </Link>
                                </SidebarMenuSubButton>
                              </SidebarMenuSubItem>
                            ))}
                          </SidebarMenuSub>
                        </CollapsibleContent>
                      </SidebarMenuItem>
                    </Collapsible>
                  );
                }
                
                // Обычный пункт меню без подменю
                return (
                  <SidebarMenuItem key={item.title}>
                    <SidebarMenuButton 
                      asChild 
                      isActive={location === item.url}
                    >
                      <Link
                        href={item.url!}
                        data-testid={`link-sidebar-${item.title.toLowerCase().replace(/\s+/g, '-')}`}
                        onClick={() => setOpenMobile(false)}
                      >
                        <item.icon className="h-4 w-4" />
                        <span>{item.title}</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter className="p-4">
        <div 
          onClick={() => {
            handleProfileClick();
            setOpenMobile(false);
          }}
          data-testid="link-user-profile"
          className="flex items-center gap-3 cursor-pointer hover-elevate rounded-lg p-2 -m-2 active-elevate-2"
        >
          <Avatar className="h-8 w-8">
            <AvatarImage src={userAvatar} />
            <AvatarFallback>{userName.slice(0, 2).toUpperCase()}</AvatarFallback>
          </Avatar>
          <div className="flex-1 overflow-hidden">
            <p className="text-sm font-medium truncate">{userName}</p>
            <p className="text-xs text-muted-foreground">{roleLabel}</p>
          </div>
        </div>
      </SidebarFooter>
    </Sidebar>
  );
}
