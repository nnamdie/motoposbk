# Multi-tenant EPOS - Development Tasks

## Done ✅

### Foundation
- [x] NestJS + MikroORM + PostgreSQL, Docker Compose (Postgres, MinIO, API)
- [x] Migrations run on boot (`RUN_MIGRATIONS=true`), consolidated diff migration
- [x] Common response helpers, validation, error filter, Swagger

### Tenancy, auth & access
- [x] Business registration, platform admin approval / suspension
- [x] OTP login, refresh tokens, tokens bound to a single business
- [x] Permission catalogue seeded on boot, default roles on approval
- [x] Roles, members and invitations API
- [x] Audit log of every state-changing tenant request

### Inventory
- [x] Items with SKU generation, update, soft delete, photos
- [x] Stock entries for every movement, stock history, low stock
- [x] Reservations with automatic allocation when stock arrives, expiry job

### Sales
- [x] Cart pricing, orders (cash / transfer, one-off / installments)
- [x] Order lifecycle with stock deduction on delivery, cancellation
- [x] Invoices (send, void, overdue job), payment schedules
- [x] Paystack and Flutterwave adapters, mock provider for development
- [x] Signed, idempotent webhooks plus polling reconciliation
- [x] Refunds (partial and full)
- [x] Customer profiles with spend and balance

### Back office
- [x] Expenses with approval
- [x] Reports: summary, sales series, payments, receivables aging, top items, inventory valuation, expenses
- [x] File storage (S3 compatible or local) with signature checks

### Quality
- [x] Unit tests for providers, payment confirmation, webhooks, schedules, lifecycle, storage

## Next 📋

- [ ] Customer-facing notifications (receipts, payment reminders). `Notification.receiver` is a `User`, so customers need their own channel first.
- [ ] Record cost price on each order line so profit reports use historical cost instead of current cost
- [ ] Report exports (CSV / PDF) for `reports.export`
- [ ] E2E test suite against a throwaway database
- [ ] Rate limiting on OTP and login endpoints
- [ ] Move from aws-sdk v2 to v3 (v2 is in maintenance mode)
