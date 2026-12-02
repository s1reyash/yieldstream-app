import {
  Keypair,
  nativeToScVal,
  scValToNative,
  StrKey,
  Transaction,
  xdr,
} from "@stellar/stellar-sdk";
import { Client, KeypairSigner, type SignTransaction } from "@stellar/stellar-sdk/contract";
import type { AssembledTransaction, SentTransaction } from "@stellar/stellar-sdk/contract";
import { rpc } from "@stellar/stellar-sdk";
import { getEnv, type YieldStreamEnv } from "./env";

/* ------------------------------------------------------------------ */
/* Domain types                                                       */
/* ------------------------------------------------------------------ */

/**
 * A vesting schedule as returned by `get_vesting`. All token amounts are in
 * the token's smallest integer unit (stroops for native XLM) — never floats.
 */
export interface VestingSchedule {
  readonly id: bigint;
  readonly creator: string;
  readonly beneficiary: string;
  /** "native" for XLM, otherwise a Stellar token contract address ("C…"). */
  readonly token: string;
  readonly totalAmount: bigint;
  readonly startTime: number;   // unix seconds
  readonly cliffTime: number;   // unix seconds
  readonly endTime: number;     // unix seconds
  readonly clawbackEnabled: boolean;
  readonly claimedAmount: bigint;
  /** Snapshot of vested amount revoked by a clawback (earned tokens stay claimable). */
  readonly revokedVested: bigint;
}

/** Result of `vested_amount` / `claimable_amount` read views. */
export interface VestingAmounts {
  readonly vested: bigint;
  readonly claimable: bigint;
}

/** Serialised, unsigned transaction ready for a SEP-43 wallet (e.g. Freighter). */
export interface PreparedVestingTx {
  readonly method: "create_vesting" | "claim" | "clawback";
  /** Public key of the account that must sign (creator or beneficiary). */
  readonly sourcePublicKey: string;
  readonly transactionXdr: string;
  readonly networkPassphrase: string;
}

/** Outcome of waiting for a transaction to finalise on-chain. */
export interface SubmittedTx {
  readonly hash: string;
  readonly status: string;
  readonly ledger?: number;
}

/* ------------------------------------------------------------------ */
/* Contract interface                                                 */
/* ------------------------------------------------------------------ */

/**
 * Typed reflection of the `YieldStreamVesting` entrypoints. Parameter names
 * must match the contract spec exactly (`creator`, `beneficiary`, `token`,
 * `total_amount`, `start_time`, `cliff_time`, `end_time`, `clawback_enabled`).
 */
/**
 * A contract client intersected with the typed entrypoint interface, so
 * method calls are type-checked against `YieldStreamVestingContract`.
 */
type TypedClient = Client & YieldStreamVestingContract;

interface YieldStreamVestingContract {
  create_vesting(args: {
    creator: string;
    beneficiary: string;
    token: string;
    total_amount: bigint;
    start_time: bigint;
    cliff_time: bigint;
    end_time: bigint;
    clawback_enabled: boolean;
  }): Promise<AssembledTransaction<void>>;
  claim(args: {
    beneficiary: string;
    vesting_id: bigint;
  }): Promise<AssembledTransaction<void>>;
  clawback(args: {
    creator: string;
    vesting_id: bigint;
  }): Promise<AssembledTransaction<void>>;
  get_vesting(args: { vesting_id: bigint }): Promise<AssembledTransaction<unknown>>;
  get_vesting_count(): Promise<AssembledTransaction<bigint>>;
  vested_amount(args: { vesting_id: bigint; timestamp: bigint }): Promise<AssembledTransaction<bigint>>;
  claimable_amount(args: { vesting_id: bigint; timestamp: bigint }): Promise<AssembledTransaction<bigint>>;
}

/* ------------------------------------------------------------------ */
/* Client                                                             */
/* ------------------------------------------------------------------ */

/**
 * Thin, typed client over `@stellar/stellar-sdk`'s `contract.Client` for the
 * deployed `YieldStreamVesting` contract on Stellar Testnet.
 *
 * Read views simulate locally and return immediately. Write entrypoints are
 * prepared as unsigned XDR for a SEP-43 wallet (Freighter) and/or signed with
 * an injected `signTransaction` callback and submitted via Soroban RPC.
 */
export class YieldStreamVestingClient {
  readonly env: YieldStreamEnv;
  readonly server: rpc.Server;

