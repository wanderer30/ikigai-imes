import type { DataStore } from "../data-store";
import { createId, nowIso } from "../ids";
import type { StoreDocument } from "../types";

type AnyRec = Record<string, unknown>;

const MODEL_KEYS = {
  role: "roles",
  user: "users",
  form: "forms",
  formVersion: "formVersions",
  formSection: "formSections",
  formField: "formFields",
  fieldOption: "fieldOptions",
  fieldValidationRule: "fieldValidationRules",
  formSubmission: "formSubmissions",
  submissionValue: "submissionValues",
  auditLog: "auditLogs",
} as const;

type ModelName = keyof typeof MODEL_KEYS;

function collection(doc: StoreDocument, model: ModelName): AnyRec[] {
  return doc[MODEL_KEYS[model]] as unknown as AnyRec[];
}

function matchesWhere(row: AnyRec, where: unknown): boolean {
  if (!where || typeof where !== "object") return true;
  const w = where as AnyRec;
  for (const [key, value] of Object.entries(w)) {
    if (key === "AND" && Array.isArray(value)) {
      if (!value.every((w) => matchesWhere(row, w as AnyRec))) return false;
      continue;
    }
    if (key === "OR" && Array.isArray(value)) {
      if (!value.some((w) => matchesWhere(row, w as AnyRec))) return false;
      continue;
    }
    if (key === "NOT") {
      if (matchesWhere(row, value as AnyRec)) return false;
      continue;
    }
    if (value !== null && typeof value === "object" && !Array.isArray(value)) {
      const ops = value as AnyRec;
      const cell = row[key];
      if ("equals" in ops && cell !== ops.equals) return false;
      if ("not" in ops) {
        if (typeof ops.not === "object" && ops.not && "equals" in (ops.not as AnyRec)) {
          if (cell === (ops.not as AnyRec).equals) return false;
        } else if (cell === ops.not) return false;
      }
      if ("in" in ops && Array.isArray(ops.in) && !ops.in.includes(cell)) return false;
      if ("notIn" in ops && Array.isArray(ops.notIn) && ops.notIn.includes(cell))
        return false;
      if ("contains" in ops) {
        if (typeof cell !== "string" || !cell.includes(String(ops.contains)))
          return false;
      }
      if ("gte" in ops && !(cell != null && (cell as any) >= (ops.gte as any)))
        return false;
      if ("lte" in ops && !(cell != null && (cell as any) <= (ops.lte as any)))
        return false;
      if ("gt" in ops && !(cell != null && (cell as any) > (ops.gt as any)))
        return false;
      if ("lt" in ops && !(cell != null && (cell as any) < (ops.lt as any)))
        return false;
      if ("not" in ops === false && "equals" in ops === false && "in" in ops === false) {
        // relation filter like { status: FormStatus.PUBLISHED } already handled
        // nested relation where: { publishedAt: { not: null } }
        if ("not" in ops && ops.not === null) {
          if (cell == null) return false;
        }
      }
      continue;
    }
    if (row[key] !== value) return false;
  }
  return true;
}

function applyOrderBy(rows: AnyRec[], orderBy: unknown): AnyRec[] {
  if (!orderBy) return rows;
  const orders = Array.isArray(orderBy) ? orderBy : [orderBy];
  return [...rows].sort((a, b) => {
    for (const ord of orders) {
      const [[field, dir]] = Object.entries(ord as AnyRec);
      const av = a[field];
      const bv = b[field];
      if (av === bv) continue;
      if (av == null) return 1;
      if (bv == null) return -1;
      const cmp = av < bv ? -1 : 1;
      return dir === "desc" ? -cmp : cmp;
    }
    return 0;
  });
}

function pickSelect(row: AnyRec, select: AnyRec | undefined): AnyRec {
  if (!select) return { ...row };
  const out: AnyRec = {};
  for (const [key, on] of Object.entries(select)) {
    if (!on || key.startsWith("_")) continue;
    if (typeof on === "object") continue; // relation handled in include path
    out[key] = row[key];
  }
  return out;
}

