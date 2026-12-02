"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { getVisibleNavSections } from "./nav-config";
import { NavIcon } from "./nav-icon";
import { useAuthStore } from "@/core/auth/auth.store";

export function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const role = useAuthStore((s) => s.user?.role);
  const visibleSections = getVisibleNavSections(role);

  return (
    <>
      {/* الشعار */}
      <div className="flex h-16 items-center gap-3 border-b px-6">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary font-bold text-primary-foreground">
          ف
        </div>
        <div className="min-w-0">
          <p className="truncate text-sm font-bold leading-tight">الفهد جروب</p>
          <p className="truncate text-xs text-muted-foreground">نظام الإدارة</p>
        </div>
      </div>

      {/* التنقل */}
      <nav aria-label="التنقل الرئيسي" className="flex-1 space-y-6 overflow-y-auto p-4">
        {visibleSections.length === 0 ? (
          <p className="px-3 py-6 text-center text-xs text-muted-foreground">
            لا توجد صفحات متاحة لدورك الحالي.
          </p>
        ) : (
          visibleSections.map((section) => (
            <div key={section.title}>
              <p className="mb-2 px-3 text-xs font-medium text-muted-foreground">{section.title}</p>
              <ul className="space-y-1">
                {section.items.map((item) => {
                  const isActive =
                    !item.comingSoon &&
                    Boolean(
                      pathname &&
                        (pathname === item.href || pathname.startsWith(`${item.href}/`))
                    );
                  const linkClassName = cn(
                    "flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors",
                    isActive
                      ? "bg-primary font-medium text-primary-foreground"
                      : "text-foreground/80 hover:bg-accent hover:text-accent-foreground",
                    item.comingSoon && "pointer-events-none opacity-60"
                  );

                  return (
                    <li key={item.href}>
                      {item.comingSoon ? (
                        <span className={linkClassName} aria-disabled="true" title="قريباً">
                          <NavIcon name={item.icon} className="h-4 w-4 shrink-0" />
                          <span className="flex-1">{item.label}</span>
                          <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">
                            قريباً
                          </span>
                        </span>
                      ) : (
                        <Link
                          href={item.href}
                          onClick={onNavigate}
                          aria-current={isActive ? "page" : undefined}
                          className={linkClassName}
                        >
                          <NavIcon name={item.icon} className="h-4 w-4 shrink-0" />
                          <span className="truncate">{item.label}</span>
                        </Link>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))
        )}
      </nav>
    </>
  );
}
