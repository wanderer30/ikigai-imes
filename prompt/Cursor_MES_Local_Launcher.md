We need to prepare the MES for a client demo by Wednesday.

IMPORTANT CONTEXT:

We are temporarily PAUSING the standalone client-package/mDNS debugging.

The standalone package currently has a separate mDNS runtime issue:
TypeError: (void 0) is not a function

DO NOT FIX THAT ISSUE NOW.

For the Wednesday demo, we will use the EXISTING LOCAL MES DEVELOPMENT ENVIRONMENT because it is already working correctly with the Raspberry Pi.

The goal of this task is ONLY to create a simple, reliable, ONE-CLICK LOCAL DEMO LAUNCHER.

==================================================
DEMO ENVIRONMENT
==================================================

The existing local environment consists of:

- Next.js MES application
- Existing Docker/MySQL database
- Existing Prisma configuration
- Existing local development scripts
- Raspberry Pi connecting through the existing mDNS implementation
- MES PC and Raspberry Pi on the same LAN
- Existing Dashboard live polling
- Existing Assembly live polling
- Existing production-count API
- Existing device authentication
- Existing forms/Management Board data

The current local environment is already working.

DO NOT redesign or replace any of these.

==================================================
IMPORTANT: DO NOT MODIFY THESE
==================================================

Do NOT modify:

- Raspberry Pi code
- relaylog.py
- Raspberry Pi discovery logic
- device token handling
- production-count API
- database schema
- Prisma models
- Dashboard polling
- Assembly polling
- Management Board behavior
- mDNS implementation
- /api/devices/identify
- authentication
- existing MES functionality
- standalone client-package mDNS fix
- client package build process
- client package launcher
- old/new client package generation

Do NOT generate a client package.

Do NOT use MES_URL as a workaround.

Do NOT create a separate demo version of the MES application.

We want to launch the EXISTING LOCAL MES environment.

==================================================
FIRST: INSPECT THE CURRENT PROJECT
==================================================

Before implementing anything, inspect the repository and determine:

1. How the local MES is currently started.
2. Which package.json scripts are used.
3. How Docker/MySQL is currently started.
4. Which docker-compose file/configuration is used.
5. Whether Docker/MySQL is already automatically started by an existing script.
6. How Prisma/database readiness is currently handled.
7. Whether there is an existing MES health/readiness endpoint.
8. How the existing local mDNS advertisement starts.
9. How to determine the active LAN IPv4 address.
10. Whether there are already existing scripts that can be reused.

DO NOT invent new commands if the project already has an established startup command.

First report your findings and proposed launcher flow before making changes.

==================================================
ONE-CLICK DEMO LAUNCHER
==================================================

Create ONE launcher only.

Do NOT create separate START and STOP .bat files.

The desired operator experience is:

    Double-click MES Demo Launcher
             ↓
       Start everything
             ↓
        Demo running
             ↓
       Use the browser
             ↓
       Close launcher
             ↓
      Gracefully stop what
       the launcher started

The demo operator is NOT familiar with:

- Docker
- Node.js
- pnpm
- Prisma
- command line
- Cursor/VS Code
- Task Manager

They should not need to interact with any of these.

==================================================
STARTUP BEHAVIOR
==================================================

When the launcher is opened:

1. Check whether Docker Desktop is running.

2. If Docker Desktop is NOT running:
   - Start Docker Desktop if possible.
   - Wait until Docker is actually ready.
   - If Docker cannot be started, show a clear error and stop.

3. Check the existing MySQL Docker service/container.

4. If MySQL is already running:
   - Use it.
   - Do NOT restart it.

5. If MySQL is not running:
   - Start it using the project's existing Docker configuration.
   - Do NOT create a new database setup.
   - Do NOT delete/reset data.
   - Wait until MySQL is actually ready.

6. Start the EXISTING local MES application using the project's existing development/start command.

7. Wait until MES is actually ready to accept HTTP requests.

8. Verify the existing MES identity/health endpoint if appropriate.

9. Determine the active LAN IPv4 address automatically.

IMPORTANT:
Do NOT hardcode:
    192.168.254.106

The demo PC may have a different LAN IP.

10. Open the MES in the default browser using the appropriate local/LAN address.

11. Keep the launcher window open while the demo is running.

==================================================
LAUNCHER STATUS UI
==================================================

Keep the launcher window simple and readable.

For example:

============================================
          IKIGAI MES DEMO
============================================

Docker:       READY
Database:     READY
MES:          READY
mDNS:         READY

LAN Address:
http://<LAN-IP>:3000

Raspberry Pi:
_ikigai-mes._tcp

--------------------------------------------

MES Demo is running.

Use the MES in the browser.

When the demo is finished,
CLOSE THIS WINDOW to stop the demo.

============================================

The exact formatting can be improved, but it should be understandable by a non-technical person.

Do not require them to read logs to know whether the demo is ready.

==================================================
IMPORTANT: PROCESS OWNERSHIP
==================================================

The launcher MUST track what it started.

This is critical.

Example:

Docker Desktop already running before launcher:
    → launcher does NOT own it
    → launcher must NOT close it