  /**
   * A contract client intersected with the typed entrypoint interface, so
   * method calls are type-checked against `YieldStreamVestingContract`.
   */
  private clients = new Map<string, Promise<TypedClient>>();

  constructor(env: YieldStreamEnv = getEnv()) {
    this.env = env;
    this.server = new rpc.Server(env.rpcUrl, { allowHttp: false });
  }

  /**
   * Build (or reuse) a typed contract client scoped to `publicKey` as the
   * transaction source account, needed to simulate and sign write calls.
   */
  private async clientFor(publicKey: string): Promise<TypedClient> {
    let promise = this.clients.get(publicKey);
    if (!promise) {
      promise = (Client.from({
        contractId: this.env.vestingContractId,
        rpcUrl: this.env.rpcUrl,
        networkPassphrase: this.env.networkPassphrase,
        publicKey,
      }) as unknown) as Promise<TypedClient>;
      this.clients.set(publicKey, promise);
    }
    return promise;
  }

  private async readClient(): Promise<TypedClient> {
    return (Client.from({
      contractId: this.env.vestingContractId,
      rpcUrl: this.env.rpcUrl,
      networkPassphrase: this.env.networkPassphrase,
    }) as unknown) as Promise<TypedClient>;
  }

  /* ---------- read views ---------- */

  async getVesting(vestingId: bigint): Promise<VestingSchedule> {
    const client = await this.readClient();
    const assembled = await client.get_vesting({ vesting_id: vestingId });
    if (!assembled.isReadCall) {
      throw new Error("get_vesting is not a read-only call");
    }
    return parseVestingRecord(assembled.result);
  }

  async getVestingCount(): Promise<bigint> {
    const client = await this.readClient();
    const assembled = await client.get_vesting_count();
    if (!assembled.isReadCall) {
      throw new Error("get_vesting_count is not a read-only call");
    }
    return assembled.result;
  }

  async vestedAmount(vestingId: bigint, timestampSeconds: number): Promise<bigint> {
    const client = await this.readClient();
    const assembled = await client.vested_amount({
      vesting_id: vestingId,
      timestamp: BigInt(timestampSeconds),
    });
    if (!assembled.isReadCall) {
      throw new Error("vested_amount is not a read-only call");
    }
    return assembled.result;
  }

  async claimableAmount(vestingId: bigint, timestampSeconds: number): Promise<bigint> {
    const client = await this.readClient();
    const assembled = await client.claimable_amount({
      vesting_id: vestingId,
      timestamp: BigInt(timestampSeconds),
    });
    if (!assembled.isReadCall) {
      throw new Error("claimable_amount is not a read-only call");
    }
    return assembled.result;
  }

  /* ---------- integer vesting math (client-side display only) ---------- */

  /**
   * Vested amount at `nowSeconds` per cliff + linear schedule:
   * 0 before start, 0 before cliff, total at/after end,
   * otherwise total * (now - cliff) / (end - cliff) — integer arithmetic.
   */
  static vestedAt(schedule: VestingSchedule, nowSeconds: number): bigint {
    const now = BigInt(nowSeconds);
    if (now < BigInt(schedule.startTime)) return 0n;
    if (now >= BigInt(schedule.endTime)) return schedule.totalAmount;
    if (now < BigInt(schedule.cliffTime)) return 0n;
    return (
      (schedule.totalAmount * (now - BigInt(schedule.cliffTime))) /
      (BigInt(schedule.endTime) - BigInt(schedule.cliffTime))
    );
  }

  /** Claimable right now: vested - claimed - revoked, never negative. */
  static claimableAt(schedule: VestingSchedule, nowSeconds: number): bigint {
    const vested = this.vestedAt(schedule, nowSeconds);
    const claimable =
      vested - schedule.claimedAmount - schedule.revokedVested;
    return claimable < 0n ? 0n : claimable;
  }

  /** Unvested portion — what a creator clawback can return. */
  static clawbackableAt(schedule: VestingSchedule, nowSeconds: number): bigint {
    const vested = this.vestedAt(schedule, nowSeconds);
    return schedule.totalAmount - vested;
  }

  /* ---------- write preparation (unsigned XDR for a wallet) ---------- */

