"use client";

import { useCallback, useState, useEffect } from "react";
import { getEnv } from "@/lib/env";
import { YieldStreamVestingClient } from "@/lib/sdk";
import { VestingWalletConnector, type VestingWallet } from "./vesting-wallet";

const DECIMALS = 7; // native XLM and standard Stellar assets use 7 decimals

interface CreateVestingFormProps {
  readonly wallet?: VestingWallet | null;
  readonly onCreated?: (scheduleId: bigint) => void;
}

function nowIso(): string {
  return new Date(Date.now()).toISOString().slice(0, 16);
}

function plusDays(days: number): string {
  return new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 16);
}

function toUnixSeconds(iso: string): number {
  return Math.floor(new Date(iso).getTime() / 1000);
}

export default function CreateVestingForm({
  wallet: walletProp,
  onCreated,
}: CreateVestingFormProps) {
  const [wallet, setWallet] = useState<VestingWallet | null>(walletProp ?? null);
  const [env, setEnv] = useState<ReturnType<typeof getEnv> | null>(null);
  const [status, setStatus] = useState<
    "idle" | "preparing" | "signing" | "confirming" | "success" | "error"
  >("idle");
  const [error, setError] = useState("");
  const [txHash, setTxHash] = useState("");
  const [createdId, setCreatedId] = useState<bigint | null>(null);

  // Form fields
  const [beneficiary, setBeneficiary] = useState("");
  const [tokenMode, setTokenMode] = useState<"native" | "contract">("native");
  const [tokenAddress, setTokenAddress] = useState("");
  const [amount, setAmount] = useState("");
  const [start, setStart] = useState(nowIso());
  const [cliff, setCliff] = useState(plusDays(30));
  const [end, setEnd] = useState(plusDays(365));
  const [clawbackEnabled, setClawbackEnabled] = useState(true);

  useEffect(() => {
    setWallet(walletProp ?? null);
  }, [walletProp]);

  useEffect(() => {
    try {
      setEnv(getEnv());
    } catch {
      /* env error is surfaced at submit time */
    }
  }, []);

  const client = useCallback(
    () => new YieldStreamVestingClient(env!),
    [env]
  );

  const validate = useCallback((): {
    beneficiary: string;
    token: string;
    totalAmount: bigint;
    startTime: number;
    cliffTime: number;
    endTime: number;
  } | null => {
    if (!wallet) {
      setError("Connect a wallet first — create_vesting is signed by the creator.");
      return null;
    }
    if (!YieldStreamVestingClient.isValidAccount(beneficiary)) {
      setError("Enter a valid beneficiary address (starts with G…).");
      return null;
    }
    const token = tokenMode === "native" ? "native" : tokenAddress;
    if (tokenMode === "contract" && !YieldStreamVestingClient.isValidContract(token)) {
      setError("Enter a valid token contract address (starts with C…).");
      return null;
    }
    let totalAmount: bigint;
    try {
      totalAmount = YieldStreamVestingClient.parseAmountUnits(amount, DECIMALS);
    } catch {
      setError(`Enter a valid amount (up to ${DECIMALS} decimals).`);
      return null;
    }
    if (totalAmount <= 0n) {
      setError("Amount must be greater than zero.");
      return null;
    }
    const startTime = toUnixSeconds(start);
    const cliffTime = toUnixSeconds(cliff);
    const endTime = toUnixSeconds(end);
    const now = Math.floor(Date.now() / 1000);
    if (startTime < now - 60) {
      setError("Start time must not be in the past.");
      return null;
    }
    if (cliffTime <= startTime) {
      setError("Cliff time must be after the start time.");
      return null;
    }
    if (endTime <= cliffTime) {
      setError("End time must be after the cliff time.");
      return null;
    }
    setError("");
    return { beneficiary, token, totalAmount, startTime, cliffTime, endTime };
  }, [wallet, beneficiary, tokenMode, tokenAddress, amount, start, cliff, end]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!env) {
      setError("Environment not configured. See docs/APP_SDK.md.");
      return;
    }
    const params = validate();
    if (!params) return;
    setStatus("preparing");
    setError("");
    try {
      const tx = await client().prepareCreateVesting({
        creator: wallet!.address,
        beneficiary: params.beneficiary,
        token: params.token,
        totalAmount: params.totalAmount,
        startTime: params.startTime,
        cliffTime: params.cliffTime,
        endTime: params.endTime,
        clawbackEnabled,
      });
      setStatus("signing");
    } catch (err) {
      setStatus("idle");
      setError(
        `Prepare failed: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  };

  const handleSignAndSubmit = async () => {
    if (!wallet || !env) return;
    const params = validate();
    if (!params) return;
    setStatus("confirming");
    try {
      const tx = await client().prepareCreateVesting({
        creator: wallet.address,
        beneficiary: params.beneficiary,
        token: params.token,
        totalAmount: params.totalAmount,
        startTime: params.startTime,
        cliffTime: params.cliffTime,
        endTime: params.endTime,
        clawbackEnabled,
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
      setTxHash(submitted.hash);
      const count = await client().getVestingCount();
      const id = count - 1n;
      setCreatedId(id);
      setStatus("success");
      onCreated?.(id);
    } catch (err) {
      setStatus("idle");
      setError(
        `Submit failed: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  };

  const reset = () => {
    setStatus("idle");
    setError("");
    setTxHash("");
    setCreatedId(null);
  };

  const isBusy =
    status === "preparing" ||
    status === "signing" ||
    status === "confirming";

  const token = tokenMode === "native" ? "native (XLM)" : tokenAddress;

  return (
    <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-6 md:p-8">
      <div className="flex flex-col md:flex-row md:items-end gap-4 mb-6">
        <div>
          <p className="font-mono text-xs uppercase tracking-[0.3em] text-accent">
            Create vesting schedule
          </p>
          <h2 className="mt-1 text-xl font-bold text-white">
            Cliff + linear vesting
          </h2>
          <p className="mt-2 text-sm text-slate-400">
            Escrows tokens on-chain; beneficiary claims the vested portion;
            creator may clawback unvested tokens while enabled.
          </p>
        </div>
        <VestingWalletConnector wallet={wallet} onChange={setWallet} />
      </div>

      {!wallet ? null : (
        <>
          {error && (
            <div className="mb-4 rounded border border-red-900/30 bg-red-900/10 px-3 py-2 text-sm text-red-300">
              {error}
            </div>
          )}
          <form onSubmit={handleSubmit} className="grid gap-4 md:grid-cols-3 lg:grid-cols-4">
            <div className="col-span-full md:col-span-2 lg:col-span-2">
              <label className="block text-xs font-mono text-slate-400 mb-1">
                Beneficiary
              </label>
              <input
                value={beneficiary}
                onChange={(e) => setBeneficiary(e.target.value)}
                className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-accent focus:outline-none"
                placeholder="GBENEFICIARY…"
              />
            </div>

            <div className="col-span-full lg:col-span-1">
              <label className="block text-xs font-mono text-slate-400 mb-1">
                Token
              </label>
              <div className="flex gap-2">
                <select
                  value={tokenMode}
                  onChange={(e) =>
                    setTokenMode(e.target.value as "native" | "contract")
                  }
                  className="rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-accent focus:outline-none"
                >
                  <option value="native">native (XLM)</option>
                  <option value="contract">Contract</option>
                </select>
              </div>
              {tokenMode === "contract" && (
                <input
                  value={tokenAddress}
                  onChange={(e) => setTokenAddress(e.target.value)}
                  className="mt-2 w-full rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-accent focus:outline-none"
                  placeholder="CCONTRACT…"
                />
              )}
            </div>

            <div className="col-span-full lg:col-span-1">
              <label className="block text-xs font-mono text-slate-400 mb-1">
                Total amount (XLM)
              </label>
              <input
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-accent focus:outline-none"
                placeholder="1000"
              />
              <p className="mt-1 text-xs text-slate-500">
                {DECIMALS} decimals, e.g. "1000.50"
              </p>
            </div>

            <div className="col-span-full lg:col-span-1">
              <label className="block text-xs font-mono text-slate-400 mb-1">
                Start time
              </label>
              <input
                type="datetime-local"
                value={start}
                onChange={(e) => setStart(e.target.value)}
                className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-accent focus:outline-none"
              />
            </div>

            <div className="col-span-full lg:col-span-1">
              <label className="block text-xs font-mono text-slate-400 mb-1">
                Cliff time
              </label>
              <input
                type="datetime-local"
                value={cliff}
                onChange={(e) => setCliff(e.target.value)}
                className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-accent focus:outline-none"
              />
            </div>

            <div className="col-span-full lg:col-span-1">
              <label className="block text-xs font-mono text-slate-400 mb-1">
                End time
              </label>
              <input
                type="datetime-local"
                value={end}
                onChange={(e) => setEnd(e.target.value)}
                className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-accent focus:outline-none"
              />
            </div>

            <div className="col-span-full lg:col-span-1 flex items-end">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={clawbackEnabled}
                  onChange={(e) => setClawbackEnabled(e.target.checked)}
                  className="rounded border-slate-600 bg-slate-950 text-accent focus:ring-accent"
                />
                Creator clawback
              </label>
            </div>

            <div className="col-span-full">
              <button
                type="submit"
                disabled={isBusy}
                className="rounded bg-accent px-5 py-2.5 text-sm font-semibold text-ink disabled:opacity-50 disabled:cursor-not-allowed transition hover:bg-accent-dim"
              >
                {isBusy ? "Preparing transaction…" : "Create vesting schedule"}
              </button>
            </div>
          </form>

          {status === "signing" && (
            <div className="mt-4 rounded border border-slate-700 bg-slate-950/80 p-4">
              <p className="mb-2 text-xs font-mono text-slate-400">
                Ready for signature — creator {YieldStreamVestingClient.formatAddress(wallet.address)}
                signs with {wallet.mode === "freighter" ? "Freighter" : "the dev key"}.
              </p>
              <button
                onClick={handleSignAndSubmit}
                disabled={status !== "signing"}
                className="rounded border border-accent bg-accent/10 px-4 py-2 text-sm font-semibold text-accent transition hover:bg-accent/20"
              >
                Sign & submit on Testnet
              </button>
            </div>
          )}

          {createdId && (
            <div className="mt-4 rounded border border-emerald-900/30 bg-emerald-900/10 p-4">
              <p className="mb-2 text-sm font-semibold text-white">
                Vesting schedule created
              </p>
              <p className="mb-1 font-mono text-xs text-accent">
                ID {createdId.toString()}
              </p>
              {txHash && (
                <a
                  href={`https://stellar.expert/explorer/testnet/tx/${txHash}`}
                  target="_blank"
                  rel="noopener"
                  className="mt-1 inline-block text-xs text-slate-300 underline-offset-4 hover:underline"
                >
                  View transaction on stellar.expert
                </a>
              )}
              <button
                onClick={reset}
                className="mt-3 text-xs text-slate-500 underline hover:text-white"
              >
                Create another
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
