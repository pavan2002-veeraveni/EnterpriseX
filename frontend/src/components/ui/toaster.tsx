'use client';

import { useToast } from '@/hooks/use-toast';

export function Toaster() {
  const { toasts } = useToast();

  return (
    <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 w-80">
      {toasts.map(({ id, title, description, variant }) => (
        <div
          key={id}
          className={`rounded-lg p-4 shadow-lg text-sm border ${
            variant === 'destructive'
              ? 'bg-red-600 text-white border-red-700'
              : 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white border-slate-200 dark:border-slate-700'
          }`}
        >
          {title && <div className="font-semibold">{title}</div>}
          {description && <div className="mt-1 text-xs opacity-90">{description}</div>}
        </div>
      ))}
    </div>
  );
}