  /**
   * Simulate `create_vesting` and return the unsigned transaction XDR for the
   * wallet to sign. `creator` must be the connected wallet's public key.
   */
  async prepareCreateVesting(args: {
    creator: string;
    beneficiary: string;
    token: string;
    totalAmount: bigint;
    startTime: number;
    cliffTime: number;
    endTime: number;
    clawbackEnabled: boolean;
  }): Promise<PreparedVestingTx> {
    const client = await this.clientFor(args.creator);
    const assembled = await client.create_vesting({
      creator: args.creator,
      beneficiary: args.beneficiary,
      token: args.token,
      total_amount: args.totalAmount,
      start_time: BigInt(args.startTime),
      cliff_time: BigInt(args.cliffTime),
      end_time: BigInt(args.endTime),
      clawback_enabled: args.clawbackEnabled,
    });
    return this.toPrepared("create_vesting", args.creator, assembled);
  }

  /** Simulate `claim` and return the unsigned transaction XDR for the wallet to sign. */
  async prepareClaim(args: { beneficiary: string; vestingId: bigint }): Promise<PreparedVestingTx> {
    const client = await this.clientFor(args.beneficiary);
    const assembled = await client.claim({
      beneficiary: args.beneficiary,
      vesting_id: args.vestingId,
    });
    return this.toPrepared("claim", args.beneficiary, assembled);
  }

  /** Simulate `clawback` and return the unsigned transaction XDR for the wallet to sign. */
  async prepareClawback(args: { creator: string; vestingId: bigint }): Promise<PreparedVestingTx> {
    const client = await this.clientFor(args.creator);
    const assembled = await client.clawback({
      creator: args.creator,
      vesting_id: args.vestingId,
    });
    return this.toPrepared("clawback", args.creator, assembled);
  }

  private toPrepared(
    method: PreparedVestingTx["method"],
    sourcePublicKey: string,
    assembled: AssembledTransaction<unknown>
  ): PreparedVestingTx {
    if (assembled.isReadCall) {
      throw new Error(`${method} simulated as a read-only call, expected a signing transaction`);
    }
    return {
      method,
      sourcePublicKey,
      transactionXdr: assembled.toXdr(),
      networkPassphrase: this.env.networkPassphrase,
    };
  }

  /* ---------- signing & submission ---------- */

  /**
   * Sign a prepared transaction with `signTransaction` (SEP-43 wallet, e.g.
   * Freighter) and submit it, waiting for finalisation on-chain.
   */
  async signAndSend(
    prepared: PreparedVestingTx,
    signTransaction: SignTransaction
  ): Promise<SubmittedTx> {
    const client = await this.clientFor(prepared.sourcePublicKey);
    const assembled = client.txFromXDR(prepared.transactionXdr);
    await assembled.simulate();
    await assembled.sign({ signTransaction });
    const sent = await assembled.send();
    return this.waitForTransaction(sent);
  }

  /**
   * Submit a wallet-signed transaction XDR and wait for finalisation.
   * Reconstructs the `Transaction` envelope from XDR before handing it to the
   * Soroban RPC server.
   */
  async submitSignedTransaction(signedXdr: string): Promise<SubmittedTx> {
    const tx = new Transaction(signedXdr, this.env.networkPassphrase);
    const sendResponse = await this.server.sendTransaction(tx);
    if (sendResponse.status === "ERROR") {
      throw new Error(
        `Transaction rejected by network (${sendResponse.status}); see errorResultXdr/diagnosticEvents on the response`
      );
    }
    return this.waitForTransaction(sendResponse);
  }

  private async waitForTransaction(
    response: rpc.Api.SendTransactionResponse | SentTransaction<unknown>
  ): Promise<SubmittedTx> {
    const hash = "hash" in response ? response.hash : (response.sendTransactionResponse?.hash ?? "");
    if (!hash) {
      throw new Error(`Transaction submission failed: ${JSON.stringify(response)}`);
    }
    const deadline = Date.now() + 120_000;
    let delay = 1000;
    while (Date.now() < deadline) {
      const tx = await this.server.getTransaction(hash);
      if (tx.status !== "NOT_FOUND") {
        return {
          hash,
          status: tx.status,
          ledger: "ledger" in tx ? tx.ledger : undefined,
        };
      }
      await new Promise((resolve) => setTimeout(resolve, delay));
      delay = Math.min(delay * 2, 8000);
    }
    return { hash, status: "PENDING" };
  }

  /* ---------- wallet helpers ---------- */

  /** Freighter (SEP-43) wallet injected by the browser extension, if present. */
  static getFreighter(): SignTransaction | undefined {
    if (typeof window === "undefined") return undefined;
    const stellar = (window as unknown as { stellar?: SignTransaction }).stellar;
    return typeof stellar === "function" ? stellar : undefined;
  }

