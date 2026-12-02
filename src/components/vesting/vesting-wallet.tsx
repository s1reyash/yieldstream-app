"use client";

import { useCallback, useState } from "react";
import { SignTransaction } from "@stellar/stellar-sdk/contract";
import { getEnv } from "@/lib/env";
import { YieldStreamVestingClient } from "@/lib/sdk";

export interface VestingWallet {
  readonly address: string;
  readonly signTransaction: SignTransaction;
  readonly mode: "freighter" | "dev";
}

interface VestingWalletConnectorProps {
  readonly wallet: VestingWallet | null;
  readonly onChange: (wallet: VestingWallet | null) => void;
}

const DEV_WARNING =
  "Development only: the secret key never leaves your browser. Never use it with mainnet or live funds.";

export function VestingWalletConnector({
  wallet,
  onChange,
}: VestingWalletConnectorProps) {
  const [inputAddress, setInputAddress] = useState("");
  const [secretKey, setSecretKey] = useState("");
  const [devMode, setDevMode] = useState(false);
  const [status, setStatus] = useState<"idle" | "connecting">("idle");

  const hasFreighter = YieldStreamVestingClient.isWalletAvailable();

  const connect = useCallback(
    (mode: VestingWallet["mode"], signer: SignTransaction) => {
      if (!YieldStreamVestingClient.isValidAccount(inputAddress)) {
        alert("Enter a valid Stellar public address (starts with G…).");
        return;
      }
      setStatus("connecting");
      setTimeout(() => {
        onChange({ address: inputAddress, signTransaction: signer, mode });
        setStatus("idle");
      }, 0);
    },
    [inputAddress, onChange]
  );

  const connectFreighter = useCallback(() => {
    if (!hasFreighter) {
      alert("Freighter wallet extension not detected — install it from freighter.org.");
      return;
    }
    const signer = YieldStreamVestingClient.getFreighter();
    if (!signer) {
      setStatus("idle");
      return;
    }
    connect("freighter", signer);
  }, [hasFreighter, connect]);

  const connectDev = useCallback(() => {
    if (!secretKey) {
      alert("Enter a secret key (starts with S…).");
      return;
    }
    try {
      const signer = YieldStreamVestingClient.devKeypairSigner(
        secretKey,
        getEnv().networkPassphrase
      );
      connect("dev", signer);
    } catch (error) {
      setStatus("idle");
      alert(
        `Invalid secret key: ${error instanceof Error ? error.message : String(error)}`
      );
    }
  }, [secretKey, connect]);

  if (wallet) {
    return (
      <div className="flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900/60 px-3 py-2 text-xs">
        <span className="font-mono text-xs">
          {wallet.mode === "freighter" ? "● Freighter" : "⚠ dev key"}
        </span>{" "}
        <span className="text-slate-300">{YieldStreamVestingClient.formatAddress(wallet.address)}</span>{" "}
        <button
          onClick={() => onChange(null)}
          className="text-slate-400 hover:text-white underline"
        >
          Disconnect
        </button>
      </div>
    );
  }

  return (
    <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-6">
      <p className="mb-4 font-mono text-xs uppercase tracking-[0.3em] text-accent">
        Wallet
      </p>
      <div className="mb-4">
        <label className="block text-xs font-mono text-slate-400 mb-1">
          Public address (G…)
        </label>
        <input
          value={inputAddress}
          onChange={(e) => setInputAddress(e.target.value)}
          className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-accent focus:outline-none"
          placeholder="GABC…"
        />
      </div>
      <div className="grid gap-3 sm:grid-cols-2 mb-4">
        <button
          disabled={status === "connecting" || !hasFreighter}
          onClick={connectFreighter}
          className="rounded bg-accent px-4 py-2 text-sm font-semibold text-ink disabled:opacity-50 disabled:cursor-not-allowed transition hover:bg-accent-dim"
        >
          {hasFreighter ? "Connect Freighter" : "Freighter not installed"}
        </button>
        <button
          onClick={() => setDevMode(!devMode)}
          className="rounded border border-slate-700 px-4 py-2 text-sm text-slate-400 hover:border-slate-500 transition"
        >
          {devMode ? "Hide dev key" : "Use dev secret key"}
        </button>
      </div>
      {devMode && (
        <>
          <div className="mb-3 rounded border border-yellow-900/50 bg-yellow-900/10 p-3 text-xs text-yellow-300">
            {DEV_WARNING}
          </div>
          <div className="mb-4">
            <label className="block text-xs font-mono text-slate-400 mb-1">
              Secret seed (S…)
            </label>
            <input
              value={secretKey}
              onChange={(e) => setSecretKey(e.target.value)}
              className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-accent focus:outline-none"
              placeholder="SABC…"
            />
          </div>
          <button
            onClick={connectDev}
            disabled={status === "connecting" || !secretKey}
            className="rounded border border-yellow-500 bg-yellow-900/20 px-4 py-2 text-sm font-semibold text-yellow-300 disabled:opacity-50 transition hover:border-yellow-400"
          >
            Connect dev key
          </button>
        </>
      )}
      <p className="text-xs text-slate-500">
        Create, claim, and clawback actions each require the connected account
        to sign the transaction through the selected signer.
      </p>
    </section>
  );
}
