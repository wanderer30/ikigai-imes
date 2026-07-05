import { requireAuth } from "@/lib/session";
import { AppHeader, PageContent } from "@/components/layout/app-header";

export default async function SettingsPage() {
  await requireAuth();

  return (
    <PageContent>
      <AppHeader
        title="Settings"
        description="Manage your account and application preferences"
      />
      <div className="rounded-xl border border-dashed border-gray-300 bg-white py-16 text-center shadow-sm dark:border-gray-700 dark:bg-gray-900">
        <p className="text-sm text-gray-500 dark:text-gray-400">
          Settings options are coming soon.
        </p>
      </div>
    </PageContent>
  );
}
