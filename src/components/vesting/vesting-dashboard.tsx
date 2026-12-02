"use client";

import { useCallback, useState, useEffect } from "react";
import { getEnv } from "@/lib/env";
import { YieldStreamVestingClient, type VestingSchedule } from "@/lib/sdk";
import CreateVestingForm from "./create-vesting-form";
import VestingScheduleCard from "./vesting-schedule-card";
import { VestingWalletConnector, type VestingWallet } from "./vesting-wallet";

export default function VestingDashboard() {
  const [wallet, setWallet] = useState<VestingWallet | null>(null);
  const [env, setEnv] = useState<ReturnType<typeof getEnv> | null>(null);
  const [schedules, setSchedules] = useState<VestingSchedule[]>([]);
  const [loading, setLoading] = useState(false);
  const [filters, setFilters] = useState({ creator: "", beneficiary: "", id: "" });
  const [showCreate, setShowCreate] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    if (!env) return;
    setLoading(true);
    setError("");
    try {
      const client = new YieldStreamVestingClient(env);
      const count = await client.getVestingCount();
      const fetched: VestingSchedule[] = [];
      // Fetch in bounded batches to avoid overwhelming the RPC.
      for (let i = 0n; i < count; i++) {
        try {
          fetched.push(await client.getVesting(i));
        } catch {
          // Skip schedules that cannot be read yet.
        }
      }
      fetched.sort((a, b) => (b.id > a.id ? 1 : b.id < a.id ? -1 : 0));
      setSchedules(fetched);
    } catch (err) {
      setError(
        `Failed to load schedules: ${err instanceof Error ? err.message : String(err)}`
      );
    } finally {
      setLoading(false);
    }
  }, [env]);

  useEffect(() => {
    try {
      const e = getEnv();
      setEnv(e);
      void load();
    } catch (err) {
      setError(
        `Environment not configured: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  }, [load]);

  // Poll so progress bars and claimable amounts stay current.
  useEffect(() => {
    const tick = setInterval(() => void load(), 30_000);
    return () => clearInterval(tick);
  }, [load]);

  const match = (value: string, filter: string) =>
    !filter || value.toLowerCase().includes(filter.toLowerCase());

  const filtered = schedules.filter(
    (s) =>
      match(s.creator, filters.creator) &&
      match(s.beneficiary, filters.beneficiary) &&
      (filters.id === "" || s.id.toString() === filters.id)
  );

  const handleCreated = (id: bigint) => {
    setShowCreate(false);
    void load();
  };

  return (
    <main className="mx-auto max-w-5xl px-6 py-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
        <div>
          <p className="font-mono text-xs uppercase tracking-[0.3em] text-accent">
            Vesting schedules — Testnet
          </p>
          <h1 className="mt-1 text-2xl font-bold text-white">Vesting dashboard</h1>
        </div>
        <VestingWalletConnector wallet={wallet} onChange={setWallet} />
      </div>

      {error && (
        <div className="mb-6 rounded border border-red-900/30 bg-red-900/10 px-3 py-2 text-sm text-red-300">
          {error}
        </div>
      )}

      {!wallet ? null : (
        <>
          <div className="mb-6 grid gap-3 sm:grid-cols-4">
            <input
              id="filter-creator"
              value={filters.creator}
              onChange={(e) => setFilters({ ...filters, creator: e.target.value })}
              className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-accent focus:outline-none"
              placeholder="Filter by creator…"
            />
            <input
              id="filter-beneficiary"
              value={filters.beneficiary}
              onChange={(e) =>
                setFilters({ ...filters, beneficiary: e.target.value })
              }
              className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-accent focus:outline-none"
              placeholder="Filter by beneficiary…"
            />
            <input
              id="filter-id"
              value={filters.id}
              onChange={(e) => setFilters({ ...filters, id: e.target.value })}
              className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-accent focus:outline-none"
              placeholder="Filter by ID…"
            />
            <div className="flex items-end">
              <button
                onClick={() => void load()}
                disabled={loading}
                className="rounded border border-slate-600 bg-slate-900 px-4 py-2 text-sm text-slate-300 disabled:opacity-50 transition hover:border-slate-400"
              >
                Refresh
              </button>
            </div>
          </div>

          <div className="mb-6 flex items-center gap-3">
            <button
              onClick={() => setShowCreate(true)}
              disabled={loading}
              className="rounded bg-accent px-4 py-2 text-sm font-semibold text-ink disabled:opacity-50 transition hover:bg-accent-dim"
            >
              Create vesting schedule
            </button>
            <span className="text-xs text-slate-500">
              {filtered.length} of {schedules.length} schedules
            </span>
          </div>

          {showCreate && (
            <div className="mb-6">
              <CreateVestingForm wallet={wallet} onCreated={handleCreated} />
            </div>
          )}

          {filtered.length === 0 && !showCreate && (
            <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-12 text-center">
              <p className="text-sm text-slate-400">
                No vesting schedules match the filters. Create one to get
                started on Testnet.
              </p>
            </div>
          )}

          <div className="space-y-3">
            {filtered.map((s) => (
              <VestingScheduleCard
                key={s.id.toString()}
                schedule={s}
                wallet={wallet}
                onUpdate={() => void load()}
              />
            ))}
          </div>

          {loading && (
            <p className="mt-4 text-xs text-slate-500">
              Loading schedules from Testnet…
            </p>
          )}
        </>
      )}
    </main>
  );
}
