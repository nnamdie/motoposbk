# Multi-tenant EPOS Backend

A comprehensive multi-tenant Electronic Point of Sale (EPOS) system built with NestJS, TypeScript, MikroORM, and PostgreSQL.

## Features

- **Multi-tenancy**: every business is a tenant, addressed by its short id (`/business/:businessGgId/...`). Tokens are bound to one business and cannot be replayed against another.
- **Onboarding**: businesses self-register, a platform admin approves them, and approval seeds four starter roles (Manager, Cashier, Storekeeper, Accountant).
- **RBAC**: owners get every permission; everyone else gets the union of their roles plus direct grants. Roles and team members are managed through the API.
- **Inventory**: items with auto SKUs, stock entries (every movement is recorded), low stock, photos, and reservations. Pre-orders hold whatever stock exists and are topped up automatically when new stock arrives.
- **Orders**: cart pricing, cash or bank transfer, one-off or installment plans, a status lifecycle (Pending > Confirmed > Processing > Shipped > Delivered) with stock deducted on delivery, and cancellation that releases stock.
- **Invoices & payments**: invoice balances are always derived from completed payments. Bank transfers go through Paystack or Flutterwave virtual accounts, confirmed by signed webhooks (idempotent) with a polling reconciler as a safety net. Partial and full refunds.
- **Customers**: profiles with order count, lifetime spend and outstanding balance.
- **Expenses**: request / approve / reject / cancel.
- **Reports**: summary with estimated profit, sales over time, payments by method, receivables aging, top items, inventory valuation, expenses by category.
- **Audit log**: every state-changing request inside a business is recorded (who, what, payload with secrets redacted, outcome).
- **File storage**: S3 compatible or local disk, with type, size and file signature checks.
- **Notifications**: OTP login over SMS / WhatsApp via Twilio (logged only in development).
- **API docs**: Swagger at `/api/docs`.

Money is stored in **naira** (major units, 2 decimal places) everywhere. Conversion to kobo happens only inside the Paystack adapter.

## Tech Stack

- **Backend**: NestJS with TypeScript
- **Database**: PostgreSQL with MikroORM
- **Authentication**: JWT-based auth
- **Documentation**: Swagger/OpenAPI
- **Containerization**: Docker & Docker Compose
- **Testing**: Jest

## Getting Started

### Prerequisites

- Node.js 20+ (Docker image uses 22)
- PostgreSQL 15+
- Docker (optional)

### Installation

1. Clone the repository:
```bash
git clone <repository-url>
cd multi-tenant-epos
```

2. Install dependencies:
```bash
npm install
```

3. Set up environment variables:
```bash
cp env.example .env
# Edit .env with your configuration
```

4. Start the database (using Docker):
```bash
docker-compose up postgres -d
```

5. Run database migrations:
```bash
npm run migration:up
```

6. Start the development server:
```bash
npm run start:dev
```

The API will be available at `http://localhost:3011/api`
Swagger documentation at `http://localhost:3011/api/docs`

### Using Docker

To run the entire application with Docker:

```bash
cp env.example .env   # then set secrets; compose overrides the DB and storage settings
docker compose up -d --build
```

This starts Postgres, MinIO (bucket `epos-uploads`, public read) and the API on port 3011. The API runs migrations on boot and seeds permissions.

## Project Structure

The project follows the folder structure outlined in `FOLDER_STRUCTURE.md`:

```
src/
├── main.ts                 # Application entry point
├── app.module.ts           # Root module
├── config/                 # Configuration files
├── common/                 # Shared components
├── health/                 # Health check module
├── migrations/             # Database migrations
└── <feature-modules>/      # Feature modules
```

## API Endpoints

All tenant routes live under `/api/business/:businessGgId` (written `/b/:id` below) and need `Authorization: Bearer <accessToken>` plus the listed permission. Owners pass every permission check.

### Onboarding & auth
| Method | Path | Notes |
| --- | --- | --- |
| POST | `/api/business/register` | Creates the business (pending) and its owner |
| POST | `/b/:id/login/request-otp` | `{ phone, password }`, sends an OTP |
| POST | `/b/:id/login/verify-otp` | `{ phone, otpCode }`, returns access + refresh tokens |
| POST | `/b/:id/refresh` | `{ refreshToken }` |
| GET | `/b/:id/me` | Current member with resolved permissions |

### Platform admin (header `x-admin-key: $PLATFORM_ADMIN_API_KEY`)
| Method | Path |
| --- | --- |
| GET | `/api/admin/businesses?status=pending` |
| POST | `/api/admin/businesses/:ggId/approve` |
| POST | `/api/admin/businesses/:ggId/suspend` |

### Business & team
| Method | Path | Permission |
| --- | --- | --- |
| GET / PUT | `/b/:id/profile` | business.view / business.update |
| POST / DELETE | `/b/:id/profile/logo`, `/b/:id/profile/banner` (multipart `file`) | business.update |
| GET | `/b/:id/permissions` | roles.view |
| GET / POST | `/b/:id/roles` | roles.view / roles.manage |
| PUT / DELETE | `/b/:id/roles/:roleId` | roles.manage |
| GET / POST | `/b/:id/members` | users.view / users.invite |
| GET / PUT | `/b/:id/members/:memberId` | users.view / users.manage |

