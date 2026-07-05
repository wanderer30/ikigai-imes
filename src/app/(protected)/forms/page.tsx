import { UserRole } from "@prisma/client";
import { FileText, ClipboardList, Settings, Plus } from "lucide-react";
import { requireAuth } from "@/lib/session";
import { listForms } from "@/lib/services/form.service";
import { formStatusLabels } from "@/lib/constants";
import {
  MOLDING_TALLY_SHEET_NAME,
  getMoldingFillPath,
} from "@/lib/constants/molding-tally-sheet";
import { AppHeader } from "@/components/layout/app-header";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button-link";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export default async function FormsPage() {
  const session = await requireAuth();
  const forms = await listForms();
  const isAdmin = session.user.role === UserRole.ADMIN;

  return (
    <>
      <AppHeader
        title="Forms"
        description="Build, fill, and manage digital forms"
        actions={
          isAdmin ? (
            <ButtonLink href="/forms/new">
              <Plus className="mr-2 h-4 w-4" />
              New Form
            </ButtonLink>
          ) : undefined
        }
      />
      <div className="flex-1 overflow-auto p-6">
        {forms.length === 0 ? (
          <Card>
            <CardContent className="flex flex-col items-center justify-center py-16 text-center">
              <FileText className="mb-4 h-12 w-12 text-muted-foreground" />
              <p className="text-lg font-medium">No forms yet</p>
              <p className="mt-1 text-sm text-muted-foreground">
                {isAdmin
                  ? "Create your first form to get started."
                  : "An administrator needs to create and publish forms."}
              </p>
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {forms.map((form) => {
              const latestVersion = form.versions[0];
              const isPublished = form.status === "PUBLISHED";
              return (
                <Card key={form.id}>
                  <CardHeader>
                    <div className="flex items-start justify-between gap-2">
                      <CardTitle className="text-lg">{form.name}</CardTitle>
                      <Badge variant={isPublished ? "default" : "secondary"}>
                        {formStatusLabels[form.status]}
                      </Badge>
                    </div>
                    {form.description ? (
                      <CardDescription>{form.description}</CardDescription>
                    ) : null}
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <p className="text-xs text-muted-foreground">
                      {form._count.versions} version(s) · Created by{" "}
                      {form.creator.fullName}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {isAdmin ? (
                        <ButtonLink variant="outline" size="sm" href={`/forms/${form.id}`}>
                          <Settings className="mr-1 h-3 w-3" />
                          Builder
                        </ButtonLink>
                      ) : null}
                      {isPublished ? (
                        <>
                          <ButtonLink
                            size="sm"
                            href={
                              form.name === MOLDING_TALLY_SHEET_NAME
                                ? getMoldingFillPath(form.id)
                                : `/forms/${form.id}/fill`
                            }
                          >
                            <FileText className="mr-1 h-3 w-3" />
                            Fill Form
                          </ButtonLink>
                          <ButtonLink variant="secondary" size="sm" href={`/forms/${form.id}/records`}>
                            <ClipboardList className="mr-1 h-3 w-3" />
                            Records
                            {latestVersion
                              ? ` (${latestVersion._count.submissions})`
                              : ""}
                          </ButtonLink>
                        </>
                      ) : null}
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </div>
    </>
  );
}
