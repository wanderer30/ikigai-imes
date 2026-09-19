# Production-day lifecycle — migration & rollback

## Forward (Phase 1)

1. Apply Prisma migration `20260916110000_add_submission_lifecycle`:
   - `FormSubmission.productionDayKey` (nullable)
   - `FormSubmission.lifecycleStatus` (`ACTIVE` | `ARCHIVED`, nullable)
   - `FormSubmission.productionLineKey` (nullable; reserved for multi-line; mirrors `Device.lineCode`)
2. Run backfill: `pnpm --filter @mes/local seed:lifecycle-backfill`
   - Sets `productionDayKey` from Date field / createdAt window for Management Board rows
   - Per `(createdBy, productionDayKey, productionLineKey)` keeps **latest** as canonical
   - Current production day → `ACTIVE`; all other MB rows → `ARCHIVED`
   - **Never deletes** submissions or `ProductionCountEvent`s
   - **Never changes** review `status` (PENDING/DONE/…)

## Rollback

1. Stop writing lifecycle fields (deploy previous app build).
2. Optional DB rollback: drop the three columns / recreate table without them (SQLite recreate migration inverse).
3. Historical `FormSubmission` / `SubmissionValue` / events remain; only metadata columns are removed.

## Safety

- Review workflow and lifecycle stay independent.
- Pi and Assembly must call `ensureActiveManagementBoard` after deploy so ACTIVE exists even if backfill ran before 06:00 rollover.
