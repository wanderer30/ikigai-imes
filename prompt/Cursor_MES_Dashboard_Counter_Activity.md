# Cursor Prompt — Dashboard: Separate Production Counter Activity from Form Updates

Analyze the existing dashboard implementation first. Do not change the underlying production-count API, database, Actual Qty logic, or ACTIVE/ARCHIVED architecture.

## Goal

The current "Recent Activity" combines Raspberry Pi production-count events and user/form updates in one list.

Separate these into distinct dashboard sections so the client can immediately verify that Raspberry Pi production data is being received.

## 1. Production Counter Status

Add a section near the top of the dashboard:

**PRODUCTION COUNTERS**

Show each configured production counter/device with:

- Device / line name
- Current Actual Qty if available
- Most recent successful production-count event time
- Clear status based ONLY on data the backend can actually verify

Do NOT display "Connected" unless there is a real heartbeat/connection mechanism.

For the current implementation, prefer wording such as:

- "Receiving Data"
- "Last data received: 10:13:42 AM"

Do not falsely claim that a device is connected.

## 2. Recent Counter Activity

Create a dedicated section:

**RECENT COUNTER ACTIVITY**

Only show Raspberry Pi/device production-count events here.

Example:

10:13:42 AM  
PI-LINE-01  
+1 Production Count

10:13:39 AM  
PI-LINE-01  
+1 Production Count

Keep the list concise and readable.

Use the existing event/audit data. Do not create a duplicate event system.

## 3. Recent Form Updates

Create a separate section:

**RECENT FORM UPDATES**

Show user/manual/form-related activity here.

Examples:

System Administrator  
Updated Production Management Board

Operator  
Updated Defective Quantity

Manager  
Approved Production Management Board

Do not include Raspberry Pi production-count events in this list.

## 4. Preserve Existing Dashboard Metrics

Keep:

- Planned Quantity
- Actual Quantity
- Defective Quantity

The Actual Quantity must continue to come from the existing production-day calculation.

Do not create a separate Completed Quantity.

## 5. Current Raspberry Pi Implementation

The existing Raspberry Pi integration currently provides successful production-count events and last-seen information.

Use the existing implementation.

Do not add a heartbeat or new backend architecture just for this UI task.

If no reliable connection state exists, display the most recent successful event instead of claiming "Connected."

## 6. Visual Design

Match the existing IKIGAI MES dashboard:

- Existing dark theme
- Existing cards
- Existing typography
- Existing spacing
- Existing status indicators

Do not make the dashboard look like a completely different application.

The client should immediately understand:

1. How many products have been counted.
2. Whether production-count data is currently being received.
3. When the last count was received.
4. Which updates came from Raspberry Pi.
5. Which updates came from users/forms.

## 7. Important Constraints

Do not modify:

- Production Management Board layout
- Raspberry Pi API
- Actual Qty calculation
- Event idempotency
- ACTIVE/ARCHIVED workflow
- Production-day calculation
- Existing database schema unless absolutely necessary

Reuse existing data sources.

## 8. Recommended Layout

Prefer a dashboard structure similar to:

### Top Metrics

Planned Quantity | Actual Quantity | Defective Quantity

### Production Counters

PI-LINE-01  
● Receiving Data  
Actual: 10  
Last data received: 10:13:42 AM

### Recent Counter Activity

10:13:42 AM — PI-LINE-01 — +1 Production Count  
10:13:39 AM — PI-LINE-01 — +1 Production Count

### Recent Form Updates

10:13:20 AM — System Administrator — Updated Production Management Board  
10:05:12 AM — Operator — Updated Defective Quantity

The exact visual implementation should follow the existing dashboard design rather than copying this layout literally.

## 9. Testing

After implementation verify:

- Raspberry Pi events appear ONLY under Recent Counter Activity.
- User/form changes appear ONLY under Recent Form Updates.
- Actual Quantity remains correct.
- Last successful Pi event time updates correctly.
- No false "Connected" status is shown.
- Existing dashboard functionality continues working.
- Multiple production counters/devices can be displayed correctly if the existing data model supports them.

## 10. Implementation Process

Before making changes:

1. Inspect the current dashboard components.
2. Identify the existing data sources for dashboard metrics and Recent Activity.
3. Identify how Raspberry Pi production-count events are currently represented.
4. Identify how user/form audit activity is currently represented.
5. Reuse those existing data sources where possible.
6. Do not create duplicate data structures just to support the new lists.

After implementation, briefly report:

1. Files changed
2. UI changes made
3. Existing functionality preserved
4. Data sources used for each section
5. Tests performed and results
6. Any remaining limitations

Core principle:

**Make it immediately obvious to the client that Raspberry Pi production data is being received, without changing the underlying MES production-count architecture.**
