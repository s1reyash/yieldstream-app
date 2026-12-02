"use client";

import { useCallback, useEffect, useState } from "react";
import { getEnv } from "@/lib/env";
import { YieldStreamVestingClient, type VestingSchedule } from "@/lib/sdk";
import type { VestingWallet } from "./vesting-wallet";

const DECIMALS = 7;

interface VestingScheduleCardProps {
  readonly schedule: VestingSchedule;
  readonly wallet?: VestingWallet | null;
  readonly now?: number; // unix seconds; defaults to now
  readonly onUpdate?: () => void;
}

function statusLabel(schedule: VestingSchedule, now: number): string {
  if (now < schedule.startTime) return "Not started";
  if (now >= schedule.endTime) return "Completed";
  return "Active";
}

export default function VestingScheduleCard({
  schedule,
  wallet: walletProp,
  now: nowProp,
  onUpdate,
}: VestingScheduleCardProps) {
  const [env, setEnv] = useState<ReturnType<typeof getEnv> | null>(null);
  const [now, setNow] = useState(nowProp ?? Math.floor(Date.now() / 1000));
  const [status, setStatus] = useState<
    "idle" | "signing" | "confirming" | "error"
  >("idle");
  const [error, setError] = useState("");
  const [localSchedule, setLocalSchedule] = useState(schedule);

  useEffect(() => {
    try {
      setEnv(getEnv());
    } catch {
      /* env error is surfaced when an action is attempted */
    }
    const tick = setInterval(() => setNow(Math.floor(Date.now() / 1000)), 5_000);
    return () => clearInterval(tick);
  }, []);

  const wallet = walletProp;
  const vested = YieldStreamVestingClient.vestedAt(localSchedule, now);
  const claimable = YieldStreamVestingClient.claimableAt(localSchedule, now);
  const clawbackable = YieldStreamVestingClient.clawbackableAt(localSchedule, now);
  const total = localSchedule.totalAmount;
  const tenths = total > 0n ? Number((vested * 1000n) / total) : 0;
  const pctWhole = Math.floor(tenths / 10);
  const pctDec = tenths % 10;
  const label = statusLabel(localSchedule, now);

  const canClaim =
    !!wallet &&
    wallet.address === localSchedule.beneficiary &&
    claimable > 0n &&
    label === "Active";
  const canClawback =
    !!wallet &&
    wallet.address === localSchedule.creator &&
    clawbackable > 0n &&
    localSchedule.clawbackEnabled;

  const client = useCallback(() => new YieldStreamVestingClient(env!), [env]);

  const handleClaim = async () => {
    if (!wallet || !env) return;
    setStatus("signing");
    setError("");
    try {
      const tx = await client().prepareClaim({
        beneficiary: wallet.address,
        vestingId: localSchedule.id,
      });
      const submitted = await client().signAndSend(
        {
          method: tx.method,
          sourcePublicKey: wallet.address,
          transactionXdr: tx.transactionXdr,
          networkPassphrase: env.networkPassphrase,
        },
        wallet.signTransaction
      );
      const updated = await client().getVesting(localSchedule.id);
      setLocalSchedule(updated);
      setStatus("confirming");
      onUpdate?.();
      await new Promise((r) => setTimeout(r, 2_000));
      setStatus("idle");
    } catch (err) {
      setStatus("idle");
      setError(`Claim failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const handleClawback = async () => {
    if (!wallet || !env) return;
    setStatus("signing");
    setError("");
    try {
      const tx = await client().prepareClawback({
        creator: wallet.address,
        vestingId: localSchedule.id,
      });
      const submitted = await client().signAndSend(
        {
          method: tx.method,
          sourcePublicKey: wallet.address,
          transactionXdr: tx.transactionXdr,
          networkPassphrase: env.networkPassphrase,
        },
        wallet.signTransaction
      );
      const updated = await client().getVesting(localSchedule.id);
      setLocalSchedule(updated);
      setStatus("confirming");
      onUpdate?.();
      await new Promise((r) => setTimeout(r, 2_000));
      setStatus("idle");
    } catch (err) {
      setStatus("idle");
      setError(`Clawback failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const row = (label: string, value: string, mono = false) => (
    <div className="flex items-baseline gap-2">
      <span className="text-xs text-slate-500">{label}</span>
      <span className={mono ? "font-mono text-sm" : "text-sm"}>{value}</span>
    </div>
  );

  return (
    <article className="rounded-xl border border-slate-800 bg-slate-900/60 p-5 mb-4">
      <div className="mb-3 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
        <div>
          <span className="font-mono text-xs text-slate-400">Vesting ID {localSchedule.id}</span>
          <h3 className="mt-1 font-semibold text-white">
            {localSchedule.beneficiary.slice(0, 6)}…{localSchedule.beneficiary.slice(-4)}
          </h3>
          <span
            className={`mt-1 inline-flex items-center gap-1 rounded border px-2 py-0.5 text-xs ${
              label === "Active"
                ? "border-emerald-900/50 bg-emerald-900/20 text-emerald-300"
                : label === "Completed"
                ? "border-slate-700 bg-slate-800 text-slate-400"
                : "border-slate-700 bg-slate-800 text-slate-500"
            }`}
          >
            {label}
          </span>
        </div>
        <div className="text-right">
          <p className="font-mono text-sm font-bold text-white">
            {YieldStreamVestingClient.formatAmountUnits(total, DECIMALS)} XLM
          </p>
          <p className="text-xs text-slate-500">Total escrowed</p>
        </div>
      </div>

      {/* Progress: cliff hold → linear vesting → fully vested */}
      <div className="mb-3">
        <div className="flex justify-between mb-1 text-xs text-slate-400 font-mono">
          <span>Vested</span>
          <span>{pctWhole}.{pctDec}%</span>
        </div>
        <div className="rounded-full border border-slate-700 bg-slate-950 h-2">
          <div
            className="h-full rounded-full bg-accent"
            style={{ width: `${Math.min(tenths / 10, 100)}%` }}
          />
        </div>
      </div>

      <div className="grid gap-2 text-sm">
        {row(
          "Vested",
          `${YieldStreamVestingClient.formatAmountUnits(vested, DECIMALS)} XLM`,
          true
        )}
        {row(
          "Claimable",
          `${YieldStreamVestingClient.formatAmountUnits(claimable, DECIMALS)} XLM`,
          true
        )}
        {row(
          "Clawbackable",
          `${YieldStreamVestingClient.formatAmountUnits(clawbackable, DECIMALS)} XLM`,
          true
        )}
        {row("Creator", YieldStreamVestingClient.formatAddress(localSchedule.creator))}
        {row("Beneficiary", YieldStreamVestingClient.formatAddress(localSchedule.beneficiary))}
        {row(
          "Token",
          localSchedule.token === "native" ? "native (XLM)" : YieldStreamVestingClient.formatAddress(localSchedule.token)
        )}
        {row(
          "Start",
          new Date(localSchedule.startTime * 1000).toLocaleString(),
          true
        )}
        {row(
          "Cliff",
          new Date(localSchedule.cliffTime * 1000).toLocaleString(),
          true
        )}
        {row(
          "End",
          new Date(localSchedule.endTime * 1000).toLocaleString(),
          true
        )}
      </div>

      {error && (
        <div className="mt-3 rounded border border-red-900/30 bg-red-900/10 px-3 py-2 text-sm text-red-300">
          {error}
        </div>
      )}

      <div className="mt-4 flex flex-wrap gap-3">
        <button
          onClick={handleClaim}
          disabled={!canClaim || status !== "idle"}
          className="rounded border border-emerald-900/50 bg-emerald-900/20 px-3 py-1.5 text-xs font-semibold text-emerald-300 disabled:opacity-50 disabled:cursor-not-allowed transition hover:border-emerald-500 hover:text-emerald-200"
        >
          {status === "signing" ? "Signing…" : canClaim ? "Claim" : "— Claim"}
        </button>
        <button
          onClick={handleClawback}
          disabled={!canClawback || status !== "idle"}
          className="rounded border border-rose-900/50 bg-rose-900/20 px-3 py-1.5 text-xs font-semibold text-rose-300 disabled:opacity-50 disabled:cursor-not-allowed transition hover:border-rose-500 hover:text-rose-200"
        >
          {status === "signing" ? "Signing…" : canClawback ? "Clawback" : "— Clawback"}
        </button>
        {!wallet && (
          <button className="rounded border border-slate-700 px-3 py-1.5 text-xs text-slate-400">
            Connect wallet
          </button>
        )}
        {localSchedule.clawbackEnabled && (
          <span className="mt-2 sm:mt-0 text-xs text-slate-500">Creator clawback enabled</span>
        )}
      </div>
    </article>
  );
}
