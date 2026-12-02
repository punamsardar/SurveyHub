// export default function StatusBadge({ status }) {
//   const styles = {
//     draft: 'bg-amber-50 text-amber-700 ring-1 ring-inset ring-amber-200',
//     published: 'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-200',
//     closed: 'bg-slate-100 text-slate-600 ring-1 ring-inset ring-slate-200'
//   };
//   return <span className={`status-badge ${styles[status] || styles.draft}`}>{status}</span>;
// }

export default function StatusBadge({ status }) {
  const config = {
    draft: {
      badge: 'bg-amber-50/90 text-amber-700 ring-1 ring-inset ring-amber-200/80',
      dot: 'bg-amber-500',
      pulse: false,
    },
    published: {
      badge:
        'bg-emerald-50/90 text-emerald-700 ring-1 ring-inset ring-emerald-200/80',
      dot: 'bg-emerald-500',
      pulse: true,
    },
    closed: {
      badge: 'bg-slate-100/90 text-slate-600 ring-1 ring-inset ring-slate-200/80',
      dot: 'bg-slate-400',
      pulse: false,
    },
    archived: {
      badge: 'bg-violet-50/90 text-violet-700 ring-1 ring-inset ring-violet-200/80',
      dot: 'bg-violet-500',
      pulse: false,
    },
  };

  const current = config[status] || config.draft;

  return (
    <span
      className={`status-badge inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize transition-colors ${current.badge}`}
    >
      <span className="relative flex h-2 w-2">
        {current.pulse && (
          <span
            className={`absolute inline-flex h-full w-full animate-ping rounded-full opacity-75 ${current.dot}`}
          />
        )}
        <span
          className={`relative inline-flex h-2 w-2 rounded-full ${current.dot}`}
        />
      </span>
      {status}
    </span>
  );
}