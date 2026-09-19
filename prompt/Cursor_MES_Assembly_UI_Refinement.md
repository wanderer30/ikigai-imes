# Cursor Prompt — MES Assembly UI Refinement

The ACTIVE / ARCHIVED production-day architecture is already implemented. This task is mainly UI/UX refinement.

Before changing anything:
- Analyze the existing repo and current Assembly implementation.
- Reuse existing components/styles.
- Do not assume behavior; inspect the actual code first.
- Do not redesign the physical Production Management Board.

## Goals

### 1. Replace old form-status wording
For the Management Board, remove wording such as:
- "Submitted this session"
- "Unsaved draft"

Use:
- "Board status: Saved"
- "Board status: Unsaved changes"
- "Board status: Saving..."
- "Board status: Saved · [time]"

Do not change review statuses of other forms unless necessary.

### 2. Simplify Current Production Day banner
Keep the current production date and 06:00 AM–05:59 AM window.
Remove internal details such as `key 2026-09-17`.
Optionally show `● Active`.
Do not change the existing 06:00 production-day logic.

### 3. Simplify the instruction banner
Use something like:
"This is today's active Production Management Board. Save your changes anytime. Production counts from the line are updated automatically."

Do not expose API/database/lifecycle terminology to operators.

### 4. Add production-counter status above the form
Add a small status area above the Management Board.

Example:
`● Production Counter: Connected`
`Last update: 09:42:17`

If there is no reliable heartbeat, do NOT falsely claim "Connected". Instead show the latest successful count/event information.

Use existing backend/device information where available. Do not create unnecessary database structures just for this UI.

### 5. Automatic Actual Qty refresh
When Raspberry Pi sends a successful count, the open Assembly page must eventually show the updated Actual Qty without manual browser refresh.

Use the simplest reliable mechanism compatible with the project (polling/periodic refresh or existing realtime mechanism). Do not introduce WebSockets/SSE unless clearly necessary.

### 6. Change Save wording
For the Management Board use `Save Changes`, with appropriate states such as:
- Save Changes
- Saving...
- Saved

Saving must update the existing ACTIVE Management Board and must NOT create a new submission.

### 7. Preserve the physical Production Management Board
This is critical.

Do NOT redesign or restructure the form.

Keep the familiar fields and structure:
- Date, Line No., Cycle Time
- Process, Part Name, Target Efficiency
- Technician, Part No., Target Defect
- Worker names
- Production Output Monitor
- Shift, Production Time, Plan, Actual, Differences
- Defective Qty
- Reason for Delay / Advance
- Hot Melt Check / Refill
- Totals
- End Shift Notes
- Approved By

Do not change column order, field names, or overall physical-document appearance.

The form must remain familiar and printable.

### 8. Keep Actual Qty visually familiar
Do not add large Pi labels/badges inside every Actual Qty cell.
A subtle tooltip/info indicator is acceptable:
"Actual quantity may be updated automatically by the production counter."

### 9. Printing
Ensure the new UI elements do not interfere with printing the physical Management Board.
Counter status and surrounding UI should not unnecessarily appear in the printed document.

### 10. Current date
Keep the Management Board date locked to the current production day.
Historical dates must be accessed through Records.
Do not change production-day logic.

### 11. Defect Loss / PCR
Keep them as companion forms.
Do not redesign them or force them into the ACTIVE/ARCHIVED Management Board lifecycle.

### 12. Preserve data integrity
Keep the existing architecture:

Raspberry Pi → Production Count API → ACTIVE Management Board → Actual Qty

Manual operator edits → ACTIVE Management Board → Actual Qty

Keep existing event-id idempotency and stale-save/concurrency protection.

If Pi changes Actual Qty while an operator has an old version open, the operator must not silently overwrite the newer value.

### 13. Testing
Verify:
1. Assembly opens today's ACTIVE board.
2. No "Submitted this session" wording remains for the Management Board.
3. Manual edits show Unsaved changes and Save Changes works.
4. Pi/simulator increments Actual Qty.
5. Actual Qty refreshes automatically without browser refresh.
6. Duplicate Pi event does not double-increment.
7. Stale operator save cannot overwrite a newer Pi update.
8. Production-day rollover still archives the previous board and loads the new ACTIVE board.
9. Historical boards remain accessible through Records.
10. Printing remains correct.

## Constraints

- Analyze first.
- Reuse existing implementation.
- No new Completed entity.
- No duplicate API/database structures.
- No unrelated redesign.
- No change to the physical form.
- No change to production-day business logic.
- No change to Raspberry Pi counting semantics.

## Final response

After implementation, report briefly:
1. Files changed
2. UI changes
3. Existing functionality preserved
4. How automatic Actual Qty refresh works
5. Tests executed/results
6. Remaining limitations

Core principle:

**CHANGE THE WORKFLOW AROUND THE FORM, NOT THE FORM ITSELF.**