MySQL already running before launcher:
    → launcher does NOT own it
    → launcher must NOT stop it

MES started by launcher:
    → launcher owns it
    → launcher stops it when launcher closes

MySQL started by launcher:
    → launcher owns it
    → launcher stops it when launcher closes

Docker Desktop started by launcher:
    → launcher may close it ONLY if this is reliable and safe
    → otherwise leave Docker Desktop running
    → do not risk affecting unrelated Docker workloads

Do NOT blindly kill processes such as:

    node.exe
    docker.exe
    Docker Desktop

because unrelated applications may be using them.

Track the exact processes/services/containers started by this launcher.

==================================================
SHUTDOWN BEHAVIOR
==================================================

This is very important.

There must be only ONE launcher.

When the operator closes the launcher window:

1. Detect the launcher shutdown.

2. Gracefully stop the MES process that THIS launcher started.

3. Stop the MySQL Docker container ONLY if THIS launcher started that container.

4. Do NOT stop MySQL if it was already running before the launcher started.

5. Do NOT stop unrelated Docker containers.

6. Do NOT stop unrelated Node processes.

7. Do NOT delete the database.

8. Do NOT delete Docker volumes.

9. Do NOT reset demo data.

10. Clean up any temporary PID/state files created by the launcher.

11. Leave the computer in essentially the same state it was in before the demo launcher started.

The shutdown should happen automatically when the launcher is closed.

The operator should NOT need to run another command.

==================================================
RELIABILITY
==================================================

Handle these cases gracefully:

- Docker Desktop already running
- Docker Desktop not running
- MySQL already running
- MySQL stopped
- MES already running
- MES not running
- Start button/launcher opened twice
- MES takes several seconds to start
- MySQL takes several seconds to start
- MES crashes
- launcher is closed before startup completes
- launcher is closed while the demo is running
- user closes the browser
- user accidentally launches the launcher twice

If MES is already running and healthy, do not start a duplicate MES server.

If the launcher is started twice, do not create duplicate MES processes or duplicate database containers.

==================================================
DOCKER SAFETY
==================================================

Do NOT use destructive commands such as:

    docker compose down -v
    docker volume rm
    docker system prune

Do not reset the database.

Do not delete existing demo data.

Use the existing Docker configuration.

If the existing project uses a specific compose command, reuse it.

==================================================
MDSN
==================================================

The existing local mDNS implementation already works.

Do NOT modify it.

The launcher simply needs to start the normal local MES process so that the existing mDNS startup happens naturally.

The expected service remains:

    _ikigai-mes._tcp.local.

The Raspberry Pi should continue discovering the MES automatically.

Do NOT hardcode the MES URL into the Pi.

==================================================
LAN IP
==================================================

Determine the active LAN IPv4 automatically.

Do not assume:

    192.168.254.106

The launcher should display something like:

    LAN Address:
    http://192.168.254.106:3000

or whatever the PC's current LAN IP actually is.

Prefer the existing project/network utility if one already exists.

==================================================
IMPLEMENTATION
==================================================

Prefer the simplest reliable Windows solution.

A .bat/.cmd launcher with a PowerShell helper is acceptable if needed.

An executable launcher is also acceptable if the project already has a suitable mechanism.

Do NOT introduce unnecessary dependencies.

Do NOT modify the MES application architecture just to implement this launcher.

The launcher should live somewhere appropriate in the repository and be easy to copy/use for the demo.

Make the launcher clearly named, for example:

    MES Demo Launcher

or:

    START MES DEMO.bat

There must still be ONLY ONE launcher.

Closing its window is the shutdown action.

==================================================
TESTING
==================================================

After implementation:

1. Test starting the launcher.
2. Confirm Docker/MySQL readiness.
3. Confirm MES starts.
4. Confirm browser opens.
5. Confirm LAN address is displayed.
6. Confirm mDNS continues to advertise.
7. Confirm Raspberry Pi can discover MES.
8. Confirm production-count API still works.
9. Confirm Dashboard live updates still work.
10. Confirm Assembly live updates still work.
11. Close the launcher.
12. Confirm the MES process started by the launcher is stopped.
13. Confirm the MySQL container is stopped ONLY if the launcher started it.
14. Confirm pre-existing Docker/MySQL processes remain untouched.

Also test launching the launcher when:
- Docker is already running
- MySQL is already running
- MES is already running

No duplicate processes should be created.

Run the relevant project tests, lint, and TypeScript checks after implementation.

==================================================
DELIVERABLE
==================================================

Before implementation:
- report what existing scripts/configuration you found
- report the proposed startup/shutdown flow

After implementation:
- report exact files changed
- explain how process ownership is tracked
- explain how shutdown works
- explain how Docker/MySQL ownership is determined
- explain how LAN IP is detected
- explain how MES readiness is detected
- report test/lint/TypeScript results

IMPORTANT:
Do NOT generate a client package.
Do NOT continue the standalone mDNS investigation.
Do NOT modify Raspberry Pi code.

STOP after the local demo launcher is implemented and validated.