  /** Check whether a SEP-43 wallet appears to be installed. */
  static isWalletAvailable(): boolean {
    return typeof window !== "undefined" && !!((window as unknown as { stellar?: unknown }).stellar);
  }

  /**
   * Dev-only signer backed by a local secret key. Never use this with user
   * funds in production — it exists so the dashboard can be smoke-tested
   * without a browser wallet extension.
   */
  static devKeypairSigner(secretKey: string, networkPassphrase: string): SignTransaction {
    const keypair = Keypair.fromSecret(secretKey);
    const signer = new KeypairSigner(keypair, networkPassphrase);
    return signer.signTransaction;
  }

  /* ---------- address / amount helpers ---------- */

  static isValidAccount(address: string): boolean {
    return StrKey.isValidEd25519PublicKey(address);
  }

  static isValidContract(address: string): boolean {
    return StrKey.isValidContract(address);
  }

  /**
   * Format a short address for display: `GCXYZ…ABCD`.
   */
  static formatAddress(address: string): string {
    if (!address) return "-";
    return address.slice(0, 6) + "…" + address.slice(-4);
  }

  /**
   * Parse a decimal amount string (e.g. "12.5") into integer token units for
   * the given decimals. No floating-point math anywhere.
   */
  static parseAmountUnits(amount: string, decimals: number): bigint {
    const trimmed = amount.trim();
    if (!/^\d+(\.\d{1,18})?$/.test(trimmed)) {
      throw new Error(`Invalid amount: "${amount}"`);
    }
    const [whole, frac = ""] = trimmed.split(".");
    const scale = 10n ** BigInt(decimals);
    let units = BigInt(whole || "0") * scale;
    const padded = (frac + "0".repeat(decimals)).slice(0, decimals);
    units += BigInt(padded === "" ? "0" : padded);
    return units;
  }

  /**
   * Format integer token units as a decimal string for display (rounded down
   * to `decimals` fractional digits). No floating-point math.
   */
  static formatAmountUnits(units: bigint, decimals: number): string {
    const scale = 10n ** BigInt(decimals);
    const whole = units / scale;
    const rem = units % scale;
    const frac = rem.toString().padStart(Number(decimals), "0");
    return `${whole}.${frac}`;
  }
}

/* ------------------------------------------------------------------ */
/* Result parsing                                                     */
/* ------------------------------------------------------------------ */

function toBigint(value: unknown): bigint {
  if (typeof value === "bigint") return value;
  if (typeof value === "number") return BigInt(value);
  if (typeof value === "string") return BigInt(value);
  throw new Error(`Expected integer amount, got ${value === null ? "null" : typeof value}`);
}

function toNumberSeconds(value: unknown): number {
  const big = toBigint(value);
  const num = Number(big);
  if (!Number.isSafeInteger(num)) {
    throw new Error(`Timestamp out of safe range: ${big}`);
  }
  return num;
}

function parseVestingRecord(raw: unknown): VestingSchedule {
  const record = raw as Record<string, unknown> | null;
  if (!record || typeof record !== "object") {
    throw new Error("get_vesting returned an unexpected value shape");
  }

  const id = toBigint(record.id);
  const creator = String(record.creator ?? "");
  const beneficiary = String(record.beneficiary ?? "");
  const token = String(record.token ?? "native");
  const totalAmount = toBigint(record.total_amount ?? record.totalAmount);
  const startTime = toNumberSeconds(record.start_time ?? record.startTime);
  const cliffTime = toNumberSeconds(record.cliff_time ?? record.cliffTime);
  const endTime = toNumberSeconds(record.end_time ?? record.endTime);
  const clawbackEnabled = Boolean(record.clawback_enabled ?? record.clawbackEnabled ?? false);
  const claimedAmount = toBigint(record.claimed_amount ?? record.claimedAmount ?? 0n);
  const revokedVested = toBigint(record.revoked_vested ?? record.revokedVested ?? 0n);

  if (!creator || !beneficiary) {
    throw new Error("get_vesting record is missing creator or beneficiary");
  }

  return Object.freeze({
    id,
    creator,
    beneficiary,
    token,
    totalAmount,
    startTime,
    cliffTime,
    endTime,
    clawbackEnabled,
    claimedAmount,
    revokedVested,
  });
}
