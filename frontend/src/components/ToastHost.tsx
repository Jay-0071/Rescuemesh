import { AlertTriangleIcon, CheckCircleIcon, ShieldAlertIcon, XIcon } from "./Icons";

export interface ToastItem {
  id: string;
  tone: "success" | "error" | "warning" | "info";
  title: string;
  detail?: string;
}

interface ToastHostProps {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}

export function ToastHost({ toasts, onDismiss }: ToastHostProps) {
  if (toasts.length === 0) {
    return null;
  }

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed bottom-4 right-4 z-[1200] flex w-full max-w-sm flex-col gap-2.5 px-4 sm:px-0"
    >
      {toasts.map((toast) => {
        const toneStyles =
          toast.tone === "success"
            ? "border-emerald-500/40 bg-[#0b1b18]/95 text-emerald-100"
            : toast.tone === "error"
              ? "border-rose-500/45 bg-[#1f0d14]/95 text-rose-100"
              : toast.tone === "warning"
                ? "border-amber-500/45 bg-[#1e170a]/95 text-amber-100"
                : "border-sky-500/40 bg-[#0c1627]/95 text-sky-100";

        return (
          <div
            key={toast.id}
            role="status"
            className={`pointer-events-auto flex items-start gap-3 rounded-xl border px-3.5 py-3 shadow-2xl backdrop-blur-md transition ${toneStyles}`}
          >
            <div className="mt-0.5 shrink-0">
              {toast.tone === "success" ? (
                <CheckCircleIcon className="h-4 w-4 text-emerald-400" />
              ) : toast.tone === "error" ? (
                <AlertTriangleIcon className="h-4 w-4 text-rose-400" />
              ) : toast.tone === "warning" ? (
                <ShieldAlertIcon className="h-4 w-4 text-amber-400" />
              ) : (
                <CheckCircleIcon className="h-4 w-4 text-sky-400" />
              )}
            </div>
            <div className="min-w-0 flex-1 text-xs">
              <p className="font-semibold">{toast.title}</p>
              {toast.detail && (
                <p className="mt-0.5 leading-relaxed opacity-85">{toast.detail}</p>
              )}
            </div>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              aria-label="Dismiss notification"
              className="shrink-0 rounded p-0.5 opacity-70 hover:bg-white/10 hover:opacity-100"
            >
              <XIcon className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
