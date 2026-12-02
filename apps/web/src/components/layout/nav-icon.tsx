// src/components/layout/nav-icon.tsx
import {
  LayoutDashboard,
  CalendarCheck,
  Warehouse,
  Package,
  Router,
  Network,
  Users,
  type LucideIcon,
} from "lucide-react";

const ICONS = {
  LayoutDashboard,
  CalendarCheck,
  Warehouse,
  Package,
  Router,
  Network,
  Users,
} satisfies Record<string, LucideIcon>;

export type NavIconName = keyof typeof ICONS;

export function NavIcon({ name, className }: { name: NavIconName; className?: string }) {
  const Icon = ICONS[name] ?? LayoutDashboard;
  return <Icon className={className} aria-hidden="true" />;
}
