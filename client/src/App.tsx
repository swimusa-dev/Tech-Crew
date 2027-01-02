import { useCallback, useEffect, useState } from "react";

interface Result {
  status: "pass" | "fail" | "blocked";
  summary: string;
  detail: Record<string, unknown>;
  run_by: string;
  run_at: string;
}
interface Check {
  id: string;
  title: string;
  needs: string[];
  latest: Result | null;
}
interface Me {
  email: string;
  operator: boolean;
  environment: string;
}

const LABEL = { pass: "Passed", fail: "Failed", blocked: "Waiting on setup", none: "Not run" } as const;
const eastern = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", dateStyle: "medium", timeStyle: "short" });

export default function App() {
  const [me, setMe] = useState<Me | null>(null);
  const [checks, setChecks] = useState<Check[]>([]);
  const [running, setRunning] = useState<string | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const res = await fetch("/api/phase0");
    if (!res.ok) throw new Error(`Could not load checks (HTTP ${res.status})`);
    setChecks(((await res.json()) as { checks: Check[] }).checks);
  }, []);

  useEffect(() => {
    fetch("/api/me")
      .then(async (res) => {
        if (!res.ok) throw new Error("You are not signed in");
        setMe((await res.json()) as Me);
        await load();
      })
      .catch((err: Error) => setError(err.message));
  }, [load]);

  async function run(id: string) {
    setRunning(id);
    setError("");
    try {
      const res = await fetch(`/api/phase0/${id}/run`, { method: "POST" });
      if (!res.ok) throw new Error(((await res.json()) as { error: string }).error);
      await load();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setRunning(null);
    }
  }

  const passed = checks.filter((c) => c.latest?.status === "pass").length;
  return (
    <>
      <header>
        <h1>Swim USA Tech Crew</h1>
        <p>{me ? `Signed in as ${me.email} · ${me.environment}` : "Signing in"}</p>
      </header>
      <main>
        <h2>Phase 0: setup and early tests</h2>
        <p className="notice" role="status">
          {passed} of {checks.length} checks passed.
          {me && !me.operator ? " You can view results. Only Phase 0 operators can run checks." : ""}
        </p>
        {error && (
          <p className="notice" role="alert">
            {error}
          </p>
        )}
        <ol className="checks">
          {checks.map((check, index) => {
            const status = check.latest?.status ?? "none";
            return (
              <li key={check.id}>
                <div className="row">
                  <p className="title">
                    {index + 1}. {check.title}
                  </p>
                  <span className={`badge ${status}`}>{LABEL[status]}</span>
                </div>
                {check.needs.length > 0 && check.latest?.status !== "blocked" && <p className="summary">Waiting on settings: {check.needs.join(", ")}</p>}
                {check.latest && (
                  <p className="summary">
                    {check.latest.summary}. Run by {check.latest.run_by} on {eastern.format(new Date(check.latest.run_at))} Eastern.
                  </p>
                )}
                <div className="actions">
                  <button type="button" disabled={!me?.operator || running !== null} onClick={() => void run(check.id)}>
                    {running === check.id ? "Running" : "Run check"}
                  </button>
                </div>
                {check.latest && Object.keys(check.latest.detail).length > 0 && (
                  <details>
                    <summary>Details</summary>
                    <pre>{JSON.stringify(check.latest.detail, null, 2)}</pre>
                  </details>
                )}
              </li>
            );
          })}
        </ol>
      </main>
    </>
  );
}
