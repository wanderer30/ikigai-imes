# Cursor AI — MES Production Counter & Raspberry Pi API Integration

You are working on an existing MES project/repository.

## IMPORTANT

Before making ANY code changes, thoroughly analyze the existing repository and understand the current architecture.

Do not assume the framework, database structure, authentication, routing, dashboard architecture, or deployment configuration.

This is an existing working MES application. Preserve existing functionality and make the smallest clean changes necessary.

---

# OBJECTIVE

We need to extend the existing MES so that a Raspberry Pi edge device can continuously send finished-product counts through an API.

Another developer/person is responsible for the Raspberry Pi hardware and Raspberry Pi software.

YOUR RESPONSIBILITY IS ONLY THE MES/SERVER SIDE, INCLUDING:

1. Analyze the existing project
2. Adjust the existing production dashboard
3. Create/adjust the API for Raspberry Pi production counts
4. Provide configuration required for Raspberry Pi devices to communicate with the MES
5. Make the MES discoverable/accesssible through a hostname on the local network instead of requiring users/devices to know the server IP address
6. Create a local simulator script/batch file that behaves like a Raspberry Pi and sends production counts to the API

Do NOT build the Raspberry Pi GPIO/sensor software.
Do NOT modify hardware-related code.

---

# PHASE 1 — ANALYZE FIRST

Before changing anything, inspect the entire relevant codebase.

Identify and document:

## Application

- Framework and version
- Runtime
- How the application starts
- Server/listening configuration
- Existing environment variables
- Existing API routes
- Existing authentication/authorization
- Existing middleware
- Existing error handling

## Database

- Database technology
- Prisma/schema structure if applicable
- Existing production-related models
- Existing planned quantity fields
- Existing completed quantity fields
- Existing defect/quality fields
- Existing relationships between production/order/batch/product models

## Dashboard

Identify:

- Existing production dashboard
- Existing production count display
- Existing planned quantity display
- Existing defect display
- Existing components that can be reused
- Existing API/data-fetching mechanism
- Whether the dashboard uses polling, WebSockets, SSE, or another mechanism

## Networking

Identify:

- What host/interface the MES currently binds to
- Current port
- Whether it already accepts LAN connections
- Existing hostname configuration
- Whether any Docker/network configuration affects LAN access

## Existing production workflow

Understand how the current application represents:

- Production order
- Work order
- Batch
- Product
- Planned quantity
- Completed quantity
- Defects

IMPORTANT:

Do not create duplicate concepts if equivalent models already exist.

After analysis, provide a concise implementation plan before making major changes.

---

# PHASE 2 — PRODUCTION DASHBOARD

The client wants a simple production dashboard showing the current:

1. Production Count / Completed
2. Planned
3. Defect

The dashboard should be based on the existing MES data model.

Example:

```text
--------------------------------
PRODUCTION STATUS

Completed     735
Planned      1000
Defect         12

Progress      73.5%
--------------------------------
```

Do NOT unnecessarily redesign the entire dashboard.

Reuse the existing UI components, styling, layout, data-fetching patterns, and design system where possible.

The production count received from Raspberry Pi must ultimately update the Completed quantity displayed by the dashboard.

If the existing system already has a concept for production output/completed quantity, extend it rather than creating a parallel count system.

If there is already a defect/quality system, reuse it.

---

# PHASE 3 — RASPBERRY PI PRODUCTION COUNT API

Create a dedicated API endpoint for Raspberry Pi production count events.

Use the project's existing API conventions.

Conceptually:

```text
POST /api/devices/production-count
```

The exact route may differ if the existing architecture has a better convention.

The Raspberry Pi should be able to send a request such as:

```json
{
  "deviceCode": "PI-LINE-01",
  "quantity": 1,
  "eventId": "PI-LINE-01-000001",
  "timestamp": "2026-09-16T05:00:00.000Z"
}
```

The API should:

1. Authenticate the device
2. Validate the request
3. Identify the Raspberry Pi/device
4. Determine the appropriate production context using the existing MES data model
5. Record the production count
6. Return a success response
7. Prevent duplicate counting if the same event is sent more than once

Example success:

```json
{
  "success": true,
  "eventId": "PI-LINE-01-000001",
  "acceptedQuantity": 1
}
```

Example duplicate:

```json
{
  "success": true,
  "duplicate": true,
  "eventId": "PI-LINE-01-000001"
}
```

The exact response format should follow the existing API conventions.

---

# IMPORTANT: IDEMPOTENCY

Production counting must be accurate.

A Raspberry Pi may retry an API request if the network temporarily fails.

Therefore, the same event must NOT be counted twice.

Use a unique event identifier such as:

```text
deviceCode + eventId
```

or an equivalent unique database constraint.

Example:

First request:

```text
eventId = PI-LINE-01-000001
```

→ count +1

Same request sent again:

```text
eventId = PI-LINE-01-000001
```

→ do NOT count another +1

This is a mandatory requirement.

---

# DEVICE CONFIGURATION

Create whatever server-side configuration is necessary for Raspberry Pi devices.

The Raspberry Pi developer should not need to modify MES source code to connect a device.

Provide a clear configuration approach.

At minimum, support:

- deviceCode
- device authentication credential/token
- associated production line/process if needed by the existing data model
- MES server hostname/URL configuration

Do NOT expose device credentials in normal user authentication.

If the existing application already has authentication infrastructure, evaluate whether it can safely be reused. Otherwise implement a dedicated device authentication mechanism appropriate for local production devices.

Do not hard-code device credentials.

---

# DEVICE MODEL

If the existing system has no device concept, introduce a minimal device model.

Potential fields:

```text
Device
- id
- deviceCode
- name
- location/line if applicable
- token or secure credential representation
- active/enabled
- lastSeen
- createdAt
- updatedAt
```

Do not blindly use this exact schema.

First inspect the existing database and adapt the design to it.

---

# PRODUCTION EVENT / COUNT MODEL

If the existing application does not already have an appropriate production event/history model, introduce a minimal auditable event model.

Conceptually:

```text
ProductionCountEvent
- id
- eventId
- deviceId
- production context/order/batch ID
- quantity
- timestamp
- createdAt
```

Again, reuse existing models where possible.

The system should be able to determine:

- Which device sent the count
- When it was sent
- How many units were reported
- Which production context it affected
- Whether it was already processed

---

# PHASE 4 — MES HOSTNAME DISCOVERY

The MES must be accessible from other devices on the same local network using a hostname instead of requiring the user to know the laptop/server IP address.

Current concept:

```text
http://192.168.x.x:<port>
```

Desired concept:

```text
http://<mes-hostname>:<port>
```

For example:

```text
http://mes-server.local:3000
```

IMPORTANT:

First inspect the current project and runtime environment.

Determine the appropriate approach for the actual environment.

Possible technologies may include:

- mDNS / Bonjour / Avahi
- `.local` hostname
- operating-system hostname
- existing network discovery mechanisms

Do NOT assume that changing the Next.js hostname configuration alone creates DNS discovery.

The objective is:

1. MES server starts
2. MES becomes reachable on the local network
3. Other devices connected to the same LAN/Wi-Fi can discover/access the MES using a hostname
4. The Raspberry Pi developer can configure the Pi to communicate using that hostname rather than a hardcoded IP

The solution should continue working when the laptop receives a different DHCP IP on another local network.

Example:

Demo Network A:

```text
Laptop IP = 192.168.1.10
```

Device accesses:

```text
http://mes-server.local:3000
```

Demo Network B:

```text
Laptop IP = 192.168.50.20
```

Device still accesses:

```text
http://mes-server.local:3000
```

Do not assume the hostname will work automatically across every router/environment.

Document any OS/network prerequisites clearly.

If this cannot be implemented purely inside the Next.js application, separate the application changes from the required OS/network configuration and provide the exact setup instructions.

---

# PHASE 5 — RASPBERRY PI SIMULATOR

Create a simulator that can run on the MES development laptop/PC.

The simulator should behave like a Raspberry Pi device communicating with the MES API.

Prefer the language/runtime that best fits the existing repository, unless there is a strong reason to use another language.

The simulator must support:

