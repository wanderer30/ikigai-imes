# Digital Paperwork System (Phase 1)

Local, offline-first web application for digitizing manufacturing paper forms. Runs entirely on the client's PC with no internet dependency.

## Tech Stack

- **Next.js 15** (App Router) + TypeScript
- **MySQL** (local via XAMPP or similar)
- **Prisma** ORM
- **NextAuth.js** (Credentials provider)
- **Tailwind CSS + shadcn/ui**
- **react-hook-form + zod**
- **zustand** (form builder state)
- **@tanstack/react-table** (records table)

## Prerequisites

1. **Node.js 20+**
2. **MySQL** — e.g. [XAMPP](https://www.apachefriends.org/) with MySQL running on `localhost:3306`
3. Create the database:

```sql
CREATE DATABASE digital_paperwork CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
```

## Setup

```bash
cd digital-paperwork
npm install
cp .env.example .env
# Edit .env if your MySQL credentials differ
npm run db:setup
npm run dev
```

Open [http://localhost:3000](http://localhost:3000)

## Default Accounts (seeded)

| Username | Password  | Role          |
|----------|-----------|---------------|
| admin    | admin123  | Admin         |
| user     | user123   | Standard User |

## Phase 1 Features

- Local credentials auth (login / logout / route protection)
- Admin user management (create, edit, activate/deactivate)
- Generic form builder (fields, types, validation, publish)
- Dynamic form renderer (react-hook-form + zod from field definitions)
- Records table (search, filter by status, sort, paginate, edit)
- All data persists in local MySQL

## Scripts

| Command           | Description                    |
|-------------------|--------------------------------|
| `npm run dev`     | Start development server       |
| `npm run build`   | Production build               |
| `npm run start`   | Start production server        |
| `npm run db:setup`| Migrate + seed database        |
| `npm run db:seed` | Re-run seed data               |

## Local Deployment Test

1. Create a form as **admin**, add fields, publish
2. Log in as **user**, fill and submit the form
3. View records, edit a submission, change status
4. Stop the app (`Ctrl+C`), restart with `npm run dev`
5. Confirm all data persists
6. Disconnect from the internet — app continues to work (no external API calls)

## Environment Variables

```env
DATABASE_URL="mysql://root:@localhost:3306/digital_paperwork"
AUTH_SECRET="your-random-secret-at-least-32-characters"
```

## Architecture

- Business logic: `src/lib/services/` and `src/lib/validation/`
- Server actions: `src/lib/actions/`
- UI components: `src/components/`
- All DB writes include audit fields (`createdBy`, `createdAt`, `updatedBy`, `updatedAt`)

## Out of Scope (Phase 2+)

- Process/workflow graphs
- Prefill from previous submissions
- Dashboard / audit log
- File uploads / conditional fields