function parseDates(row: AnyRec): AnyRec {
  const out = { ...row };
  for (const [k, v] of Object.entries(out)) {
    if (
      typeof v === "string" &&
      /^\d{4}-\d{2}-\d{2}T/.test(v) &&
      (k.endsWith("At") || k === "publishedAt" || k === "createdAt" || k === "updatedAt")
    ) {
      out[k] = new Date(v);
    }
  }
  return out;
}

function createModelApi(
  getDoc: () => StoreDocument,
  setDoc: (d: StoreDocument) => void,
  persist?: () => Promise<void>,
) {
  function delegate(model: ModelName) {
    const relChildren: Partial<Record<ModelName, { field: string; model: ModelName }[]>> = {
      form: [
        { field: "versions", model: "formVersion" },
      ],
      formVersion: [
        { field: "sections", model: "formSection" },
        { field: "fields", model: "formField" },
        { field: "submissions", model: "formSubmission" },
      ],
      formField: [
        { field: "options", model: "fieldOption" },
        { field: "validationRules", model: "fieldValidationRule" },
      ],
      formSubmission: [{ field: "values", model: "submissionValue" }],
    };

    const parentLink: Partial<Record<ModelName, { fk: string; parent: ModelName }>> = {
      formVersion: { fk: "formId", parent: "form" },
      formSection: { fk: "formVersionId", parent: "formVersion" },
      formField: { fk: "formVersionId", parent: "formVersion" },
      fieldOption: { fk: "fieldId", parent: "formField" },
      fieldValidationRule: { fk: "fieldId", parent: "formField" },
      formSubmission: { fk: "formVersionId", parent: "formVersion" },
      submissionValue: { fk: "submissionId", parent: "formSubmission" },
      auditLog: { fk: "actorId", parent: "user" },
    };

    function hydrate(
      row: AnyRec,
      include?: unknown,
      select?: unknown,
    ): AnyRec {
      const includeObj = (include ?? undefined) as AnyRec | undefined;
      const selectObj = (select ?? undefined) as AnyRec | undefined;
      let base = parseDates(pickSelect(row, selectObj));
      if (selectObj) {
        // always keep id if selected relations need it
        for (const [k, v] of Object.entries(selectObj)) {
          if (v === true) base[k] = row[k];
        }
      }

      const inc = includeObj ?? (selectObj
        ? Object.fromEntries(
            Object.entries(selectObj).filter(([, v]) => typeof v === "object" && v !== null),
          )
        : undefined);

      if (!inc) return base;

      const doc = getDoc();

      // creator / updater / actor / form relations
      if (inc.creator) {
        const u = collection(doc, "user").find((x) => x.id === row.createdBy);
        const sel =
          typeof inc.creator === "object" && inc.creator && "select" in (inc.creator as AnyRec)
            ? ((inc.creator as AnyRec).select as AnyRec)
            : undefined;
        base.creator = u ? pickSelect(parseDates(u), sel) : null;
      }
      if (inc.updater) {
        const u = collection(doc, "user").find((x) => x.id === row.updatedBy);
        const sel =
          typeof inc.updater === "object" &&
          inc.updater &&
          "select" in (inc.updater as AnyRec)
            ? ((inc.updater as AnyRec).select as AnyRec)
            : undefined;
        base.updater = u ? pickSelect(parseDates(u), sel) : null;
      }
      if (inc.actor) {
        const u = collection(doc, "user").find((x) => x.id === row.actorId);
        base.actor = u ? parseDates(u) : null;
      }
      if (inc.form) {
        const f = collection(doc, "form").find((x) => x.id === row.formId);
        if (!f) {
          base.form = null;
        } else {
          const formCfg = inc.form as AnyRec;
          const formSel =
            typeof formCfg === "object" && formCfg && "select" in formCfg
              ? (formCfg.select as AnyRec)
              : undefined;
          const formInc =
            typeof formCfg === "object" && formCfg && "include" in formCfg
              ? (formCfg.include as AnyRec)
              : undefined;
          base.form = hydrate(f, formInc, formSel);
        }
      }
      if (inc.formVersion) {
        const v = collection(doc, "formVersion").find((x) => x.id === row.formVersionId);
        if (!v) {
          base.formVersion = null;
        } else {
          const versionCfg = inc.formVersion as AnyRec;
          const vSel =
            typeof versionCfg === "object" && versionCfg && "select" in versionCfg
              ? (versionCfg.select as AnyRec)
              : undefined;
          const vInc =
            typeof versionCfg === "object" && versionCfg && "include" in versionCfg
              ? (versionCfg.include as AnyRec)
              : undefined;
          base.formVersion = hydrate(v, vInc, vSel);
        }
      }
      if (inc.field) {
        const f = collection(doc, "formField").find((x) => x.id === row.fieldId);
        base.field = f ? parseDates(f) : null;
      }

      const children = relChildren[model] ?? [];
      for (const child of children) {
        if (!inc[child.field]) continue;
        const cfg = inc[child.field] as AnyRec | boolean;
        const whereExtra =
          typeof cfg === "object" && cfg && "where" in cfg
            ? (cfg.where as AnyRec)
            : undefined;
        const orderBy =
          typeof cfg === "object" && cfg && "orderBy" in cfg ? cfg.orderBy : undefined;
        const take =
          typeof cfg === "object" && cfg && "take" in cfg
            ? (cfg.take as number)
            : undefined;
        const childInclude =
          typeof cfg === "object" && cfg && "include" in cfg
            ? (cfg.include as AnyRec)
            : undefined;
        const childSelect =
          typeof cfg === "object" && cfg && "select" in cfg
            ? (cfg.select as AnyRec)
            : undefined;

        const fk =
          child.model === "formVersion"
            ? "formId"
            : child.model === "formSection" || child.model === "formField" || child.model === "formSubmission"
              ? "formVersionId"
              : child.model === "fieldOption" || child.model === "fieldValidationRule"
                ? "fieldId"
                : child.model === "submissionValue"
                  ? "submissionId"
                  : "id";

        let rows = collection(doc, child.model).filter(
          (r) => r[fk] === row.id && matchesWhere(r, whereExtra),
        );
        rows = applyOrderBy(rows, orderBy);
        if (take != null) rows = rows.slice(0, take);
        base[child.field] = rows.map((r) => hydrate(r, childInclude, childSelect));
      }

      if (inc._count || (selectObj && selectObj._count)) {
        const countCfg = (inc._count ?? selectObj?._count) as AnyRec;
        const selectCounts =
          typeof countCfg === "object" && countCfg && "select" in countCfg
            ? (countCfg.select as AnyRec)
            : countCfg;
        const counts: AnyRec = {};
        if (selectCounts && typeof selectCounts === "object") {
          for (const key of Object.keys(selectCounts)) {
            if (!selectCounts[key]) continue;
            const child = children.find((c) => c.field === key);
            if (!child) {
              counts[key] = 0;
              continue;
            }
            const fk =
              child.model === "formVersion"
                ? "formId"
                : child.model === "formSection" ||
                    child.model === "formField" ||
                    child.model === "formSubmission"
                  ? "formVersionId"
                  : child.model === "fieldOption" ||
                      child.model === "fieldValidationRule"
                    ? "fieldId"
                    : child.model === "submissionValue"
                      ? "submissionId"
                      : "id";
            counts[key] = collection(doc, child.model).filter((r) => r[fk] === row.id)
              .length;
          }
        }
        base._count = counts;
      }

      // user _count for delete checks
      if (model === "user" && (inc._count || selectObj?._count)) {
        const countCfg = (inc._count ?? selectObj?._count) as AnyRec;
        const selectCounts =
          typeof countCfg === "object" && countCfg && "select" in countCfg
            ? (countCfg.select as AnyRec)
            : {};
        const counts: AnyRec = { ...(base._count as AnyRec) };
        if (selectCounts.createdForms) {
          counts.createdForms = collection(doc, "form").filter(
            (f) => f.createdBy === row.id,
          ).length;
        }
        if (selectCounts.createdSubmissions) {
          counts.createdSubmissions = collection(doc, "formSubmission").filter(
            (s) => s.createdBy === row.id,
          ).length;
        }
        if (selectCounts.updatedSubmissions) {
          counts.updatedSubmissions = collection(doc, "formSubmission").filter(
            (s) => s.updatedBy === row.id,
          ).length;
        }
        base._count = counts;
      }

      return base;
    }

    async function findMany(args: AnyRec = {}): Promise<any[]> {
      const doc = getDoc();
      let rows = collection(doc, model).filter((r) => matchesWhere(r, args.where));
      rows = applyOrderBy(rows, args.orderBy);
      if (args.skip) rows = rows.slice(args.skip as number);
      if (args.take) rows = rows.slice(0, args.take as number);
      return rows.map((r) => hydrate(r, args.include, args.select));
    }

    async function findFirst(args: AnyRec = {}): Promise<any | null> {
      const rows = await findMany({ ...args, take: 1 });
      return rows[0] ?? null;
    }

    async function findUnique(args: AnyRec): Promise<any | null> {
      const where = args.where as AnyRec;
      const doc = getDoc();
      const row = collection(doc, model).find((r) => {
        if (where.id != null) return r.id === where.id;
        // compound / unique fields
        return Object.entries(where).every(([k, v]) => {
          if (v && typeof v === "object") return matchesWhere(r, { [k]: v });
          return r[k] === v;
        });
      });
      if (!row) return null;
      // also apply status filters etc from where beyond unique
      if (!matchesWhere(row, where)) return null;
      return hydrate(row, args.include, args.select);
    }

    async function count(args: AnyRec = {}) {
      const doc = getDoc();
      return collection(doc, model).filter((r) => matchesWhere(r, args.where)).length;
    }

    async function create(args: AnyRec): Promise<any> {
      const doc = structuredClone(getDoc());
      const data = { ...(args.data as AnyRec) };
      const ts = nowIso();
      const id = (data.id as string) ?? createId();
      const row: AnyRec = { id, createdAt: ts, updatedAt: ts };

      const nestedCreates: { model: ModelName; data: AnyRec }[] = [];

      for (const [key, value] of Object.entries(data)) {
        if (value && typeof value === "object" && "create" in (value as AnyRec)) {
          const createVal = (value as AnyRec).create;
          const childModel = (
            {
              versions: "formVersion",
              sections: "formSection",
              fields: "formField",
              options: "fieldOption",
              validationRules: "fieldValidationRule",
              values: "submissionValue",
              submissions: "formSubmission",
            } as Record<string, ModelName>
          )[key];
          if (childModel) {
            const items = Array.isArray(createVal) ? createVal : [createVal];
            for (const item of items) {
              nestedCreates.push({ model: childModel, data: item as AnyRec });
            }
            continue;
          }
        }
        row[key] = value;
      }

      collection(doc, model).push(row);

      const fkMap: Partial<Record<ModelName, string>> = {
        formVersion: "formId",
        formSection: "formVersionId",
        formField: "formVersionId",
        fieldOption: "fieldId",
        fieldValidationRule: "fieldId",
        formSubmission: "formVersionId",
        submissionValue: "submissionId",
      };

      for (const nested of nestedCreates) {
        const childId = createId();
        const childRow: AnyRec = {
          id: childId,
          createdAt: ts,
          updatedAt: ts,
          ...(fkMap[nested.model] ? { [fkMap[nested.model]!]: id } : {}),
        };
        const nestedNested: { model: ModelName; data: AnyRec; parentId: string }[] =
          [];
        for (const [k, v] of Object.entries(nested.data)) {
          if (v && typeof v === "object" && "create" in (v as AnyRec)) {
            const createVal = (v as AnyRec).create;
            const cm = (
              {
                options: "fieldOption",
                validationRules: "fieldValidationRule",
                values: "submissionValue",
                fields: "formField",
                sections: "formSection",
                versions: "formVersion",
              } as Record<string, ModelName>
            )[k];
            if (cm) {
              const items = Array.isArray(createVal) ? createVal : [createVal];
              for (const item of items) {
                nestedNested.push({
                  model: cm,
                  data: item as AnyRec,
                  parentId: childId,
                });
              }
              continue;
            }
          }
          childRow[k] = v;
        }
        collection(doc, nested.model).push(childRow);
        for (const nn of nestedNested) {
          const nnRow: AnyRec = {
            id: createId(),
            createdAt: ts,
            updatedAt: ts,
            ...(fkMap[nn.model] ? { [fkMap[nn.model]!]: nn.parentId } : {}),
          };
          for (const [k, v] of Object.entries(nn.data)) {
            nnRow[k] = v;
          }
          collection(doc, nn.model).push(nnRow);
        }
      }

      setDoc(doc);
      await persist?.();
      return hydrate(row, args.include, args.select);
    }

    async function update(args: AnyRec): Promise<any> {
      const doc = structuredClone(getDoc());
      const rows = collection(doc, model);
      const idx = rows.findIndex((r) => matchesWhere(r, args.where));
      if (idx < 0) throw new Error(`${model} not found`);
      const data = args.data as AnyRec;
      const updated = {
        ...rows[idx],
        ...data,
        updatedAt: nowIso(),
      };
      // strip nested write helpers if any
      for (const k of Object.keys(updated)) {
        if (
          updated[k] &&
          typeof updated[k] === "object" &&
          ("create" in (updated[k] as AnyRec) ||
            "deleteMany" in (updated[k] as AnyRec))
        ) {
          delete updated[k];
        }
      }
      rows[idx] = updated;
      setDoc(doc);
      await persist?.();
      return hydrate(updated, args.include, args.select);
    }

    async function upsert(args: AnyRec): Promise<any> {
      const where = args.where as AnyRec;
      // Support compound unique: { submissionId_fieldId: { submissionId, fieldId } }
      let flatWhere: AnyRec = where;
      for (const [key, value] of Object.entries(where)) {
        if (
          value &&
          typeof value === "object" &&
          !Array.isArray(value) &&
          key.includes("_")
        ) {
          flatWhere = value as AnyRec;
          break;
        }
      }
      const existing = collection(getDoc(), model).find((r) =>
        matchesWhere(r, flatWhere),
      );
      if (existing) {
        return update({
          where: { id: existing.id },
          data: args.update,
          include: args.include,
          select: args.select,
        });
      }
      return create({
        data: { ...flatWhere, ...(args.create as AnyRec) },
        include: args.include,
        select: args.select,
      });
    }

    async function deleteMany(args: AnyRec = {}) {
      const doc = structuredClone(getDoc());
      const rows = collection(doc, model);
      const keep = rows.filter((r) => !matchesWhere(r, args.where));
      const countDeleted = rows.length - keep.length;
      (doc as AnyRec)[MODEL_KEYS[model]] = keep;
      // cascade light: delete children of deleted form fields etc. handled by callers often
      setDoc(doc);
      await persist?.();
      return { count: countDeleted };
    }

    async function deleteFn(args: AnyRec) {
      const doc = structuredClone(getDoc());
      const rows = collection(doc, model);
      const idx = rows.findIndex((r) => matchesWhere(r, args.where));
      if (idx < 0) throw new Error(`${model} not found`);
      const [removed] = rows.splice(idx, 1);

      // cascade deletes for form
      if (model === "form") {
        const versionIds = collection(doc, "formVersion")
          .filter((v) => v.formId === removed.id)
          .map((v) => v.id as string);
        (doc as AnyRec).formVersions = collection(doc, "formVersion").filter(
          (v) => v.formId !== removed.id,
        );
        for (const vid of versionIds) {
          const fieldIds = collection(doc, "formField")
            .filter((f) => f.formVersionId === vid)
            .map((f) => f.id as string);
          (doc as AnyRec).formSections = collection(doc, "formSection").filter(
            (s) => s.formVersionId !== vid,
          );
          (doc as AnyRec).formFields = collection(doc, "formField").filter(
            (f) => f.formVersionId !== vid,
          );
          (doc as AnyRec).fieldOptions = collection(doc, "fieldOption").filter(
            (o) => !fieldIds.includes(o.fieldId as string),
          );
          (doc as AnyRec).fieldValidationRules = collection(
            doc,
            "fieldValidationRule",
          ).filter((o) => !fieldIds.includes(o.fieldId as string));
          const subIds = collection(doc, "formSubmission")
            .filter((s) => s.formVersionId === vid)
            .map((s) => s.id as string);
          (doc as AnyRec).formSubmissions = collection(doc, "formSubmission").filter(
            (s) => s.formVersionId !== vid,
          );
          (doc as AnyRec).submissionValues = collection(
            doc,
            "submissionValue",
          ).filter((v) => !subIds.includes(v.submissionId as string));
        }
      }
      if (model === "formSubmission") {
        (doc as AnyRec).submissionValues = collection(doc, "submissionValue").filter(
          (v) => v.submissionId !== removed.id,
        );
      }
      if (model === "user") {
        (doc as AnyRec).auditLogs = collection(doc, "auditLog").map((a) =>
          a.actorId === removed.id ? { ...a, actorId: null } : a,
        );
      }

      setDoc(doc);
      await persist?.();
      return parseDates(removed);
    }

    function applyGroupByOrderTake(results: AnyRec[], groupArgs: AnyRec): AnyRec[] {
      let ordered = results;
      if (groupArgs.orderBy) {
        const orderBy = groupArgs.orderBy as AnyRec;
        if ("_count" in orderBy && typeof orderBy._count === "object") {
          const countOrder = orderBy._count as AnyRec;
          const [[countField, countDir]] = Object.entries(countOrder);
          ordered = [...ordered].sort((a, b) => {
            const av = ((a._count as AnyRec)?.[countField] as number) ?? 0;
            const bv = ((b._count as AnyRec)?.[countField] as number) ?? 0;
            return countDir === "desc" ? bv - av : av - bv;
          });
        } else {
          ordered = applyOrderBy(ordered, orderBy);
        }
      }
      if (groupArgs.take != null) {
        ordered = ordered.slice(0, groupArgs.take as number);
      }
      return ordered;
    }

    async function groupBy(args: AnyRec): Promise<any[]> {
      const doc = getDoc();
      const rows = collection(doc, model).filter((r) => matchesWhere(r, args.where));
      const by = args.by as string[];
      const map = new Map<string, { row: AnyRec; count: number }>();
      for (const row of rows) {
        const key = by.map((b) => String(row[b])).join("\0");
        const existing = map.get(key);
        if (existing) existing.count += 1;
        else {
          const group: AnyRec = {};
          for (const b of by) group[b] = row[b];
          map.set(key, { row: group, count: 1 });
        }
      }
      return applyGroupByOrderTake(
        [...map.values()].map(({ row, count }) => {
          const countCfg = args._count as AnyRec | undefined;
          return {
            ...row,
            _count: countCfg?._all || countCfg?.all
              ? { _all: count }
              : countCfg
                ? Object.fromEntries(
                    Object.keys(countCfg).map((k) => [
                      k === "_all" ? "_all" : k,
                      count,
                    ]),
                  )
                : { _all: count },
          };
        }),
        args,
      );
    }

    return {
      findMany,
      findFirst,
      findUnique,
      create,
      update,
      upsert,
      delete: deleteFn,
      deleteMany,
      count,
      groupBy,
    };
  }

  return {
    role: delegate("role"),
    user: delegate("user"),
    form: delegate("form"),
    formVersion: delegate("formVersion"),
    formSection: delegate("formSection"),
    formField: delegate("formField"),
    fieldOption: delegate("fieldOption"),
    fieldValidationRule: delegate("fieldValidationRule"),
    formSubmission: delegate("formSubmission"),
    submissionValue: delegate("submissionValue"),
    auditLog: delegate("auditLog"),
  };
}

/**
 * Prisma-like client backed by a cookie DataStore document.
 * Enough of the Prisma API surface for existing app services/actions.
 */
export async function createCookieDb(store: Extract<DataStore, { kind: "cookie" }>) {
  let doc = await store.load();
  let dirty = false;

  const getDoc = () => doc;
  const setDoc = (d: StoreDocument) => {
    doc = d;
    dirty = true;
  };

  async function flush() {
    if (!dirty) return;
    await store.save(doc);
    dirty = false;
  }

  // During transactions, defer cookie writes until commit.
  let inTx = false;
  const persist = async () => {
    if (!inTx) await flush();
  };

  const api = createModelApi(getDoc, setDoc, persist);

  return {
    ...api,
    async $transaction<T>(fn: (tx: typeof api) => Promise<T>): Promise<T> {
      inTx = true;
      try {
        const result = await fn(api);
        await flush();
        return result;
      } finally {
        inTx = false;
      }
    },
    async $flush() {
      await flush();
    },
  };
}

export type CookieDb = Awaited<ReturnType<typeof createCookieDb>>;
