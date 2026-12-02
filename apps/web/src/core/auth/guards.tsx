// src/core/auth/guards.tsx
"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { getDefaultRouteForRole } from "@/components/layout/nav-config";
import { ForbiddenState } from "@/components/shared/states";
import { buttonVariants } from "@/components/ui/button";
import { useAuthStore } from "@/core/auth/auth.store";
import {
  hasAnyPermission,
  hasPermission,
  type Permission,
} from "@/core/permissions/permissions";

type RoleGuardProps = {
  children: React.ReactNode;
  title?: string;
  description?: string;
} & (
  | { permission: Permission; anyOf?: never }
  | { permission?: never; anyOf: readonly Permission[] }
);

export function RoleGuard(props: RoleGuardProps) {
  const pathname = usePathname();
  const role = useAuthStore((s) => s.user?.role);

  const isAllowed =
    "permission" in props && props.permission !== undefined
      ? hasPermission(role, props.permission)
      : hasAnyPermission(role, props.anyOf ?? []);

  if (!isAllowed) {
    const defaultRoute = getDefaultRouteForRole(role);
    const showDefaultLink = Boolean(defaultRoute && defaultRoute !== pathname);

    return (
      <ForbiddenState
        title={props.title}
        description={props.description}
        action={
          showDefaultLink && defaultRoute ? (
            <Link
              href={defaultRoute}
              className={buttonVariants({ variant: "outline", size: "sm" })}
            >
              العودة إلى الصفحة المتاحة
            </Link>
          ) : undefined
        }
      />
    );
  }

  return <>{props.children}</>;
}
