import { redirect } from "next/navigation";

import { auth } from "@/auth";
import { DashboardLayout } from "@/components/dashboard/DashboardLayout";
import { AdminSidebar } from "@/components/dashboard/admin/AdminSidebar";
import { RndConsole } from "@/components/dashboard/admin/RndConsole";
import { RndRunBuilder } from "@/components/dashboard/admin/RndRunBuilder";
import { isTransportDeployment } from "@/lib/rnd/transport-contract";
import { RndPilotPanel } from "@/components/dashboard/admin/RndPilotPanel.local";

export default async function RndAdminPage() {
  const session = await auth();

  if (!session?.user?.id) redirect("/login");
  if (session.user.role !== "ADMIN") redirect("/dashboard");

  const transportOnly = isTransportDeployment();
  return (
    <DashboardLayout
      title="R&D Run Builder & Control"
      description="Build controlled R&D runs, connect Gemini, monitor the worker, and inspect automated QA."
      sidebar={<AdminSidebar />}
    >
      <div className="space-y-8">
        {(process.env.VERCEL_GIT_COMMIT_REF === "rnd/isolated-italian-bob-pilot" || process.env.VERCEL_GIT_COMMIT_REF === "rnd/isolated-italian-bob-pilot-002") ? <RndPilotPanel /> : <>
          <RndRunBuilder transportOnly={transportOnly} />
          <RndConsole transportOnly={transportOnly} />
        </>}
      </div>
    </DashboardLayout>
  );
}
