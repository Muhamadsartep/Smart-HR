import React from 'react';

type Div = React.HTMLAttributes<HTMLDivElement>;
type Btn = React.ButtonHTMLAttributes<HTMLButtonElement>;

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

/* ── Surfaces ─────────────────────────────────────────────────────── */
export const Surface = ({ className, children, ...rest }: Div) => (
  <div className={cx('surface', className)} {...rest}>{children}</div>
);
export const SurfaceSoft = ({ className, children, ...rest }: Div) => (
  <div className={cx('surface-soft', className)} {...rest}>{children}</div>
);
export const SurfaceRaised = ({ className, children, ...rest }: Div) => (
  <div className={cx('surface-raised', className)} {...rest}>{children}</div>
);

/* ── Page header (gradient + glass) ───────────────────────────────── */
export const PageHeader = ({
  title, subtitle, eyebrow, actions, hero = false, className,
}: {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  eyebrow?: React.ReactNode;
  actions?: React.ReactNode;
  hero?: boolean;
  className?: string;
}) => {
  if (hero) {
    return (
      <div className={cx('hero-gradient px-7 py-8 md:px-10 md:py-10 mb-8', className)}>
        <div className="relative z-10 flex flex-col md:flex-row md:items-end md:justify-between gap-5">
          <div>
            {eyebrow && (
              <div className="text-[11px] font-bold uppercase tracking-[0.12em] text-white/60 mb-2">
                {eyebrow}
              </div>
            )}
            <h1 className="text-[28px] md:text-[32px] leading-tight font-bold tracking-tight text-white">
              {title}
            </h1>
            {subtitle && (
              <p className="text-sm text-white/70 font-medium mt-2 max-w-xl">{subtitle}</p>
            )}
          </div>
          {actions && <div className="flex items-center gap-2 flex-wrap">{actions}</div>}
        </div>
      </div>
    );
  }
  return (
    <div className={cx('flex flex-col md:flex-row md:items-center justify-between gap-5 mb-8', className)}>
      <div>
        {eyebrow && (
          <div className="text-[11px] font-bold uppercase tracking-[0.12em] text-slate-400 dark:text-slate-500 dark:text-slate-400 mb-1.5">
            {eyebrow}
          </div>
        )}
        <h1 className="text-[26px] leading-tight font-bold text-slate-900 dark:text-slate-100 tracking-tight">{title}</h1>
        {subtitle && (
          <p className="text-sm text-slate-500 dark:text-slate-400 font-medium mt-1.5">{subtitle}</p>
        )}
      </div>
      {actions && <div className="flex items-center gap-2 flex-wrap">{actions}</div>}
    </div>
  );
};

/* ── Buttons ──────────────────────────────────────────────────────── */
export const PillButton = ({
  primary = false, className, children, ...rest
}: Btn & { primary?: boolean }) => (
  <button className={cx(primary ? 'btn-pill-primary' : 'btn-pill', className)} {...rest}>
    {children}
  </button>
);

export const IconAction = ({
  className, title, children, ...rest
}: Btn & { title: string }) => (
  <button title={title} aria-label={title} className={cx('btn-icon', className)} {...rest}>
    {children}
  </button>
);

/* ── Status pill ──────────────────────────────────────────────────── */
type Tone = 'success' | 'warning' | 'danger' | 'info' | 'neutral';
export const StatusPill = ({
  tone = 'neutral', children, className,
}: { tone?: Tone; children: React.ReactNode; className?: string }) => (
  <span className={cx('status-pill', `status-pill-${tone}`, className)}>{children}</span>
);

/* ── Empty state ──────────────────────────────────────────────────── */
export const EmptyState = ({
  icon, title, description, action, className,
}: {
  icon: React.ReactNode;
  title: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) => (
  <div className={cx('empty-state', className)}>
    <div className="empty-state-icon">{icon}</div>
    <div className="space-y-1">
      <p className="empty-state-title">{title}</p>
      {description && <p className="empty-state-desc">{description}</p>}
    </div>
    {action}
  </div>
);

/* ── Section title ────────────────────────────────────────────────── */
export const SectionTitle = ({
  eyebrow, title, action, className,
}: {
  eyebrow?: React.ReactNode;
  title: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) => (
  <div className={cx('flex items-end justify-between mb-4', className)}>
    <div>
      {eyebrow && <div className="section-eyebrow mb-1">{eyebrow}</div>}
      <h3 className="section-title">{title}</h3>
    </div>
    {action}
  </div>
);

/* ── Stat card ────────────────────────────────────────────────────── */
export const StatCard = ({
  icon, label, value, trend, accent = 'slate', className,
}: {
  icon?: React.ReactNode;
  label: React.ReactNode;
  value: React.ReactNode;
  trend?: React.ReactNode;
  accent?: 'slate' | 'indigo' | 'emerald' | 'amber' | 'rose' | 'blue';
  className?: string;
}) => {
  const tints: Record<string, string> = {
    slate: 'bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-400 dark:bg-slate-800/60 dark:text-slate-300',
    indigo: 'bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300',
    emerald: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-300',
    amber: 'bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-300',
    rose: 'bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-300',
    blue: 'bg-blue-50 text-blue-600 dark:bg-blue-500/15 dark:text-blue-300',
  };
  return (
    <div className={cx('surface p-6', className)}>
      <div className="flex items-center justify-between mb-5">
        {icon && (
          <div className={cx('w-10 h-10 rounded-xl flex items-center justify-center', tints[accent])}>
            {icon}
          </div>
        )}
        {trend}
      </div>
      <p className="text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-2">{label}</p>
      <h3 className="text-[28px] font-bold text-slate-900 dark:text-slate-100 tracking-tight tabular">{value}</h3>
    </div>
  );
};

/* ── Premium native HTML table wrapper ───────────────────────────── */
export const TableSurface = ({ className, children, ...rest }: Div) => (
  <div className={cx('surface overflow-hidden', className)} {...rest}>{children}</div>
);
