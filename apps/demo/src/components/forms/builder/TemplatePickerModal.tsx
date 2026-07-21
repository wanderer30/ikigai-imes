"use client";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import type { PublishedFormTemplate } from "@/lib/services/form.service";
import { TemplatePickerContent } from "@/components/forms/builder/TemplatePickerContent";

type TemplatePickerModalProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  publishedForms: PublishedFormTemplate[];
};

export function TemplatePickerModal({
  open,
  onOpenChange,
  publishedForms,
}: TemplatePickerModalProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="flex max-h-[min(90vh,800px)] flex-col gap-0 overflow-hidden p-0 sm:max-w-4xl"
        showCloseButton
      >
        <DialogHeader className="border-b px-6 py-5">
          <DialogTitle className="font-heading text-lg">Choose a starting point</DialogTitle>
          <DialogDescription>
            Select a template to pre-fill the builder, or start from scratch
          </DialogDescription>
        </DialogHeader>

        <ScrollArea className="max-h-[calc(min(90vh,800px)-5.5rem)]">
          <div className="px-6 py-5">
            <TemplatePickerContent publishedForms={publishedForms} />
          </div>
        </ScrollArea>
      </DialogContent>
    </Dialog>
  );
}
