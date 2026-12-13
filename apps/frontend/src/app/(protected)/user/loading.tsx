import { SquareSpin } from "@/components/ui/loader";

export default function UserRouteLoading() {
  return (
    <div className="flex min-h-[65vh] w-full flex-col items-center justify-center gap-3 text-slate-400">
      <SquareSpin size="lg" />
      <p className="text-sm font-medium text-slate-400">Loading workspace...</p>
    </div>
  );
}
