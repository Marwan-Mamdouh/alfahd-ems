"use client";

import { useMemo, useState, useRef, useEffect, useCallback } from "react";
import { AlertCircle, Check, ChevronDown, Loader2, RefreshCw, UserCheck, X } from "lucide-react";
import type { ManagerOption, ManagerSelector, Remote } from "./types";

export interface WarehouseManagerSelectProps {
  value: string;
  onChange: (value: string) => void;
  selector?: ManagerSelector;
  options?: readonly ManagerOption[] | Remote<readonly ManagerOption[]>;
  search?: string;
  onSearchChange?: (search: string) => void;
  currentOnly?: { id: string; name: string | null; reason: "inactive" | "unresolved" } | null;
  isLoading?: boolean;
  disabled?: boolean;
  error?: string;
  id?: string;
}

function isRemote(
  opt: unknown
): opt is Remote<readonly ManagerOption[]> {
  return typeof opt === "object" && opt !== null && "kind" in opt;
}

/**
 * Centralized role badge formatter typed with ManagerOption["role"].
 */
export function getRoleBadgeText(role: ManagerOption["role"]): string {
  if (role === "ADMIN") return "مدير نظام";
  if (role === "WAREHOUSE_STAFF") return "أمين مخزن";
  return role;
}

/**
 * Truthful manager display resolver.
 * Never displays "بدون مدير" when an ID is present but unlisted.
 */
export function resolveManagerDisplay(
  value: string,
  resolvedOptions: readonly ManagerOption[],
  currentOnly?: ManagerSelector["currentOnly"]
): { label: string; isUnavailable: boolean; isCurrentOnly: boolean } {
  if (!value) {
    return { label: "بدون مدير مخزن حاليًا", isUnavailable: false, isCurrentOnly: false };
  }

  const selectedOption = resolvedOptions.find((opt) => opt.id === value);
  if (selectedOption) {
    return {
      label: `${selectedOption.name} (${getRoleBadgeText(selectedOption.role)})`,
      isUnavailable: false,
      isCurrentOnly: false,
    };
  }

  if (currentOnly && currentOnly.id === value) {
    const reasonText =
      currentOnly.reason === "inactive" ? "المدير الحالي معطل" : "المدير الحالي غير متاح";
    return {
      label: `${currentOnly.name || "مدير غير محدد"} (${reasonText})`,
      isUnavailable: false,
      isCurrentOnly: true,
    };
  }

  return {
    label: "بيانات المدير الحالي غير متاحة",
    isUnavailable: true,
    isCurrentOnly: false,
  };
}

