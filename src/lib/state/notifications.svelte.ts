import { errorMessage } from "#lib/core/util.ts";

export interface Toast {
  id:        string;
  kind:      "success" | "error" | "info" | "download";
  title:     string;
  body?:     string;
  duration?: number;
  onclick?:  () => void;
}

class NotificationStore {
  toasts: Toast[] = $state([]);

  addToast(t: Omit<Toast, "id">) {
    this.toasts = [...this.toasts, { ...t, id: Math.random().toString(36).slice(2) }].slice(-5);
  }

  dismissToast(id: string) {
    this.toasts = this.toasts.filter(x => x.id !== id);
  }
}

export const notifications = new NotificationStore();

export function addToast(t: Omit<Toast, "id">)             { notifications.addToast(t); }
export function dismissToast(id: string)                    { notifications.dismissToast(id); }
export function errorToast(title: string, e: unknown)       { notifications.addToast({ kind: "error", title, body: errorMessage(e) }); }