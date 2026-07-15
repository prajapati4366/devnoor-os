# DEVNOOR OS Phase 18A — Production Data Foundation

## Boundary
Phase 17 remains the rollback/local prototype. Phase 18 is the production branch.

Phase 18A deliberately does **not** switch the UI to cloud writes yet. `VITE_DATA_MODE=local` remains the default so the tested application cannot accidentally write half of a workflow to localStorage and half to PostgreSQL.

## Production model
- Supabase Auth supplies immutable user identity.
- PostgreSQL is the centralized source of truth.
- Every business row is organization-scoped.
- RLS denies anonymous business data and scopes reads to active organization members.
- High-risk linked mutations are PostgreSQL functions/RPCs, not multi-request browser CRUD.
- Inventory rows are locked with `FOR UPDATE` during stock mutation.
- `operation_id` provides idempotency boundaries.
- Ledger and audit events are append-oriented and actor IDs come from `auth.uid()`.
- Database CHECK, FK and UNIQUE constraints reject impossible states even if UI validation fails.

## Mode switch
Copy `.env.example` to `.env.local` and add the project URL and publishable key. Do not set `VITE_DATA_MODE=supabase` until the migration for the current phase has been applied and its QA is complete.

## Apply migration
Use Supabase CLI or the SQL editor to apply `supabase/migrations/202607150001_phase18a_foundation.sql`.

## Phase sequence
18B Auth + role-gated shell
18C Inventory + stock ledger RPC migration
18D Grinding/Blending/Production transactional RPCs
18E Purchases/Sales/Payments/Expenses transactional RPCs
18F audit/recovery/concurrency/realtime hardening
18G Phase 17 JSON migration + destructive QA
