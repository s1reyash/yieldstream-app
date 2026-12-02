import Link from "next/link";
import Logo from "../../components/logo";
import VestingDashboard from "@/components/vesting/vesting-dashboard";

export default function Dashboard() {
  return (
    <main className="mx-auto min-h-screen max-w-5xl px-6 pb-24">
      <header className="flex items-center justify-between py-6">
        <div className="flex items-center gap-3">
          <Logo />
          <span className="hidden font-mono text-[10px] uppercase tracking-widest text-slate-500 sm:inline">
            Soroban / Stellar · Testnet
          </span>
        </div>
        <div className="flex gap-3 text-sm">
          <Link
            href="/"
            className="rounded-md border border-slate-700 px-3 py-1.5 text-slate-300 transition hover:border-accent hover:text-accent"
          >
            ← Back to protocol overview
          </Link>
        </div>
      </header>
      <VestingDashboard />
    </main>
  );
}
