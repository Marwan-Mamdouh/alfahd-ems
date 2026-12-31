// src/components/layout/nav-config.ts
import type { Role } from "@alfahd/types";
import { hasPermission, type Permission } from "@/core/permissions/permissions";
import type { NavIconName } from "./nav-icon";

export interface NavItem {
  label: string;
  href: string;
  icon: NavIconName;
  permission: Permission;
  comingSoon?: boolean;
}

export interface NavSection {
  title: string;
  items: NavItem[];
}

/**
 * Production dashboard navigation aligned with the Phase 2 (A2) and Phase 3
 * (M3a/M3b/M3c) role matrices. All Phase 2 and Phase 3 operational routes are live.
 */
export const NAV_SECTIONS: NavSection[] = [
  {
    title: "الرئيسية",
    items: [
      {
        label: "لوحة التحكم",
        href: "/dashboard",
        icon: "LayoutDashboard",
        permission: "dashboard.view",
      },
    ],
  },
  {
    title: "العمليات الميدانية",
    items: [
      {
        label: "التذاكر الميدانية",
        href: "/tickets",
        icon: "Ticket",
        permission: "tickets.read",
      },
      {
        label: "العملاء",
        href: "/customers",
        icon: "UserCheck",
        permission: "customers.read",
      },
      {
        label: "التوزيع الصباحي",
        href: "/morning-assignment",
        icon: "CalendarClock",
        permission: "assignments.review",
      },
      {
        label: "الفنيون والتوزيع",
        href: "/technicians",
        icon: "Wrench",
        permission: "technicians.read",
      },
      {
        label: "التتبع المباشر",
        href: "/live-map",
        icon: "MapPin",
        permission: "tracking.view",
      },
    ],
  },
  {
    title: "الموارد البشرية",
    items: [
      {
        label: "الموظفون",
        href: "/employees",
        icon: "Users",
        permission: "employees.read",
      },
      {
        label: "الحضور",
        href: "/attendance",
        icon: "CalendarCheck",
        permission: "attendance.read",
      },
    ],
  },
  {
    title: "المخازن والأصول",
    items: [
      {
        label: "المخازن",
        href: "/warehouses",
        icon: "Warehouse",
        permission: "warehouses.read",
      },
      {
        label: "المخزون",
        href: "/inventory",
        icon: "Package",
        permission: "products.read",
      },
      {
        label: "الراوترات",
        href: "/routers",
        icon: "Router",
        permission: "routers.read",
      },
      {
        label: "عناوين IP",
        href: "/ip-management",
        icon: "Network",
        permission: "ips.read",
      },
    ],
  },
];

export function getVisibleNavSections(role?: Role | null): NavSection[] {
  return NAV_SECTIONS.map((section) => ({
    title: section.title,
    items: section.items.filter((item) => hasPermission(role, item.permission)),
  })).filter((section) => section.items.length > 0);
}

export function getDefaultRouteForRole(role?: Role | null): string | null {
  for (const section of getVisibleNavSections(role)) {
    const liveItem = section.items.find((item) => !item.comingSoon);
    if (liveItem) {
      return liveItem.href;
    }
  }
  return null;
}
