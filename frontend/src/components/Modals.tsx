import { type FormEvent, useEffect, useState } from "react";
import { type AuthUser, loginOperator } from "../api/auth";
import { AlertTriangleIcon, LockIcon, ShieldCheckIcon, XIcon } from "./Icons";

interface OperatorLoginModalProps {
  open: boolean;
  onClose: () => void;
  onLoggedIn: (token: string, user: AuthUser) => void;
}

export function OperatorLoginModal({
  open,
  onClose,
  onLoggedIn,
}: OperatorLoginModalProps) {
  const [username, setUsername] = useState("operator");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  if (!open) {
    return null;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await loginOperator(username.trim(), password);
      setPassword("");
      onLoggedIn(res.access_token, res.user);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-[1300] flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="operator-login-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-slate-700/70 bg-[#0f1624] p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-sky-500/30 bg-sky-500/10 text-sky-300">
              <LockIcon className="h-5 w-5" />
            </div>
            <div>
              <h2 id="operator-login-title" className="text-base font-semibold text-white">
                Operator Sign-In
              </h2>
              <p className="text-xs text-slate-400">
                Unlock exact coordinates, merge/split controls, and team dispatch approvals.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sign-in dialog"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <XIcon className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-5 space-y-4 text-xs">
          <div>
            <label
              htmlFor="modal-op-username"
              className="mb-1.5 block font-medium text-slate-300"
            >
              Operator Username
            </label>
            <input
              id="modal-op-username"
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
              autoFocus
              className="w-full rounded-xl border border-slate-700 bg-slate-950/90 px-3.5 py-2.5 text-sm text-slate-100 outline-none transition focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20"
            />
          </div>

          <div>
            <label
              htmlFor="modal-op-password"
              className="mb-1.5 block font-medium text-slate-300"
            >
              Password
            </label>
            <input
              id="modal-op-password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              placeholder="Enter operator password"
              className="w-full rounded-xl border border-slate-700 bg-slate-950/90 px-3.5 py-2.5 text-sm text-slate-100 outline-none transition focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20"
            />
          </div>

          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-rose-200">
              <AlertTriangleIcon className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
              <span>{error}</span>
            </div>
          )}

          <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-[11px] leading-relaxed text-slate-400">
            <div className="flex items-center gap-1.5 font-medium text-slate-300">
              <ShieldCheckIcon className="h-3.5 w-3.5 text-emerald-400" />
              Privacy & Human-in-the-Loop Policy
            </div>
            Public views redact exact personal coordinates to an approximate ~1.1 km grid and mask
            identities. Signed-in actions are recorded in the immutable audit trail.
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-700 px-4 py-2 font-medium text-slate-300 hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="rounded-xl bg-sky-600 px-5 py-2 font-semibold text-white shadow-lg shadow-sky-900/40 transition hover:bg-sky-500 disabled:opacity-50"
            >
              {busy ? "Signing in..." : "Sign In as Operator"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface ConfirmActionModalProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  tone?: "primary" | "danger" | "emerald";
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmActionModal({
  open,
  title,
  description,
  confirmLabel = "Confirm",
  tone = "primary",
  busy = false,
  onConfirm,
  onCancel,
}: ConfirmActionModalProps) {
  useEffect(() => {
    if (!open) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busy) {
        onCancel();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, busy, onCancel]);

  if (!open) {
    return null;
  }

  const buttonStyle =
    tone === "danger"
      ? "bg-rose-600 hover:bg-rose-500 text-white"
      : tone === "emerald"
        ? "bg-emerald-600 hover:bg-emerald-500 text-white"
        : "bg-sky-600 hover:bg-sky-500 text-white";

  return (
    <div
      className="fixed inset-0 z-[1350] flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
      onClick={() => !busy && onCancel()}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-slate-700/70 bg-[#0f1624] p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 id="confirm-modal-title" className="text-sm font-semibold text-white">
          {title}
        </h3>
        <p className="mt-2 text-xs leading-relaxed text-slate-300">{description}</p>

        <div className="mt-5 flex items-center justify-end gap-2.5 text-xs">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="rounded-xl border border-slate-700 px-3.5 py-2 font-medium text-slate-300 hover:bg-slate-800 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className={`rounded-xl px-4 py-2 font-semibold transition disabled:opacity-50 ${buttonStyle}`}
          >
            {busy ? "Processing..." : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
