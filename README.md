# HR Main — Identity Provider & HRIS Launcher

HR Main is the centralized identity provider, employee master directory, RBAC manager, and single sign-on (SSO) launcher for a 16-module bilingual (English/Arabic RTL) HRIS suite.

## Required Environment Variables

Configure these variables in your server environment (never in client code or `VITE_*` variables):

| Variable | Description |
| --- | --- |
| `SUPER_ADMIN_EMAIL` | Email address that automatically receives the **Super Admin** role on first sign-in. |
| `MODULE_SECRETS` | JSON map of module key to shared secret used by satellite apps for `POST /api/sso/verify`, `GET /api/employees/:id/snapshot`, and `POST /api/employees/from-candidate`. Example: `{"payroll":"your-secret","recruitment":"your-secret"}` |
| `WEBHOOK_SECRET` | Secret used to compute the `X-HRMain-Signature: sha256=<hex>` HMAC-SHA256 header on outbound employee lifecycle webhooks. |
| `ALLOW_LOCAL_WEBHOOKS` | Optional (`"false"` by default). Set to `"true"` only in local development if webhook URLs point to loopback addresses. |

## Firebase Setup Notes

1. **Email/Password Sign-In**: Enable *Email/Password* under **Firebase Console → Authentication → Sign-in method** (Google Sign-In is enabled automatically during provisioning).
2. **Firebase Admin SDK**: Server-side routes (`setCustomUserClaims`, `createCustomToken`, `revokeRefreshTokens`, Admin Firestore writes) require a user-owned Firebase project with `roles/datastore.user` and `roles/firebaseauth.admin` granted to the runtime service account.
3. **First-Run Seeding**: Sign in with `SUPER_ADMIN_EMAIL` and click **Seed Default Suite (16 Modules)** on the Launcher screen to initialize the 16 `moduleRegistry` entries, 4 system roles (`Super Admin`, `HR Manager`, `Manager`, `Employee`), 3 job types (`FULL_TIME`, `PART_TIME`, `PROJECT`), sample job levels/departments/titles, and the `EMP-0001` counter.

## SSO & Service API Endpoints (`server.ts`)

- `POST /api/sso/code` *(Bearer ID Token)* — Issues a 60-second single-use authorization code bound to `uid` and `moduleKey`.
- `POST /api/sso/verify` *(Header: `x-module-secret`)* — Consumes the code atomically once and returns a Firebase custom token with merged user claims.
- `GET /api/employees/:id/snapshot` *(Header: `x-module-secret`)* — Returns public employee snapshot (name, department, title, manager).
- `POST /api/employees/from-candidate` *(Header: `x-module-secret`)* — Creates a `DRAFT` employee record from a recruitment hire with an auto-generated `EMP-XXXX` number.
- `POST /api/users/:id/roles` — Updates assigned roles, rebuilds custom claims, and bumps `users.claimsVersion`.
- `POST /api/users/:id/revoke` — Revokes refresh tokens for the user.
- **Webhooks**: On `employee.created`, `employee.updated`, and `employee.terminated`, POSTs JSON payloads to every active URL in `webhooks` with `X-HRMain-Signature` and up to 3 retries.

## Onboarding Module (`/onboarding` & `/onboarding/me`)

The built-in **Onboarding** module runs inside HR Main for construction company hiring workflows (without site-readiness sub-features; tasks include `blocksStart` for future extension).

### Key Routes
- **UI**: `/onboarding` (HR/Manager workspace: Dashboard, Cases, Templates, Documents, Contracts & Policies, Assets, Handoffs, Orientation, Probation, Settings) and `/onboarding/me` (mobile-first, Arabic-default Pre-boarding Portal for `new_hire` role only).
- **Server API**:
  - `POST /api/onboarding/seed` — Idempotent seed of templates, doc types, policies, asset categories, contract templates, settings, and `new_hire` / `hr_manager` / `manager` role defaults.
  - `GET /api/onboarding/dashboard`, `GET/POST /api/onboarding/cases`, `GET/PATCH /api/onboarding/cases/:id`, `PATCH /api/onboarding/cases/:id/stage`
  - `GET/POST/PATCH/DELETE /api/onboarding/templates`, `POST/DELETE /api/onboarding/templates/:id/tasks`
  - `GET /api/onboarding/me`, `PUT /api/onboarding/me/personal`, `POST /api/onboarding/me/upload`, `POST /api/onboarding/me/ack`
  - `POST /api/onboarding/tasks/:id/complete`
  - `GET /api/onboarding/docs`, `POST /api/onboarding/docs/:id/verify`, `POST /api/onboarding/docs/:id/reject`
  - `GET /api/onboarding/contracts`, `POST /api/onboarding/contracts/:id/generate`, `POST /api/onboarding/contracts/:id/acknowledge`
  - `GET/POST/PATCH /api/onboarding/assets`, `POST /api/onboarding/assets/:id/handover`
  - `GET /api/onboarding/handoffs`, `POST /api/onboarding/handoffs/:id/complete` *(accepts `x-module-secret` or HR auth)*
  - `GET/POST/DELETE /api/onboarding/schedule`
  - `GET /api/onboarding/checkins`, `POST /api/onboarding/checkins/:id/complete`, `POST /api/onboarding/probation/:caseId/decision`
  - `GET/PUT /api/onboarding/settings`, `POST/PATCH /api/onboarding/settings/:kind`
  - `POST /api/onboarding/reminders/run`, `GET /api/notifications`, `POST /api/notifications/:id/read`