### Inventory
| Method | Path | Permission |
| --- | --- | --- |
| GET / POST | `/b/:id/inventory/items` | items.view / items.create |
| GET / PUT / DELETE | `/b/:id/inventory/items/:itemId` | items.view / items.update / items.delete (soft) |
| POST / DELETE | `/b/:id/inventory/items/:itemId/images` | items.update |
| GET / POST | `/b/:id/inventory/items/:itemId/stock` | inventory.view / inventory.manage |
| GET | `/b/:id/inventory/low-stock` | inventory.view |
| GET / POST | `/b/:id/inventory/reservations` | inventory.view / inventory.manage |
| POST | `/b/:id/inventory/reservations/:reservationId/cancel` | inventory.manage |

### Orders, invoices, payments, customers
| Method | Path | Permission |
| --- | --- | --- |
| POST | `/b/:id/orders/calculate-cart` | any member |
| GET / POST | `/b/:id/orders` | orders.view / orders.create |
| GET | `/b/:id/orders/:orderId` | orders.view |
| PATCH | `/b/:id/orders/:orderId/status` | orders.update |
| POST | `/b/:id/orders/:orderId/cancel` | orders.manage |
| POST | `/b/:id/orders/:orderId/installment-payments` | payments.create |
| GET | `/b/:id/invoices`, `/b/:id/invoices/:invoiceId` | invoices.view |
| POST | `/b/:id/invoices/:invoiceId/send` / `void` | invoices.send / invoices.void |
| POST | `/b/:id/invoices/:invoiceId/payments` | payments.create |
| GET | `/b/:id/payments`, `/b/:id/payments/:paymentId` | payments.view |
| POST | `/b/:id/payments/:paymentId/verify` | payments.create |
| POST | `/b/:id/payments/:paymentId/refund` | payments.refund |
| GET | `/b/:id/customers`, `/b/:id/customers/:customerId` | customers.view |
| PUT | `/b/:id/customers/:customerId` | customers.update |

### Expenses, reports, audit
| Method | Path | Permission |
| --- | --- | --- |
| GET / POST | `/b/:id/expenses` | expenses.view / expenses.create |
| GET | `/b/:id/expenses/:id` | expenses.view |
| PUT | `/b/:id/expenses/:id/approve`, `/cancel` | expenses.approve / expenses.update |
| GET | `/b/:id/reports/summary`, `sales`, `payments`, `receivables`, `top-items`, `inventory`, `expenses` | reports.view |
| GET | `/b/:id/audit-logs` | audit.view |

### Payment webhooks (no auth, signature verified)
Point your provider dashboard at:

- Paystack: `https://<host>/api/payments/webhooks/paystack` (signed with your secret key)
- Flutterwave: `https://<host>/api/payments/webhooks/flutterwave` (set the secret hash to `FLUTTERWAVE_WEBHOOK_HASH`)

Pending transfers are also re-checked with the provider every 10 minutes, and expired virtual accounts are cancelled.

### Trying payments locally
Set `DEFAULT_PAYMENT_PROVIDER=mock`, create a bank transfer order, then simulate the bank:

```bash
BODY='{"event":"charge.success","reference":"<TRF_ reference from the payment>","amount":250000}'
SIG=$(printf '%s' "$BODY" | openssl dgst -sha256 -hmac "$MOCK_PAYMENT_WEBHOOK_SECRET" | cut -d' ' -f2)
curl -X POST localhost:3011/api/payments/webhooks/mock \
  -H 'Content-Type: application/json' -H "x-mock-signature: $SIG" -d "$BODY"
```

## Development

### Running Tests

```bash
# Unit tests
npm run test

# E2E tests
npm run test:e2e

# Test coverage
npm run test:cov
```

### Database Operations

```bash
# Create migration
npm run migration:create

# Run migrations
npm run migration:up

# Rollback migration
npm run migration:down

# Check migration status
npm run migration:list
```

### Code Quality

```bash
# Lint code
npm run lint

# Format code
npm run format
```

## Environment Variables

`env.example` lists and explains every variable. The ones that matter most in production:

- `DB_HOST`, `DB_PORT`, `DB_USERNAME`, `DB_PASSWORD`, `DB_DATABASE`
- `JWT_SECRET`, `JWT_REFRESH_SECRET` (long random strings)
- `PLATFORM_ADMIN_API_KEY` (admin endpoints are off while unset)
- `DEFAULT_PAYMENT_PROVIDER` plus that provider's keys, and `FLUTTERWAVE_WEBHOOK_HASH` for Flutterwave
- `STORAGE_DRIVER=s3` with the `AWS_*` settings
- `TWILIO_*` for real OTP delivery
- `RUN_MIGRATIONS=true` if you want the app to migrate on boot

## Contributing

1. Follow the established folder structure in `FOLDER_STRUCTURE.md`
2. Write tests for new features
3. Update documentation as needed
4. Follow TypeScript and NestJS best practices

## License

This project is licensed under the MIT License.
