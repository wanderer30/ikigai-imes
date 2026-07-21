import { requireAuth } from "@/lib/session";
import { AppHeader, PageContent, PageCard } from "@/components/layout/app-header";

export default async function SettingsPage() {
  await requireAuth();

  return (
    <PageContent>
      <AppHeader description="Manage your account and application preferences" />
      <PageCard className="py-16 text-center">
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Settings options are coming soon.
        </p>
      </PageCard>
    </PageContent>
  );
}
