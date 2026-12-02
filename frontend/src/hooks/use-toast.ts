import { useState } from 'react';

interface Toast {
  id: string;
  title?: string;
  description?: string;
  variant?: 'default' | 'destructive';
}

let toasts: Toast[] = [];
let listeners: Array<() => void> = [];

function notify() {
  listeners.forEach((l) => l());
}

export function toast(options: Omit<Toast, 'id'>) {
  const id = Date.now().toString();
  toasts.push({ ...options, id });
  notify();
  setTimeout(() => {
    toasts = toasts.filter((t) => t.id !== id);
    notify();
  }, 4000);
}

export function useToast() {
  const [, setTick] = useState(0);
  return {
    toast,
    toasts,
  };
}
