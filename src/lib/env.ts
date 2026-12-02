import { StrKey } from "@stellar/stellar-sdk";

/**
 * Runtime environment configuration for the YieldStream app.
 *
 * Every value comes from a `NEXT_PUBLIC_*` environment variable, so the
 * configuration is baked into the build and available to browser code.
 * Nothing is ever hardcoded to localhost for production.
 *
 * Required variables (see docs/APP_SDK.md):
 *   NEXT_PUBLIC_STELLAR_NETWORK        = "testnet"
 *   NEXT_PUBLIC_SOROBAN_RPC_URL        = https://... (Stellar Testnet RPC)
 *   NEXT_PUBLIC_NETWORK_PASSPHRASE     = "Test SDF Network ; September 2015"
 *   NEXT_PUBLIC_DISTRIBUTOR_CONTRACT_ID = C… (deployed distributor contract)
 *   NEXT_PUBLIC_VESTING_CONTRACT_ID    = C… (deployed YieldStreamVesting)
 */

export interface YieldStreamEnv {
  readonly network: "testnet";
  readonly rpcUrl: string;
  readonly networkPassphrase: string;
  readonly distributorContractId: string;
  readonly vestingContractId: string;
}

export class EnvValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EnvValidationError";
  }
}

const REQUIRED_VARS = [
  "NEXT_PUBLIC_STELLAR_NETWORK",
  "NEXT_PUBLIC_SOROBAN_RPC_URL",
  "NEXT_PUBLIC_NETWORK_PASSPHRASE",
  "NEXT_PUBLIC_DISTRIBUTOR_CONTRACT_ID",
  "NEXT_PUBLIC_VESTING_CONTRACT_ID",
] as const;

const EXPECTED_NETWORK = "testnet";
const EXPECTED_PASSPHRASE = "Test SDF Network ; September 2015";

function requireVar(name: string): string {
  const value = process.env[name];
  if (!value || value.length === 0) {
    throw new EnvValidationError(
      `Missing required environment variable: ${name}. See docs/APP_SDK.md.`
    );
  }
  return value;
}

export function loadEnv(): YieldStreamEnv {
  for (const name of REQUIRED_VARS) requireVar(name);

  const network = requireVar("NEXT_PUBLIC_STELLAR_NETWORK");
  if (network !== EXPECTED_NETWORK) {
    throw new EnvValidationError(
      `NEXT_PUBLIC_STELLAR_NETWORK must be "${EXPECTED_NETWORK}", got "${network}"`
    );
  }

  const passphrase = requireVar("NEXT_PUBLIC_NETWORK_PASSPHRASE");
  if (passphrase !== EXPECTED_PASSPHRASE) {
    throw new EnvValidationError(
      "NEXT_PUBLIC_NETWORK_PASSPHRASE must be the Stellar Testnet passphrase " +
        `("${EXPECTED_PASSPHRASE}")`
    );
  }

  const rpcUrl = requireVar("NEXT_PUBLIC_SOROBAN_RPC_URL");
  try {
    new URL(rpcUrl);
  } catch {
    throw new EnvValidationError(
      `NEXT_PUBLIC_SOROBAN_RPC_URL is not a valid URL: ${rpcUrl}`
    );
  }
  if (
    process.env.NODE_ENV === "production" &&
    /^https?:\/\/localhost(:\d+)?(?:\/|$)/.test(rpcUrl)
  ) {
    throw new EnvValidationError(
      "NEXT_PUBLIC_SOROBAN_RPC_URL must not point at localhost in production"
    );
  }

  const distributorContractId = requireVar("NEXT_PUBLIC_DISTRIBUTOR_CONTRACT_ID");
  const vestingContractId = requireVar("NEXT_PUBLIC_VESTING_CONTRACT_ID");
  for (const [label, value] of [
    ["DISTRIBUTOR", distributorContractId],
    ["VESTING", vestingContractId],
  ] as const) {
    if (!StrKey.isValidContract(value)) {
      throw new EnvValidationError(
        `NEXT_PUBLIC_${label}_CONTRACT_ID must be a valid Stellar contract address (a "C…" string), got "${value}"`
      );
    }
  }

  return Object.freeze({
    network: "testnet",
    rpcUrl,
    networkPassphrase: passphrase,
    distributorContractId,
    vestingContractId,
  });
}

let cachedEnv: YieldStreamEnv | null = null;

/**
 * Lazily load and cache the validated environment. Throws
 * {@link EnvValidationError} with a remediation hint if any required variable
 * is missing or invalid. Call this from component/event handlers rather than
 * at module scope so missing env degrades to a clear runtime error instead of
 * a build-time import failure.
 */
export function getEnv(): YieldStreamEnv {
  if (!cachedEnv) {
    cachedEnv = loadEnv();
  }
  return cachedEnv;
}
