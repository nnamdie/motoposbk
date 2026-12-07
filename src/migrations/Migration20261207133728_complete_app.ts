import { Migration } from '@mikro-orm/migrations';

export class Migration20261207133728_complete_app extends Migration {

  override async up(): Promise<void> {
    this.addSql(`create table "audit_logs" ("id" serial primary key, "created_at" timestamptz not null, "updated_at" timestamptz not null, "business_id" int not null, "actor_id" int null, "actor_name" varchar(255) null, "member_id" int null, "method" varchar(10) not null, "path" varchar(500) not null, "action" varchar(150) not null, "resource_type" varchar(50) null, "resource_id" varchar(50) null, "status_code" int not null, "success" boolean not null, "payload" jsonb null, "error_message" varchar(1000) null, "ip_address" varchar(64) null, "user_agent" varchar(500) null, "duration_ms" int null);`);
    this.addSql(`create index "audit_logs_business_id_created_at_index" on "audit_logs" ("business_id", "created_at");`);

    this.addSql(`create table "webhook_events" ("id" serial primary key, "created_at" timestamptz not null, "updated_at" timestamptz not null, "provider" varchar(30) not null, "event_id" varchar(255) not null, "event_type" varchar(100) not null, "reference" varchar(100) null, "status" text check ("status" in ('Received', 'Processed', 'Ignored', 'Failed')) not null default 'Received', "payload" jsonb not null, "error" text null, "processed_at" timestamptz null);`);
    this.addSql(`create index "webhook_events_reference_index" on "webhook_events" ("reference");`);
    this.addSql(`alter table "webhook_events" add constraint "webhook_events_provider_event_id_unique" unique ("provider", "event_id");`);

    this.addSql(`alter table "audit_logs" add constraint "audit_logs_business_id_foreign" foreign key ("business_id") references "businesses" ("id") on update cascade;`);
    this.addSql(`alter table "audit_logs" add constraint "audit_logs_actor_id_foreign" foreign key ("actor_id") references "users" ("id") on update cascade on delete set null;`);

    this.addSql(`alter table "permissions" drop constraint if exists "permissions_category_check";`);

    this.addSql(`alter table "permissions" add constraint "permissions_category_check" check("category" in ('business', 'items', 'inventory', 'orders', 'customers', 'payments', 'expenses', 'reports', 'settings', 'users', 'roles', 'invoices', 'audit'));`);

    this.addSql(`alter table "items" alter column "cost_price" type numeric(14,2) using ("cost_price"::numeric(14,2));`);
    this.addSql(`alter table "items" alter column "selling_price" type numeric(14,2) using ("selling_price"::numeric(14,2));`);
    this.addSql(`alter table "items" alter column "discount_price" type numeric(14,2) using ("discount_price"::numeric(14,2));`);

    this.addSql(`alter table "stock_entries" alter column "unit_cost" type numeric(14,2) using ("unit_cost"::numeric(14,2));`);

    this.addSql(`alter table "expenses" alter column "amount" type numeric(14,2) using ("amount"::numeric(14,2));`);

    this.addSql(`alter table "orders" alter column "subtotal" type numeric(14,2) using ("subtotal"::numeric(14,2));`);
    this.addSql(`alter table "orders" alter column "tax_amount" type numeric(14,2) using ("tax_amount"::numeric(14,2));`);
    this.addSql(`alter table "orders" alter column "discount_amount" type numeric(14,2) using ("discount_amount"::numeric(14,2));`);
    this.addSql(`alter table "orders" alter column "shipping_amount" type numeric(14,2) using ("shipping_amount"::numeric(14,2));`);
    this.addSql(`alter table "orders" alter column "total" type numeric(14,2) using ("total"::numeric(14,2));`);

    this.addSql(`alter table "order_items" alter column "unit_price" type numeric(14,2) using ("unit_price"::numeric(14,2));`);
    this.addSql(`alter table "order_items" alter column "discount_amount" type numeric(14,2) using ("discount_amount"::numeric(14,2));`);
    this.addSql(`alter table "order_items" alter column "line_total" type numeric(14,2) using ("line_total"::numeric(14,2));`);

    this.addSql(`alter table "reservations" add column "order_item_id" int null;`);
    this.addSql(`alter table "reservations" add constraint "reservations_order_item_id_foreign" foreign key ("order_item_id") references "order_items" ("id") on update cascade on delete set null;`);

    this.addSql(`alter table "invoices" alter column "subtotal" type numeric(14,2) using ("subtotal"::numeric(14,2));`);
    this.addSql(`alter table "invoices" alter column "tax_amount" type numeric(14,2) using ("tax_amount"::numeric(14,2));`);
    this.addSql(`alter table "invoices" alter column "discount_amount" type numeric(14,2) using ("discount_amount"::numeric(14,2));`);
    this.addSql(`alter table "invoices" alter column "shipping_amount" type numeric(14,2) using ("shipping_amount"::numeric(14,2));`);
    this.addSql(`alter table "invoices" alter column "total" type numeric(14,2) using ("total"::numeric(14,2));`);
    this.addSql(`alter table "invoices" alter column "paid_amount" type numeric(14,2) using ("paid_amount"::numeric(14,2));`);
    this.addSql(`alter table "invoices" alter column "balance_amount" type numeric(14,2) using ("balance_amount"::numeric(14,2));`);

    this.addSql(`alter table "payment_schedules" alter column "amount_due" type numeric(14,2) using ("amount_due"::numeric(14,2));`);
    this.addSql(`alter table "payment_schedules" alter column "amount_paid" type numeric(14,2) using ("amount_paid"::numeric(14,2));`);

    this.addSql(`alter table "payments" add column "is_down_payment" boolean not null default false;`);
    this.addSql(`alter table "payments" alter column "amount" type numeric(14,2) using ("amount"::numeric(14,2));`);
    this.addSql(`alter table "payments" alter column "refunded_amount" type numeric(14,2) using ("refunded_amount"::numeric(14,2));`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "audit_logs" cascade;`);

    this.addSql(`drop table if exists "webhook_events" cascade;`);

    this.addSql(`alter table "permissions" drop constraint if exists "permissions_category_check";`);

    this.addSql(`alter table "reservations" drop constraint "reservations_order_item_id_foreign";`);

    this.addSql(`alter table "expenses" alter column "amount" type numeric(10,2) using ("amount"::numeric(10,2));`);

    this.addSql(`alter table "invoices" alter column "subtotal" type numeric(10,2) using ("subtotal"::numeric(10,2));`);
    this.addSql(`alter table "invoices" alter column "tax_amount" type numeric(10,2) using ("tax_amount"::numeric(10,2));`);
    this.addSql(`alter table "invoices" alter column "discount_amount" type numeric(10,2) using ("discount_amount"::numeric(10,2));`);
    this.addSql(`alter table "invoices" alter column "shipping_amount" type numeric(10,2) using ("shipping_amount"::numeric(10,2));`);
    this.addSql(`alter table "invoices" alter column "total" type numeric(10,2) using ("total"::numeric(10,2));`);
    this.addSql(`alter table "invoices" alter column "paid_amount" type numeric(10,2) using ("paid_amount"::numeric(10,2));`);
    this.addSql(`alter table "invoices" alter column "balance_amount" type numeric(10,2) using ("balance_amount"::numeric(10,2));`);

    this.addSql(`alter table "items" alter column "cost_price" type numeric(10,2) using ("cost_price"::numeric(10,2));`);
    this.addSql(`alter table "items" alter column "selling_price" type numeric(10,2) using ("selling_price"::numeric(10,2));`);
    this.addSql(`alter table "items" alter column "discount_price" type numeric(10,2) using ("discount_price"::numeric(10,2));`);

    this.addSql(`alter table "order_items" alter column "unit_price" type numeric(10,2) using ("unit_price"::numeric(10,2));`);
    this.addSql(`alter table "order_items" alter column "discount_amount" type numeric(10,2) using ("discount_amount"::numeric(10,2));`);
    this.addSql(`alter table "order_items" alter column "line_total" type numeric(10,2) using ("line_total"::numeric(10,2));`);

    this.addSql(`alter table "orders" alter column "subtotal" type numeric(10,2) using ("subtotal"::numeric(10,2));`);
    this.addSql(`alter table "orders" alter column "tax_amount" type numeric(10,2) using ("tax_amount"::numeric(10,2));`);
    this.addSql(`alter table "orders" alter column "discount_amount" type numeric(10,2) using ("discount_amount"::numeric(10,2));`);
    this.addSql(`alter table "orders" alter column "shipping_amount" type numeric(10,2) using ("shipping_amount"::numeric(10,2));`);
    this.addSql(`alter table "orders" alter column "total" type numeric(10,2) using ("total"::numeric(10,2));`);

    this.addSql(`alter table "payment_schedules" alter column "amount_due" type numeric(10,2) using ("amount_due"::numeric(10,2));`);
    this.addSql(`alter table "payment_schedules" alter column "amount_paid" type numeric(10,2) using ("amount_paid"::numeric(10,2));`);

    this.addSql(`alter table "payments" drop column "is_down_payment";`);

    this.addSql(`alter table "payments" alter column "amount" type numeric(10,2) using ("amount"::numeric(10,2));`);
    this.addSql(`alter table "payments" alter column "refunded_amount" type numeric(10,2) using ("refunded_amount"::numeric(10,2));`);

    this.addSql(`alter table "permissions" add constraint "permissions_category_check" check("category" in ('business', 'items', 'inventory', 'orders', 'customers', 'payments', 'expenses', 'reports', 'settings', 'users'));`);

    this.addSql(`alter table "reservations" drop column "order_item_id";`);

    this.addSql(`alter table "stock_entries" alter column "unit_cost" type numeric(10,2) using ("unit_cost"::numeric(10,2));`);
  }

}
