"use client";

import { useState } from "react";
import { Settings2, Sparkles } from "lucide-react";
import { BackLink, PageContent } from "@/components/layout/app-header";
import { ButtonLink } from "@/components/ui/button-link";
import { cn } from "@/lib/utils";

export function FormModePickerClient() {
  return (
    <PageContent>
      <div className="mx-auto max-w-4xl py-8">
        <BackLink href="/forms/manage">Back to Manage Forms</BackLink>
        <div className="mb-10 text-center">
          <h1 className="font-heading text-2xl font-semibold text-foreground sm:text-3xl">
            Create a new form
          </h1>
          <p className="mt-2 text-muted-foreground">
            Choose how you&apos;d like to build your form
          </p>
        </div>

        <div className="grid gap-6 md:grid-cols-2">
          <div
            className={cn(
              "flex flex-col rounded-xl border border-border bg-card p-8 shadow-sm",
              "transition-shadow hover:shadow-md",
            )}
          >
            <Sparkles className="mb-4 size-10 text-primary" />
            <h2 className="font-heading text-xl font-semibold text-foreground">
              Simple Mode
            </h2>
            <span className="mt-2 inline-flex w-fit rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
              Recommended for most users
            </span>
            <p className="mt-4 flex-1 text-sm leading-relaxed text-muted-foreground">
              Answer a few questions and we&apos;ll build the form for you. No technical
              knowledge needed.
            </p>
            <ButtonLink href="/forms/new/simple" className="mt-6 w-full">
              Get Started
            </ButtonLink>
          </div>

          <div
            className={cn(
              "flex flex-col rounded-xl border border-border bg-card p-8 shadow-sm",
              "transition-shadow hover:shadow-md",
            )}
          >
            <Settings2 className="mb-4 size-10 text-muted-foreground" />
            <h2 className="font-heading text-xl font-semibold text-foreground">
              Advanced Mode
            </h2>
            <span className="mt-2 inline-flex w-fit rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
              For administrators
            </span>
            <p className="mt-4 flex-1 text-sm leading-relaxed text-muted-foreground">
              Full control over sections, column layouts, field validation, and more.
              Start from a template or blank canvas.
            </p>
            <ButtonLink href="/forms/new/advanced" variant="outline" className="mt-6 w-full">
              Open Builder
            </ButtonLink>
          </div>
        </div>
      </div>
    </PageContent>
  );
}
