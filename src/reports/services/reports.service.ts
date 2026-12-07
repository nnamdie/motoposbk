import { EntityManager } from '@mikro-orm/core';
import { BadRequestException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { getTenantBusiness } from '../../common/utils/tenant';
import {
  BusinessSummaryReportDto,
  ExpensesReportDto,
  InventoryReportDto,
  PaymentsReportDto,
  ReceivablesReportDto,
  ReportPeriodDto,
  SalesReportDto,
  TopItemDto,
} from '../models/report.response.dto';
import {
  ReportRangeQueryDto,
  SalesReportQueryDto,
  TopItemsQueryDto,
} from '../models/report-query.request.dto';

interface Range {
  businessId: number;
  /** inclusive start, as local date */
  from: string;
  /** exclusive end, as local date (day after "to") */
  toExclusive: string;
  period: ReportPeriodDto;
  tz: string;
}

const num = (v: any) => Math.round(Number(v ?? 0) * 100) / 100;

/**
 * Read-only reporting. Everything is computed in SQL against the live tables
 * and bucketed by the business' local day (REPORT_TIMEZONE, default
 * Africa/Lagos) so "today" matches what the shop sees on the wall clock.
 */
@Injectable()
export class ReportsService {
  constructor(
    private readonly em: EntityManager,
    private readonly config: ConfigService,
  ) {}

  private get tz(): string {
    return this.config.get('REPORT_TIMEZONE', 'Africa/Lagos');
  }

  private sql<T = any>(query: string, params: any[]): Promise<T[]> {
    return this.em.getConnection().execute(query, params);
  }

  private async range(ggId: string, q: ReportRangeQueryDto): Promise<Range> {
    const business = await getTenantBusiness(this.em, ggId);
    const today = new Intl.DateTimeFormat('en-CA', {
      timeZone: this.tz,
    }).format(new Date());
    const to = (q.to ?? today).slice(0, 10);
    const from = (q.from ?? this.addDays(to, -29)).slice(0, 10);

    if (from > to) throw new BadRequestException('"from" must be before "to"');
    if (this.daysBetween(from, to) > 366 * 2) {
      throw new BadRequestException(
        'Reports cover at most two years at a time',
      );
    }

    return {
      businessId: business.id,
      from,
      toExclusive: this.addDays(to, 1),
      period: { from, to, timezone: this.tz },
      tz: this.tz,
    };
  }

  /** "col in range" with local-day boundaries */
  private inRange(col: string) {
    return `${col} >= (?::date)::timestamp at time zone ? and ${col} < (?::date)::timestamp at time zone ?`;
  }

  private rangeParams(r: Range) {
    return [r.from, r.tz, r.toExclusive, r.tz];
  }

  async summary(
    ggId: string,
    q: ReportRangeQueryDto,
  ): Promise<BusinessSummaryReportDto> {
    const r = await this.range(ggId, q);
    const rp = this.rangeParams(r);

    const [[orders], [payments], [refunds], [expenses], [delivered], [open]] =
      await Promise.all([
        this.sql(
          `select count(*) filter (where status <> 'Cancelled') as order_count,
                  coalesce(sum(total) filter (where status <> 'Cancelled'), 0) as gross,
                  count(*) filter (where status = 'Cancelled') as cancelled
             from orders where business_id = ? and ${this.inRange('created_at')}`,
          [r.businessId, ...rp],
        ),
        this.sql(
          `select coalesce(sum(amount), 0) as received from payments
            where business_id = ? and status in ('Completed', 'Refunded')
              and ${this.inRange('paid_at')}`,
          [r.businessId, ...rp],
        ),
        this.sql(
          `select coalesce(sum(refunded_amount), 0) as refunded from payments
            where business_id = ? and refunded_amount > 0
              and ${this.inRange('refunded_at')}`,
          [r.businessId, ...rp],
        ),
        this.sql(
          `select coalesce(sum(amount), 0) as total from expenses
            where business_id = ? and status = 'approved'
              and ${this.inRange('coalesce(approved_at, created_at)')}`,
          [r.businessId, ...rp],
        ),
        this.sql(
          `select coalesce(sum(oi.line_total), 0) as revenue,
                  coalesce(sum(oi.quantity * i.cost_price), 0) as cogs
             from orders o
             join order_items oi on oi.order_id = o.id
             join items i on i.id = oi.item_id
            where o.business_id = ? and o.status = 'Delivered'
              and ${this.inRange('o.delivered_at')}`,
          [r.businessId, ...rp],
        ),
        this.sql(
          `select coalesce(sum(balance_amount), 0) as outstanding from invoices
            where business_id = ? and status not in ('Voided', 'Paid', 'Draft')`,
          [r.businessId],
        ),
      ]);

    const orderCount = Number(orders.order_count);
    const gross = num(orders.gross);
    const received = num(payments.received);
    const refunded = num(refunds.refunded);
    const expenseTotal = num(expenses.total);
    const revenue = num(delivered.revenue);
    const cogs = num(delivered.cogs);

    return {
      period: r.period,
      orderCount,
      grossSales: gross,
      averageOrderValue: orderCount ? num(gross / orderCount) : 0,
      cancelledOrders: Number(orders.cancelled),
      paymentsReceived: received,
      refunds: refunded,
      netCashIn: num(received - refunded),
      expenses: expenseTotal,
      costOfGoodsSold: cogs,
      deliveredRevenue: revenue,
      estimatedProfit: num(revenue - cogs - expenseTotal),
      outstandingReceivables: num(open.outstanding),
    };
  }

  async sales(ggId: string, q: SalesReportQueryDto): Promise<SalesReportDto> {
    const r = await this.range(ggId, q);
    const unit = q.groupBy ?? 'day';
    const step = { day: '1 day', week: '1 week', month: '1 month' }[unit];

    const rows = await this.sql(
      `with buckets as (
         select generate_series(
                  date_trunc('${unit}', ?::date),
                  date_trunc('${unit}', (?::date - 1)),
                  interval '${step}')::date as period
       ),
       o as (
         select date_trunc('${unit}', created_at at time zone ?)::date as period,
                count(*) as order_count, sum(total) as sales
           from orders
          where business_id = ? and status <> 'Cancelled' and ${this.inRange('created_at')}
          group by 1
       ),
       p as (
         select date_trunc('${unit}', paid_at at time zone ?)::date as period,
                sum(amount) as received
           from payments
          where business_id = ? and status in ('Completed', 'Refunded')
            and ${this.inRange('paid_at')}
          group by 1
       )
       select to_char(b.period, 'YYYY-MM-DD') as period,
              coalesce(o.order_count, 0) as order_count,
              coalesce(o.sales, 0) as sales,
              coalesce(p.received, 0) as received
         from buckets b
         left join o on o.period = b.period
         left join p on p.period = b.period
        order by b.period`,
      [
        r.from,
        r.toExclusive,
        r.tz,
        r.businessId,
        ...this.rangeParams(r),
        r.tz,
        r.businessId,
        ...this.rangeParams(r),
      ],
    );

    return {
      period: r.period,
      groupBy: unit,
      series: rows.map((row) => ({
        period: row.period,
        orderCount: Number(row.order_count),
        sales: num(row.sales),
        paymentsReceived: num(row.received),
      })),
    };
  }

  async payments(
    ggId: string,
    q: ReportRangeQueryDto,
  ): Promise<PaymentsReportDto> {
    const r = await this.range(ggId, q);
    const [byMethod, [pending]] = await Promise.all([
      this.sql(
        `select method, count(*) as count, sum(amount) as amount,
                sum(refunded_amount) as refunded
           from payments
          where business_id = ? and status in ('Completed', 'Refunded')
            and ${this.inRange('paid_at')}
          group by method order by amount desc`,
        [r.businessId, ...this.rangeParams(r)],
      ),
      this.sql(
        `select count(*) as count, coalesce(sum(amount), 0) as amount
           from payments
          where business_id = ? and status in ('Pending', 'Processing')
            and method = 'BankTransfer'`,
        [r.businessId],
      ),
    ]);

    return {
      period: r.period,
      byMethod: byMethod.map((m) => ({
        method: m.method,
        count: Number(m.count),
        amount: num(m.amount),
        refunded: num(m.refunded),
      })),
      pendingTransfers: Number(pending.count),
      pendingTransferAmount: num(pending.amount),
    };
  }

  async receivables(ggId: string): Promise<ReceivablesReportDto> {
    const business = await getTenantBusiness(this.em, ggId);
    const open = `i.business_id = ? and i.status not in ('Voided', 'Paid', 'Draft') and i.balance_amount > 0`;

    const [aging, debtors, [installments]] = await Promise.all([
      this.sql(
        `select case
                  when i.due_date is null or i.due_date >= now() then 'current'
                  when now() - i.due_date <= interval '30 days' then '1-30'
                  when now() - i.due_date <= interval '60 days' then '31-60'
                  when now() - i.due_date <= interval '90 days' then '61-90'
                  else '90+'
                end as bucket,
                count(*) as invoice_count, sum(i.balance_amount) as balance
           from invoices i where ${open}
          group by 1`,
        [business.id],
      ),
      this.sql(
        `select c.id, c.first_name, c.last_name, c.phone,
                sum(i.balance_amount) as balance, min(i.due_date) as oldest_due
           from invoices i join customers c on c.id = i.customer_id
          where ${open}
          group by c.id order by balance desc limit 10`,
        [business.id],
      ),
      this.sql(
        `select count(*) as count, coalesce(sum(s.amount_due - s.amount_paid), 0) as amount
           from payment_schedules s join invoices i on i.id = s.invoice_id
          where s.business_id = ? and s.due_date < now()
            and s.status not in ('Paid', 'Cancelled')
            and i.status <> 'Voided'`,
        [business.id],
      ),
    ]);

    const order = ['current', '1-30', '31-60', '61-90', '90+'];
    const byBucket = new Map(aging.map((a) => [a.bucket, a]));

    return {
      asOf: new Date().toISOString(),
      totalOutstanding: num(aging.reduce((s, a) => s + Number(a.balance), 0)),
      aging: order.map((bucket) => ({
        bucket,
        invoiceCount: Number(byBucket.get(bucket)?.invoice_count ?? 0),
        balance: num(byBucket.get(bucket)?.balance),
      })),
      topDebtors: debtors.map((d) => ({
        customerId: Number(d.id),
        customerName: `${d.first_name} ${d.last_name}`.trim(),
        phone: d.phone,
        balance: num(d.balance),
        oldestDueDate: d.oldest_due
          ? new Date(d.oldest_due).toISOString()
          : undefined,
      })),
      overdueInstallments: Number(installments.count),
      overdueInstallmentAmount: num(installments.amount),
    };
  }

  async topItems(ggId: string, q: TopItemsQueryDto): Promise<TopItemDto[]> {
    const r = await this.range(ggId, q);
    const rows = await this.sql(
      `select oi.item_id, max(oi.item_name) as name, max(oi.item_sku) as sku,
              sum(oi.quantity) as quantity, sum(oi.line_total) as revenue,
              count(distinct oi.order_id) as order_count
         from order_items oi join orders o on o.id = oi.order_id
        where o.business_id = ? and o.status <> 'Cancelled'
          and ${this.inRange('o.created_at')}
        group by oi.item_id
        order by revenue desc
        limit ?`,
      [r.businessId, ...this.rangeParams(r), q.limit ?? 10],
    );

    return rows.map((row) => ({
      itemId: Number(row.item_id),
      name: row.name,
      sku: row.sku,
      quantity: Number(row.quantity),
      revenue: num(row.revenue),
      orderCount: Number(row.order_count),
    }));
  }

  async inventory(ggId: string): Promise<InventoryReportDto> {
    const business = await getTenantBusiness(this.em, ggId);
    const where = `business_id = ? and status <> 'Discontinued' and track_stock = true`;

    const [[totals], byCategory, [activeItems]] = await Promise.all([
      this.sql(
        `select coalesce(sum(total_stock), 0) as units,
                coalesce(sum(reserved_stock), 0) as reserved,
                coalesce(sum(total_stock * cost_price), 0) as cost_value,
                coalesce(sum(total_stock * coalesce(discount_price, selling_price)), 0) as retail_value,
                count(*) filter (where total_stock - reserved_stock <= minimum_stock
                                   and total_stock - reserved_stock > 0) as low,
                count(*) filter (where total_stock - reserved_stock <= 0) as out_of_stock
           from items where ${where}`,
        [business.id],
      ),
      this.sql(
        `select coalesce(nullif(category, ''), 'Uncategorised') as category,
                sum(total_stock) as units,
                sum(total_stock * cost_price) as cost_value,
                sum(total_stock * coalesce(discount_price, selling_price)) as retail_value
           from items where ${where}
          group by 1 order by cost_value desc`,
        [business.id],
      ),
      this.sql(
        `select count(*) as count from items
          where business_id = ? and status = 'Active'`,
        [business.id],
      ),
    ]);

    return {
      asOf: new Date().toISOString(),
      activeItems: Number(activeItems.count),
      totalUnits: Number(totals.units),
      reservedUnits: Number(totals.reserved),
      costValue: num(totals.cost_value),
      retailValue: num(totals.retail_value),
      lowStockItems: Number(totals.low),
      outOfStockItems: Number(totals.out_of_stock),
      byCategory: byCategory.map((c) => ({
        category: c.category,
        units: Number(c.units),
        costValue: num(c.cost_value),
        retailValue: num(c.retail_value),
      })),
    };
  }

  async expenses(
    ggId: string,
    q: ReportRangeQueryDto,
  ): Promise<ExpensesReportDto> {
    const r = await this.range(ggId, q);
    const [byCategory, [pending]] = await Promise.all([
      this.sql(
        `select category, count(*) as count, sum(amount) as amount
           from expenses
          where business_id = ? and status = 'approved'
            and ${this.inRange('coalesce(approved_at, created_at)')}
          group by category order by amount desc`,
        [r.businessId, ...this.rangeParams(r)],
      ),
      this.sql(
        `select count(*) as count, coalesce(sum(amount), 0) as amount
           from expenses where business_id = ? and status = 'pending'`,
        [r.businessId],
      ),
    ]);

    return {
      period: r.period,
      totalApproved: num(byCategory.reduce((s, c) => s + Number(c.amount), 0)),
      pendingCount: Number(pending.count),
      pendingAmount: num(pending.amount),
      byCategory: byCategory.map((c) => ({
        category: c.category,
        count: Number(c.count),
        amount: num(c.amount),
      })),
    };
  }

  private addDays(date: string, days: number): string {
    const d = new Date(`${date}T00:00:00Z`);

    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
  }

  private daysBetween(a: string, b: string): number {
    return (
      (Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000
    );
  }
}