- MES server URL
- deviceCode
- device token/credential
- number of counts to send
- interval between counts
- optional event ID generation
- optional continuous mode

Example usage concept:

```text
simulate 10 products
```

Simulator sends:

```text
+1
+1
+1
...
+1
```

to the MES API.

The dashboard should eventually show:

```text
Planned: 100
Completed: 10
Defect: 0
```

Also support a continuous simulation mode, for example:

```text
every 1 second:
send +1
```

This is for testing the production dashboard without needing the actual Raspberry Pi.

---

# SIMULATOR REQUIREMENTS

The simulator should:

1. Generate unique event IDs
2. Send valid API requests
3. Display API responses
4. Display success/failure
5. Allow configurable server URL
6. Allow configurable deviceCode
7. Allow configurable authentication token
8. Allow configurable quantity
9. Allow configurable interval

Example configuration:

```text
MES_URL=http://mes-server.local:3000
DEVICE_CODE=PI-LINE-01
DEVICE_TOKEN=...
INTERVAL_MS=1000
```

Do NOT hard-code the development laptop's IP address.

---

# BATCH/SCRIPT

Create a convenient script for Windows development/demo use.

For example:

```text
simulate-production.bat
```

It should make it easy for a developer to run something like:

```text
simulate-production.bat 100 1
```

meaning:

```text
100 units
1 second interval
```

The exact command-line interface can be designed based on the existing project.

Also provide a continuous mode if practical.

The script should clearly display:

- MES URL
- Device
- Count being sent
- Response
- Current simulator status

---

# PHASE 6 — TESTING

Add appropriate tests for the new API and production counting functionality.

At minimum test:

1. Valid production count
2. Invalid authentication
3. Unknown device
4. Invalid payload
5. Quantity validation
6. Duplicate event
7. Multiple sequential events
8. Dashboard completed quantity updates
9. Production count associated with correct production context

If the existing project has an established testing framework, use it.

Do not introduce a completely new testing framework unnecessarily.

---

# IMPORTANT BUSINESS RULE

The Raspberry Pi is an EDGE DEVICE.

It detects physical products and reports counts.

It should NOT contain MES business logic.

The MES remains responsible for:

- Production plans
- Planned quantities
- Completed quantities
- Defects
- Production orders/batches
- Production records
- Event history
- Validation
- Duplicate prevention

The Raspberry Pi should essentially communicate:

> "Device PI-LINE-01 detected one finished product."

The MES decides how that affects the current production record.

---

# DO NOT OVERENGINEER

This is initially intended for a local-network MES deployment.

Do not introduce:

- Cloud infrastructure
- MQTT
- Kubernetes
- External IoT platforms
- Message brokers

unless the existing project already uses them or there is a compelling architectural reason.

The initial communication should be:

```text
Raspberry Pi
→ HTTP/HTTPS API
→ MES
→ Existing database
→ Existing dashboard
```

The system should work without internet access as long as the Raspberry Pi and MES server are reachable on the same local network.

---

# SECURITY

Even though this is a local-network application:

- Do not expose database credentials to the Raspberry Pi
- Do not allow direct database access from the Pi
- Do not use normal MES administrator credentials on the Pi
- Validate all device requests
- Keep device credentials configurable
- Avoid logging full authentication tokens
- Validate quantity values
- Prevent duplicate events

---

# FINAL DELIVERABLES

After implementation, provide:

1. Summary of the existing architecture discovered
2. Files changed
3. Database/schema changes
4. API endpoint(s)
5. Device configuration method
6. Raspberry Pi integration instructions
7. MES hostname/local-network discovery setup
8. Simulator usage
9. Windows batch/script usage
10. Testing performed
11. Any assumptions
12. Any OS/network configuration required outside the application

---

# IMPORTANT WORKFLOW

## FIRST

Analyze the repository and report your findings and proposed implementation.

Do NOT immediately modify code.

## SECOND

After the analysis, implement the changes incrementally.

## THIRD

Run the existing:

- tests
- build
- lint
- type checks

where available.

## FOURTH

Test the simulator against the API.

## FIFTH

Verify that simulated counts appear correctly in the existing dashboard.

Do not remove or break existing MES functionality.