### Firestore Collections (prefixed `onboarding`)
`onboardingTemplates`, `onboardingTemplateTasks`, `onboardingCases`, `onboardingTasks`, `onboardingDocTypes`, `onboardingDocs`, `onboardingContractTemplates`, `onboardingContracts`, `onboardingPolicies`, `onboardingAcks`, `onboardingAssetCategories`, `onboardingAssets`, `onboardingSchedule`, `onboardingCheckins`, `onboardingSettings`, plus `notifications`.

## Time Off Module (`/leave`)

Built-in ledger-based **Time Off (Leave)** module for construction companies, guarded by `perms.leave`.

### Routes
- **UI**: `/leave` (Dashboard), `/leave/request`, `/leave/my`, `/leave/approvals`, `/leave/balances`, `/leave/actuals`, `/leave/calendar`, `/leave/planning`, `/leave/comp-off`, `/leave/policies`, `/leave/holidays`, `/leave/reports`, `/leave/settings`.
- **Server API**:
  - `POST /api/leave/seed`, `GET /api/leave/dashboard`, `GET/PUT /api/leave/settings`
  - `GET/POST /api/leave/types`, `GET/POST/DELETE /api/leave/holidays`
  - `POST /api/leave/preview`, `GET/POST /api/leave/requests`, `POST /api/leave/requests/:id/decide`, `/withdraw`, `/cancel`, `/recall`
  - `GET /api/leave/balances`, `GET /api/leave/ledger`, `POST /api/leave/balances/adjust`
  - `POST /api/leave/actuals/:id/confirm`, `GET/POST /api/leave/delegations`
  - `GET/POST /api/leave/blackouts`, `GET/POST /api/leave/coverage-rules`, `GET/POST /api/leave/plans`
  - `GET/POST /api/leave/comp-off`, `POST /api/leave/encash`, `GET /api/leave/export`
- **Scheduled Job Endpoints**: `POST /api/leave/jobs/accrual`, `POST /api/leave/jobs/year-end`, `POST /api/leave/jobs/escalation`.

### Firestore Collections
`leaveTypes`, `leavePolicies`, `leaveBalances`, `leaveLedger` (append-only), `leaveRequests`, `leaveDelegations`, `leaveBlackouts`, `leaveCoverageRules`, `leavePlans`, `leaveCompOff`, `leaveEncashments`, `holidayCalendar`, `leaveSettings`.

## Development

```bash
npm install
npm run dev
```


## Shifts & Rosters Module (`/shifts`)

- **Routes**: `/shifts`, `/shifts/roster`, `/shifts/templates`, `/shifts/patterns`, `/shifts/crews`, `/shifts/demand`, `/shifts/skills`, `/shifts/swaps`, `/shifts/open`, `/shifts/rules`, `/shifts/forecast`, `/shifts/my`, `/shifts/reports`, `/shifts/settings`.
- **Roles**: `employee` (`scope: own`), `foreman` & `site_planner` (`scope: team`), `site_manager` (`scope: dept`), `hr_manager` / `super_admin` (`scope: all`).
- **Firestore Collections** (server-only writes, scoped reads via `firestore.rules`):
  - `shiftTemplates`, `shiftPatterns`, `shiftCrews`, `shiftRosters`, `shiftAssignments` (id `empId_date`), `shiftDemand`, `shiftEmpSkills`, `shiftSwaps`, `shiftOpenShifts`, `shiftRules`, `shiftSeasons`, `shiftSettings`.
- **Key Server Endpoints**:
  - `GET /api/shifts/resolve?empId=&date=` — Precedence: approved leave → swap → manual override → published roster → rotation pattern → Attendance default schedule (with active seasonal overrides).
  - `POST /api/shifts/patterns/:id/generate` — Bulk-generate assignments from a rotation pattern for a crew or employee list.
  - `POST /api/shifts/rosters/:id/publish` & `/lock` — Publish (notifies staff) and lock roster versions.
  - `POST /api/shifts/assignments` — Validated upsert rejecting overlaps (including `crossesMidnight`) and blocking rule violations.
  - `POST /api/shifts/swaps` & `/:id/decide` — Multi-stage swap approval (`REQUESTED` → `PEER_ACCEPTED` → `MANAGER_APPROVED` → `HR_APPROVED` → `APPLIED`).
  - `POST /api/shifts/open/:id/claim` & `/:id/decide` — Open shifts, standby, and emergency call-outs.
  - `GET /api/shifts/coverage`, `GET /api/shifts/forecast`, `GET /api/shifts/muster`, `POST /api/shifts/import`, `GET /api/shifts/export`, `POST /api/shifts/seed`.
- **Scheduled Endpoints**:
  - `POST /api/shifts/jobs/swap-expiry` — Expires unanswered swap requests past `swapExpiryHours`.
  - `POST /api/shifts/jobs/licence-reminders` — Sends notifications for trade licences expiring within `licenceReminderDays` (default 30 days).
- **Integrations**: Attendance `recomputeAttendanceDay` calls `resolveShift(db, empId, date)` with `attendanceSchedules` fallback; HR Main employee termination removes future `shiftAssignments`.
