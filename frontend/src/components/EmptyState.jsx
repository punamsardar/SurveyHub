

import { Inbox } from 'lucide-react';

export default function EmptyState({ title, description, action }) {
  return (
    <div className="card group relative overflow-hidden rounded-2xl border border-dashed border-slate-300/80 bg-white/90 px-6 py-16 text-center shadow-sm transition-all duration-200 hover:border-slate-300 hover:bg-white">
      {/* Subtle decorative background glow */}
      <div className="pointer-events-none absolute top-0 left-1/2 h-32 w-64 -translate-x-1/2 rounded-full bg-brand-600/5 blur-2xl" />

      <div className="relative mx-auto flex max-w-sm flex-col items-center">
        {/* Icon Badge */}
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100/90 text-slate-400 ring-1 ring-slate-200/80 transition-all duration-300 group-hover:scale-105 group-hover:bg-brand-50 group-hover:text-brand-600 group-hover:ring-brand-600/15">
          <Inbox size={26} />
        </div>

        {/* Copy */}
        <h3 className="mt-5 text-base font-semibold tracking-tight text-slate-900">
          {title}
        </h3>
        {description && (
          <p className="mt-1.5 text-sm leading-6 text-slate-500">
            {description}
          </p>
        )}

        {/* Action Slot */}
        {action && <div className="mt-6">{action}</div>}
      </div>
    </div>
  );
}