"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { FieldType } from "@prisma/client";
import { toast } from "sonner";
import { createFormFromSimpleWizardAction } from "@/lib/actions/form.actions";
import { QUICK_ADD_SUGGESTIONS } from "@/lib/constants/simple-builder";
import type { FormDepartment } from "@/lib/constants/form-departments";

export type SimpleField = {
  id: string;
  label: string;
  fieldType: FieldType;
  isRequired: boolean;
  options: string[];
  isTime?: boolean;
};

export type FilledBy = "operators" | "supervisors" | "both";

export type SimpleWizardStep = 1 | 2 | 3 | 4;

function newFieldId() {
  return crypto.randomUUID();
}

function createEmptyField(): SimpleField {
  return {
    id: newFieldId(),
    label: "",
    fieldType: FieldType.TEXT,
    isRequired: false,
    options: [],
  };
}

export function useSimpleFormWizard() {
  const router = useRouter();
  const [currentStep, setCurrentStep] = useState<SimpleWizardStep>(1);
  const [formName, setFormName] = useState("");
  const [description, setDescription] = useState("");
  const [department, setDepartment] = useState<FormDepartment>("General");
  const [filledBy, setFilledBy] = useState<FilledBy>("operators");
  const [fields, setFields] = useState<SimpleField[]>([createEmptyField()]);
  const [signoffs, setSignoffs] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [isDirty, setIsDirty] = useState(false);

  const markDirty = useCallback(() => setIsDirty(true), []);

  useEffect(() => {
    function onBeforeUnload(e: BeforeUnloadEvent) {
      if (!isDirty) return;
      e.preventDefault();
      e.returnValue = "";
    }
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [isDirty]);

  const validateStep = useCallback(
    (step: SimpleWizardStep): string | null => {
      if (step === 1) {
        if (!formName.trim()) return "Please enter a form name";
        if (formName.trim().length > 100) return "Form name must be 100 characters or less";
        return null;
      }
      if (step === 2) {
        const validFields = fields.filter((f) => f.label.trim());
        if (validFields.length === 0) return "Add at least one field with a name";
        if (fields.some((f) => f.label.trim() === "" && fields.length > 1)) {
          return "Remove empty field rows or give them a name";
        }
        for (const field of validFields) {
          if (field.fieldType === FieldType.DROPDOWN && field.options.length === 0) {
            return `Add options for "${field.label}" dropdown`;
          }
        }
        return null;
      }
      return null;
    },
    [fields, formName],
  );

  const nextStep = useCallback(() => {
    const error = validateStep(currentStep);
    if (error) {
      toast.error(error);
      return false;
    }
    setCurrentStep((s) => Math.min(4, s + 1) as SimpleWizardStep);
    return true;
  }, [currentStep, validateStep]);

  const prevStep = useCallback(() => {
    setCurrentStep((s) => Math.max(1, s - 1) as SimpleWizardStep);
  }, []);

  const goToStep = useCallback(
    (step: SimpleWizardStep) => {
      if (step < currentStep) {
        setCurrentStep(step);
        return;
      }
      for (let s = 1; s < step; s++) {
        const error = validateStep(s as SimpleWizardStep);
        if (error) {
          toast.error(error);
          setCurrentStep(s as SimpleWizardStep);
          return;
        }
      }
      setCurrentStep(step);
    },
    [currentStep, validateStep],
  );

  const addField = useCallback(() => {
    markDirty();
    setFields((prev) => [...prev, createEmptyField()]);
  }, [markDirty]);

  const removeField = useCallback(
    (id: string) => {
      markDirty();
      setFields((prev) => {
        const next = prev.filter((f) => f.id !== id);
        return next.length > 0 ? next : [createEmptyField()];
      });
    },
    [markDirty],
  );

  const updateField = useCallback(
    (id: string, updates: Partial<SimpleField>) => {
      markDirty();
      setFields((prev) =>
        prev.map((f) => (f.id === id ? { ...f, ...updates } : f)),
      );
    },
    [markDirty],
  );

  const moveFieldUp = useCallback(
    (id: string) => {
      markDirty();
      setFields((prev) => {
        const idx = prev.findIndex((f) => f.id === id);
        if (idx <= 0) return prev;
        const next = [...prev];
        [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
        return next;
      });
    },
    [markDirty],
  );

  const moveFieldDown = useCallback(
    (id: string) => {
      markDirty();
      setFields((prev) => {
        const idx = prev.findIndex((f) => f.id === id);
        if (idx === -1 || idx >= prev.length - 1) return prev;
        const next = [...prev];
        [next[idx], next[idx + 1]] = [next[idx + 1], next[idx]];
        return next;
      });
    },
    [markDirty],
  );

  const addQuickField = useCallback(
    (suggestion: (typeof QUICK_ADD_SUGGESTIONS)[number]) => {
      markDirty();
      setFields((prev) => {
        const withoutEmpty =
          prev.length === 1 && !prev[0].label.trim() ? [] : prev;
        return [
          ...withoutEmpty,
          {
            id: newFieldId(),
            label: suggestion.label,
            fieldType: suggestion.fieldType,
            isRequired: false,
            options: suggestion.options ? [...suggestion.options] : [],
          },
        ];
      });
    },
    [markDirty],
  );

  const addOption = useCallback(
    (fieldId: string, option: string) => {
      const trimmed = option.trim();
      if (!trimmed) return;
      markDirty();
      setFields((prev) =>
        prev.map((f) =>
          f.id === fieldId && !f.options.includes(trimmed)
            ? { ...f, options: [...f.options, trimmed] }
            : f,
        ),
      );
    },
    [markDirty],
  );

  const removeOption = useCallback(
    (fieldId: string, option: string) => {
      markDirty();
      setFields((prev) =>
        prev.map((f) =>
          f.id === fieldId
            ? { ...f, options: f.options.filter((o) => o !== option) }
            : f,
        ),
      );
    },
    [markDirty],
  );

  const toggleSignoff = useCallback(
    (label: string) => {
      markDirty();
      setSignoffs((prev) =>
        prev.includes(label) ? prev.filter((s) => s !== label) : [...prev, label],
      );
    },
    [markDirty],
  );

  const addCustomSignoff = useCallback(
    (label: string) => {
      const trimmed = label.trim();
      if (!trimmed) return;
      markDirty();
      setSignoffs((prev) => (prev.includes(trimmed) ? prev : [...prev, trimmed]));
    },
    [markDirty],
  );

  const payloadFields = useMemo(
    () =>
      fields
        .filter((f) => f.label.trim())
        .map((f) => ({
          label: f.label.trim(),
          fieldType: f.fieldType,
          isRequired: f.isRequired,
          options: f.fieldType === FieldType.DROPDOWN ? f.options : [],
        })),
    [fields],
  );

  const submit = useCallback(
    async (status: "DRAFT" | "PUBLISHED") => {
      const step1Error = validateStep(1);
      const step2Error = validateStep(2);
      if (step1Error || step2Error) {
        toast.error(step1Error ?? step2Error);
        return;
      }

      setSaving(true);
      const result = await createFormFromSimpleWizardAction({
        formName: formName.trim(),
        description,
        department,
        filledBy,
        fields: payloadFields,
        signoffs,
        status,
      });
      setSaving(false);

      if (!result.success || !result.data) {
        toast.error(result.error ?? "Failed to create form");
        return;
      }

      setIsDirty(false);
      if (status === "PUBLISHED") {
        toast.success("Form published!");
        router.push("/forms");
      } else {
        toast.success("Draft saved — you can refine layout in the builder");
        router.push(`/forms/${result.data.formId}`);
      }
    },
    [description, department, filledBy, formName, payloadFields, router, signoffs, validateStep],
  );

  const saveAsDraft = useCallback(() => submit("DRAFT"), [submit]);
  const publishNow = useCallback(() => submit("PUBLISHED"), [submit]);

  return {
    currentStep,
    formName,
    setFormName: (v: string) => {
      markDirty();
      setFormName(v);
    },
    description,
    setDescription: (v: string) => {
      markDirty();
      setDescription(v);
    },
    department,
    setDepartment: (v: FormDepartment) => {
      markDirty();
      setDepartment(v);
    },
    filledBy,
    setFilledBy: (v: FilledBy) => {
      markDirty();
      setFilledBy(v);
    },
    fields,
    signoffs,
    saving,
    isDirty,
    nextStep,
    prevStep,
    goToStep,
    addField,
    removeField,
    updateField,
    moveFieldUp,
    moveFieldDown,
    addQuickField,
    addOption,
    removeOption,
    toggleSignoff,
    addCustomSignoff,
    saveAsDraft,
    publishNow,
  };
}
