import { type FormEvent, useState } from "react";
import { type AuthUser, loginOperator } from "../api/auth";

interface OperatorBarProps {
  user: AuthUser | null;
  onLoggedIn: (token: string, user: AuthUser) => void;
  onLogout: () => void;
}

export function OperatorBar({ user, onLoggedIn, onLogout }: OperatorBarProps) {
  const [username, setUsername] = useState("operator");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await loginOperator(username.trim(), password);
      setPassword("");
      onLoggedIn(res.access_token, res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login failed.");
    } finally {
      setBusy(false);
    }
  }

  if (user) {
    return (
      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs">
        <span className="rounded bg-sky-500/20 px-1.5 py-0.5 font-semibold text-sky-300">
          {user.role.toUpperCase()}
        </span>
        <span className="font-medium text-slate-200">{user.username}</span>
        <button
          type="button"
          onClick={onLogout}
          className="ml-1 text-slate-400 hover:text-rose-300 hover:underline"
        >
          Sign out
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="flex flex-wrap items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-xs"
      >
        <input
          type="text"
          aria-label="Operator username"
          placeholder="Username"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          required
          className="w-24 rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100"
        />
        <input
          type="password"
          aria-label="Operator password"
          placeholder="Password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
          className="w-28 rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100"
        />
        <button
          type="submit"
          disabled={busy}
          className="rounded bg-sky-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-50"
        >
          {busy ? "..." : "Operator Login"}
        </button>
      </form>
      {error && <span className="text-[11px] text-rose-300">{error}</span>}
    </div>
  );
}
