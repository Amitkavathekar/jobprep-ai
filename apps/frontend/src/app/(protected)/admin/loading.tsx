import { SquareSpin } from "@/components/ui/loader";

export default function AdminRouteLoading() {
  return (
    <div className="flex min-h-[65vh] w-full flex-col items-center justify-center gap-3 bg-[#0a0a1a] text-slate-400">
      <SquareSpin size="lg" />
      <p className="text-sm font-medium text-slate-400">Loading admin portal...</p>
    </div>
  );
}
