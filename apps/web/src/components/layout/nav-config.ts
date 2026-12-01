// src/components/layout/nav-config.ts
import type { Permission } from "@/core/permissions/permissions";

export interface NavItem {
  label: string;
  href: string;
  icon: string; // اسم أيقونة lucide — هنعمل mapping ليها في الـ Sidebar
  permission: Permission;
  comingSoon?: boolean;
}

export interface NavSection {
  title: string; // عنوان القسم (اختياري للعرض)
  items: NavItem[];
}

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
    title: "العمليات",
    items: [
      {
        label: "الحضور",
        href: "/attendance",
        icon: "CalendarCheck",
        permission: "attendance.view",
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
        permission: "warehouses.view",
        comingSoon: true,
      },
      {
        label: "المخزون",
        href: "/inventory",
        icon: "Package",
        permission: "inventory.view",
        comingSoon: true,
      },
      {
        label: "الراوترات",
        href: "/routers",
        icon: "Router",
        permission: "routers.view",
        comingSoon: true,
      },
      {
        label: "عناوين IP",
        href: "/ip-management",
        icon: "Network",
        permission: "ips.view",
        comingSoon: true,
      },
    ],
  },
  {
    title: "الإدارة",
    items: [
      { label: "الموظفون", href: "/employees", icon: "Users", permission: "employees.view" },
      {
        label: "التقارير",
        href: "/reports",
        icon: "BarChart3",
        permission: "reports.view",
        comingSoon: true,
      },
      {
        label: "الإعدادات",
        href: "/settings",
        icon: "Settings",
        permission: "settings.manage",
        comingSoon: true,
      },
    ],
  },
];
