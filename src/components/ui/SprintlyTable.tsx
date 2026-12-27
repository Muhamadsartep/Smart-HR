import React from 'react';

export type SprintlyBadgeVariant =
  | 'emerald'
  | 'rose'
  | 'amber'
  | 'violet'
  | 'indigo'
  | 'slate'
  | 'blue'
  | 'cyan';

export const SPRINTLY_CONTROL_CLS =
  'h-9 px-3 rounded-lg border border-slate-200/80 dark:border-slate-700/80 bg-white dark:bg-slate-900 text-xs text-slate-700 dark:text-slate-200 placeholder:text-slate-500 focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-[#0d6e4f] focus-visible:border-[#0d6e4f] dark:focus-visible:border-emerald-500 transition-colors';

export const SPRINTLY_PRIMARY_BTN_CLS =
  'h-9 px-4 rounded-lg bg-[#0d6e4f] hover:bg-[#0a583f] text-white text-xs sm:text-sm font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0d6e4f]';

export const SPRINTLY_SECONDARY_BTN_CLS =
  'h-9 px-3 rounded-lg border border-slate-200/80 dark:border-slate-700/80 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0d6e4f]';

export const SPRINTLY_CELL_CLS =
  'px-4 py-3 text-start align-middle bg-white dark:bg-slate-900 border-y border-slate-200/60 dark:border-slate-800 group-hover:border-emerald-200 dark:group-hover:border-emerald-800/70 transition-colors print:border print:border-slate-300 print:px-2 print:py-1.5 print:rounded-none print:bg-white';

interface SprintlyPageShellProps {
  parentLabel?: string;
  onParentClick?: () => void;
  title: string;
  subtitle?: React.ReactNode;
  actions?: React.ReactNode;
  children: React.ReactNode;
  maxWidthClass?: string;
  className?: string;
}

export function SprintlyPageShell({
  parentLabel,
  onParentClick,
  title,
  subtitle,
  actions,
  children,
  maxWidthClass = 'max-w-[1440px]',
  className = '',
}: SprintlyPageShellProps) {
  return (
    <div
      dir="rtl"
      className={`min-h-[calc(100vh-4rem)] bg-[#f4f8f6] dark:bg-slate-950 print:min-h-0 print:bg-white ${className}`}
    >
      <div
        className={`${maxWidthClass} mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-5 print:max-w-none print:p-0 print:space-y-3`}
      >
        <header className="print:hidden flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-lg sm:text-xl tracking-tight min-w-0">
              {parentLabel && (
                <>
                  {onParentClick ? (
                    <button
                      type="button"
                      onClick={onParentClick}
                      className="text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 font-medium transition-colors cursor-pointer whitespace-nowrap"
                    >
                      {parentLabel}
                    </button>
                  ) : (
                    <span className="text-slate-400 dark:text-slate-500 font-medium whitespace-nowrap">
                      {parentLabel}
                    </span>
                  )}
                  <span className="text-slate-300 dark:text-slate-700 font-light select-none">
                    /
                  </span>
                </>
              )}
              <h1 className="text-slate-900 dark:text-slate-100 font-bold truncate">
                {title}
              </h1>
            </div>
            {subtitle && (
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                {subtitle}
              </div>
            )}
          </div>

          {actions && (
            <div className="flex flex-wrap items-center gap-2 flex-shrink-0">
              {actions}
            </div>
          )}
        </header>

        {children}
      </div>
    </div>
  );
}

export interface SprintlyTabItem<T extends string = string> {
  key: T;
  label: string;
  count?: number;
  icon?: React.ReactNode;
}

interface SprintlyUnderlineTabsProps<T extends string> {
  tabs: Array<SprintlyTabItem<T>>;
  activeTab: T;
  onChange: (key: T) => void;
  className?: string;
}

export function SprintlyUnderlineTabs<T extends string>({
  tabs,
  activeTab,
  onChange,
  className = '',
}: SprintlyUnderlineTabsProps<T>) {
  return (
    <nav
      className={`flex items-center gap-1 sm:gap-2 overflow-x-auto no-scrollbar -mb-px ${className}`}
    >
      {tabs.map((tab) => {
        const active = activeTab === tab.key;
        return (
          <button
            key={tab.key}
            type="button"
            onClick={() => onChange(tab.key)}
            className={`relative pb-3 pt-1 px-2.5 sm:px-3 text-sm inline-flex items-center gap-1.5 whitespace-nowrap border-b-2 transition-colors cursor-pointer ${
              active
                ? 'border-[#0d6e4f] text-[#0d6e4f] dark:border-emerald-400 dark:text-emerald-400 font-semibold'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 font-medium'
            }`}
          >
            {tab.icon}
            <span>{tab.label}</span>
            {tab.count !== undefined && (
              <span
                className={`px-1.5 py-0.5 rounded-md text-xs font-medium tabular-nums leading-none ${
                  active
                    ? 'bg-[#0d6e4f]/10 text-[#0d6e4f] dark:bg-emerald-500/15 dark:text-emerald-300'
                    : 'bg-slate-200/60 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                }`}
              >
                {tab.count}
              </span>
            )}
          </button>
        );
      })}
    </nav>
  );
}