export function WarehouseManagerSelect({
  value,
  onChange,
  selector,
  options: directOptions,
  search: externalSearch,
  onSearchChange: externalOnSearchChange,
  currentOnly: directCurrentOnly,
  isLoading = false,
  disabled = false,
  error,
  id = "warehouse-manager",
}: WarehouseManagerSelectProps) {
  const [internalSearch, setInternalSearch] = useState("");
  const [isOpen, setIsOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const listboxRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  // Reconcile props from selector object or direct props
  const rawOptions = selector?.options ?? directOptions;
  const search = selector?.search ?? externalSearch ?? internalSearch;
  const handleSearchChange =
    selector?.onSearchChange ?? externalOnSearchChange ?? setInternalSearch;
  const currentOnly = selector?.currentOnly ?? directCurrentOnly;

  // Resolve remote state
  const resolvedState = useMemo(() => {
    let options: readonly ManagerOption[] = [];
    let isRemoteLoading = false;
    let remoteErrorMessage: string | null = null;
    let remoteRetry: (() => void) | undefined;

    if (isRemote(rawOptions)) {
      if (rawOptions.kind === "loading") {
        isRemoteLoading = true;
      } else if (rawOptions.kind === "error") {
        remoteErrorMessage = rawOptions.message;
        remoteRetry = rawOptions.retry;
      } else if (rawOptions.kind === "ready") {
        options = rawOptions.value;
      }
    } else if (Array.isArray(rawOptions)) {
      options = rawOptions;
    }

    return {
      options,
      isRemoteLoading,
      remoteErrorMessage,
      remoteRetry,
    };
  }, [rawOptions]);

  const {
    options: resolvedOptions,
    isRemoteLoading,
    remoteErrorMessage,
    remoteRetry,
  } = resolvedState;

  const loading = isLoading || isRemoteLoading;

  // Filter options by search term and role eligibility (ACTIVE ADMIN or WAREHOUSE_STAFF only)
  const filteredOptions = useMemo(() => {
    const term = (search || "").trim().toLowerCase();
    return resolvedOptions.filter((opt) => {
      const roleMatches = opt.role === "ADMIN" || opt.role === "WAREHOUSE_STAFF";
      const statusMatches = opt.status === "ACTIVE";
      if (!roleMatches || !statusMatches) return false;

      if (!term) return true;
      return opt.name.toLowerCase().includes(term);
    });
  }, [resolvedOptions, search]);

  // Determine current display label truthfully
  const { label: displayLabel, isUnavailable, isCurrentOnly } = useMemo(
    () => resolveManagerDisplay(value, resolvedOptions, currentOnly),
    [value, resolvedOptions, currentOnly]
  );

  const closeDropdown = useCallback(() => {
    setIsOpen(false);
    setHighlightedIndex(-1);
    triggerRef.current?.focus();
  }, []);

  const openDropdown = useCallback(() => {
    if (disabled || loading) return;
    setIsOpen(true);
    setHighlightedIndex(-1);
  }, [disabled, loading]);

  // Auto-focus search input when opened
  useEffect(() => {
    if (isOpen) {
      searchInputRef.current?.focus();
    }
  }, [isOpen]);

  // Build selectable items list for keyboard navigation:
  // index 0: "unassigned" ("")
  // index 1 (if currentOnly): currentOnly.id
  // subsequent: filteredOptions items
  const selectableItems = useMemo(() => {
    const items: Array<{ id: string; name: string }> = [{ id: "", name: "بدون مدير مخزن حاليًا" }];
    if (currentOnly) {
      items.push({ id: currentOnly.id, name: currentOnly.name || "مدير غير محدد" });
    }
    for (const opt of filteredOptions) {
      items.push({ id: opt.id, name: opt.name });
    }
    return items;
  }, [currentOnly, filteredOptions]);

  function handleTriggerKeyDown(event: React.KeyboardEvent) {
    if (disabled || loading) return;
    if (event.key === "ArrowDown" || event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      openDropdown();
    }
  }

  function handleDropdownKeyDown(event: React.KeyboardEvent) {
    if (event.key === "Escape") {
      event.preventDefault();
      closeDropdown();
      return;
    }

    if (event.key === "ArrowDown") {
      event.preventDefault();
      setHighlightedIndex((prev) => (prev + 1 < selectableItems.length ? prev + 1 : 0));
      return;
    }

    if (event.key === "ArrowUp") {
      event.preventDefault();
      setHighlightedIndex((prev) => (prev - 1 >= 0 ? prev - 1 : selectableItems.length - 1));
      return;
    }

    if (event.key === "Enter") {
      event.preventDefault();
      if (highlightedIndex >= 0 && highlightedIndex < selectableItems.length) {
        onChange(selectableItems[highlightedIndex].id);
        closeDropdown();
      }
      return;
    }

    if (event.key === "Tab") {
      closeDropdown();
    }
  }

  return (
    <div className="relative w-full text-right" dir="rtl">
      <div className="flex items-center justify-between mb-1.5">
        <label htmlFor={id} className="block text-sm font-medium text-foreground">
          مدير المخزن المسؤول
        </label>
        {isCurrentOnly && currentOnly && (
          <span className="inline-flex items-center gap-1 text-xs text-amber-700 bg-amber-50 dark:bg-amber-950/40 dark:text-amber-300 px-2 py-0.5 rounded-full border border-amber-200 dark:border-amber-900">
            <AlertCircle className="h-3 w-3" />
            {currentOnly.reason === "inactive" ? "المدير الحالي معطل" : "المدير الحالي غير متاح"}
          </span>
        )}
        {isUnavailable && (
          <span className="inline-flex items-center gap-1 text-xs text-amber-700 bg-amber-50 dark:bg-amber-950/40 dark:text-amber-300 px-2 py-0.5 rounded-full border border-amber-200 dark:border-amber-900">
            <AlertCircle className="h-3 w-3" />
            بيانات المدير غير متاحة
          </span>
        )}
      </div>

      {/* Main trigger button with sibling clear button (no nested interactive controls) */}
      <div className="relative flex items-center">
        <button
          ref={triggerRef}
          type="button"
          id={id}
          disabled={disabled || loading}
          onClick={() => {
            if (isOpen) {
              closeDropdown();
            } else {
              openDropdown();
            }
          }}
          onKeyDown={handleTriggerKeyDown}
          aria-haspopup="listbox"
          aria-expanded={isOpen}
          aria-label="اختيار مدير المخزن"
          className={`flex h-11 w-full items-center justify-between rounded-lg border bg-background px-3 ${
            value && !disabled && !loading ? "pl-16" : ""
          } text-sm outline-none transition-colors ${
            error
              ? "border-red-500 focus:ring-2 focus:ring-red-500/20"
              : "border-slate-200 focus:border-teal-500 focus:ring-2 focus:ring-teal-500/10 dark:border-slate-800"
          } ${disabled || loading ? "cursor-not-allowed opacity-60" : "hover:border-slate-300"}`}
        >
          <span
            className={`truncate ${
              value ? "font-medium text-foreground" : "text-muted-foreground"
            }`}
          >
            {loading ? "جاري تحميل قائمة المديرين..." : displayLabel}
          </span>

          <div className="flex items-center gap-1.5 shrink-0 text-muted-foreground">
            {loading && <Loader2 className="h-4 w-4 animate-spin text-teal-600" />}
            <ChevronDown
              className={`h-4 w-4 transition-transform duration-200 ${
                isOpen ? "rotate-180" : ""
              }`}
            />
          </div>
        </button>

        {/* Valid sibling clear button - not nested inside trigger button */}
        {value && !disabled && !loading && (
          <button
            type="button"
            aria-label="إلغاء اختيار المدير"
            onClick={(e) => {
              e.stopPropagation();
              onChange("");
              triggerRef.current?.focus();
            }}
            className="absolute left-8 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:bg-slate-100 hover:text-foreground dark:hover:bg-slate-800"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}

        {/* Dropdown menu */}
        {isOpen && (
          <>
            <div
              className="fixed inset-0 z-40"
              onClick={closeDropdown}
              aria-hidden="true"
            />
            <div
              ref={listboxRef}
              className="absolute top-full z-50 mt-1 w-full rounded-xl border border-slate-200 bg-popover p-2 text-popover-foreground shadow-lg dark:border-slate-800"
              role="listbox"
              aria-label="قائمة المديرين المؤهلين"
              onKeyDown={handleDropdownKeyDown}
            >
              {/* Search bar inside dropdown */}
              <div className="p-1 mb-2">
                <input
                  ref={searchInputRef}
                  type="text"
                  value={search}
                  onChange={(e) => handleSearchChange(e.target.value)}
                  placeholder="ابحث بالاسم..."
                  aria-label="البحث عن مدير"
                  className="h-9 w-full rounded-lg border border-slate-200 bg-background px-3 text-xs outline-none focus:border-teal-500 dark:border-slate-800"
                />
              </div>

              {/* Error state inside dropdown */}
              {remoteErrorMessage && (
                <div
                  role="alert"
                  className="mb-2 flex items-center justify-between p-2 text-xs text-red-600 bg-red-50 rounded-lg dark:bg-red-950/40"
                >
                  <div className="flex items-center gap-1.5">
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                    <span>{remoteErrorMessage}</span>
                  </div>
                  {remoteRetry && (
                    <button
                      type="button"
                      onClick={() => remoteRetry?.()}
                      className="inline-flex items-center gap-1 text-teal-600 hover:underline font-semibold"
                    >
                      <RefreshCw className="h-3 w-3" />
                      إعادة المحاولة
                    </button>
                  )}
                </div>
              )}

              <div className="max-h-56 overflow-y-auto space-y-1">
                {/* Default: No manager */}
                <button
                  type="button"
                  role="option"
                  aria-selected={!value}
                  onClick={() => {
                    onChange("");
                    closeDropdown();
                  }}
                  className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-xs transition-colors ${
                    highlightedIndex === 0 ? "ring-2 ring-teal-500/30" : ""
                  } ${
                    !value
                      ? "bg-teal-50 text-teal-800 dark:bg-teal-950/40 dark:text-teal-200 font-semibold"
                      : "hover:bg-muted text-muted-foreground"
                  }`}
                >
                  <span>بدون مدير مخزن حاليًا</span>
                  {!value && <Check className="h-4 w-4 text-teal-600 shrink-0" />}
                </button>

                {/* If current manager is inactive or unresolvable, present them as retained option */}
                {currentOnly && (
                  <button
                    type="button"
                    role="option"
                    aria-selected={value === currentOnly.id}
                    onClick={() => {
                      onChange(currentOnly.id);
                      closeDropdown();
                    }}
                    className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-xs transition-colors ${
                      highlightedIndex === 1 ? "ring-2 ring-amber-500/30" : ""
                    } ${
                      value === currentOnly.id
                        ? "bg-amber-50 text-amber-900 dark:bg-amber-950/40 dark:text-amber-200 font-semibold"
                        : "hover:bg-muted text-amber-800 dark:text-amber-300"
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span className="font-medium">
                        {currentOnly.name || "مدير غير محدد"}
                      </span>
                      <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800 dark:bg-amber-900/50 dark:text-amber-300">
                        {currentOnly.reason === "inactive" ? "معطل حاليًا" : "غير مدرج"}
                      </span>
                    </div>
                    {value === currentOnly.id && (
                      <Check className="h-4 w-4 text-amber-600 shrink-0" />
                    )}
                  </button>
                )}

                {/* List of active eligible managers (ADMIN or WAREHOUSE_STAFF only, zero PII) */}
                {filteredOptions.length > 0 ? (
                  filteredOptions.map((opt, idx) => {
                    const isSelected = value === opt.id;
                    const optionIndex = (currentOnly ? 2 : 1) + idx;
                    const isHighlighted = highlightedIndex === optionIndex;

                    return (
                      <button
                        key={opt.id}
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        onClick={() => {
                          onChange(opt.id);
                          closeDropdown();
                        }}
                        className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-xs transition-colors ${
                          isHighlighted ? "ring-2 ring-teal-500/30" : ""
                        } ${
                          isSelected
                            ? "bg-teal-50 text-teal-800 dark:bg-teal-950/40 dark:text-teal-200 font-semibold"
                            : "hover:bg-muted text-foreground"
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <UserCheck className="h-3.5 w-3.5 text-teal-600 shrink-0" />
                          <span className="font-medium">{opt.name}</span>
                          <span className="rounded-full bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[10px] text-muted-foreground">
                            {getRoleBadgeText(opt.role)}
                          </span>
                        </div>
                        {isSelected && (
                          <Check className="h-4 w-4 text-teal-600 shrink-0" />
                        )}
                      </button>
                    );
                  })
                ) : (
                  <p className="p-3 text-center text-xs text-muted-foreground">
                    لا يوجد مديرون نشطون يطابقون البحث
                  </p>
                )}
              </div>
            </div>
          </>
        )}
      </div>

      {/* Remote Error state visible outside dropdown when closed */}
      {remoteErrorMessage && (
        <div
          role="alert"
          data-testid="remote-error-banner"
          className="mt-1.5 flex items-center justify-between rounded-lg bg-red-50 p-2 text-xs text-red-600 dark:bg-red-950/40 dark:text-red-300 border border-red-200 dark:border-red-900"
        >
          <div className="flex items-center gap-1.5">
            <AlertCircle className="h-3.5 w-3.5 shrink-0" />
            <span>{remoteErrorMessage}</span>
          </div>
          {remoteRetry && (
            <button
              type="button"
              onClick={() => remoteRetry?.()}
              className="inline-flex items-center gap-1 font-semibold text-red-700 hover:underline dark:text-red-300"
            >
              <RefreshCw className="h-3 w-3" />
              إعادة المحاولة
            </button>
          )}
        </div>
      )}

      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
      <p className="mt-1 text-[11px] text-muted-foreground">
        يقتصر الاختيار على الموظفين النشطين بصلاحية مدير نظام أو أمين مخزن فقط.
      </p>
    </div>
  );
}