interface SprintlyFilterBarProps {
  children: React.ReactNode;
  className?: string;
}

export function SprintlyFilterBar({ children, className = '' }: SprintlyFilterBarProps) {
  return (
    <div className={`flex flex-wrap items-center gap-2 ${className}`}>
      {children}
    </div>
  );
}

interface SprintlyTableProps {
  children: React.ReactNode;
  minWidthClass?: string;
  className?: string;
}

export function SprintlyTable({
  children,
  minWidthClass = 'min-w-[900px]',
  className = '',
}: SprintlyTableProps) {
  return (
    <div className={`overflow-x-auto print:overflow-visible -mx-1 px-1 ${className}`}>
      <table
        className={`w-full text-start border-separate border-spacing-y-2 ${minWidthClass} print:border-collapse print:border-spacing-0 print:min-w-0`}
      >
        {children}
      </table>
    </div>
  );
}

interface SprintlyTheadProps {
  children: React.ReactNode;
  className?: string;
}

export function SprintlyThead({ children, className = '' }: SprintlyTheadProps) {
  return (
    <thead>
      <tr
        className={`text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap [&>th]:px-4 [&>th]:pb-2 [&>th]:text-start [&>th]:align-middle ${className}`}
      >
        {children}
      </tr>
    </thead>
  );
}

interface SprintlyRowProps {
  children: React.ReactNode;
  className?: string;
  selected?: boolean;
  tone?: 'default' | 'emerald' | 'rose';
}

export function SprintlyRow({
  children,
  className = '',
  selected = false,
  tone = 'default',
}: SprintlyRowProps) {
  const toneCls =
    tone === 'emerald'
      ? '[&>td]:!bg-emerald-50/75 dark:[&>td]:!bg-emerald-950/35 [&>td]:!border-emerald-200/80 dark:[&>td]:!border-emerald-800/70'
      : tone === 'rose'
        ? '[&>td]:!bg-rose-50/40 dark:[&>td]:!bg-rose-950/20 [&>td]:!border-rose-200/70 dark:[&>td]:!border-rose-900/60'
        : selected
          ? '[&>td]:!bg-emerald-50/40 dark:[&>td]:!bg-emerald-950/20 [&>td]:!border-emerald-200/70 dark:[&>td]:!border-emerald-800/60'
          : '';

  return (
    <tr
      className={`group shadow-[0_1px_2px_rgba(0,0,0,0.02)] rounded-lg print:shadow-none ${toneCls} ${className}`}
    >
      {children}
    </tr>
  );
}

interface SprintlyTdProps extends React.TdHTMLAttributes<HTMLTableCellElement> {
  first?: boolean;
  last?: boolean;
}

export function SprintlyTd({
  first = false,
  last = false,
  className = '',
  children,
  ...rest
}: SprintlyTdProps) {
  const edgeCls = `${first ? 'border-s rounded-s-lg' : ''} ${last ? 'border-e rounded-e-lg' : ''}`;
  return (
    <td className={`${SPRINTLY_CELL_CLS} ${edgeCls} ${className}`} {...rest}>
      {children}
    </td>
  );
}

const BADGE_VARIANTS: Record<SprintlyBadgeVariant, { wrap: string; dot: string }> = {
  emerald: {
    wrap: 'bg-emerald-50 text-emerald-700 border-emerald-200/70 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60',
    dot: 'bg-emerald-500',
  },
  rose: {
    wrap: 'bg-rose-50 text-rose-700 border-rose-200/70 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800/60',
    dot: 'bg-rose-500',
  },
  amber: {
    wrap: 'bg-amber-50 text-amber-700 border-amber-200/70 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/60',
    dot: 'bg-amber-500',
  },
  violet: {
    wrap: 'bg-violet-50 text-violet-700 border-violet-200/70 dark:bg-violet-950/40 dark:text-violet-300 dark:border-violet-800/60',
    dot: 'bg-violet-500',
  },
  indigo: {
    wrap: 'bg-indigo-50 text-indigo-700 border-indigo-200/70 dark:bg-indigo-950/40 dark:text-indigo-300 dark:border-indigo-800/60',
    dot: 'bg-indigo-500',
  },
  slate: {
    wrap: 'bg-slate-100 text-slate-600 border-slate-200/70 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
    dot: 'bg-slate-400',
  },
  blue: {
    wrap: 'bg-blue-50 text-blue-700 border-blue-200/70 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800/60',
    dot: 'bg-blue-500',
  },
  cyan: {
    wrap: 'bg-cyan-50 text-cyan-700 border-cyan-200/70 dark:bg-cyan-950/40 dark:text-cyan-300 dark:border-cyan-800/60',
    dot: 'bg-cyan-500',
  },
};

export function SprintlyDotBadge({
  variant,
  label,
  className = '',
}: {
  variant: SprintlyBadgeVariant;
  label: string;
  className?: string;
}) {
  const s = BADGE_VARIANTS[variant];
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium border whitespace-nowrap ${s.wrap} ${className}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full flex-shrink-0 ${s.dot}`} />
      {label}
    </span>
  );
}
