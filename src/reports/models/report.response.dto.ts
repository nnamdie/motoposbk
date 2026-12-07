import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class ReportPeriodDto {
  @ApiProperty({ example: '2026-01-01' }) from: string;
  @ApiProperty({ example: '2026-01-31' }) to: string;
  @ApiProperty({ example: 'Africa/Lagos' }) timezone: string;
}

export class BusinessSummaryReportDto {
  @ApiProperty() period: ReportPeriodDto;
  @ApiProperty() orderCount: number;
  @ApiProperty({ description: 'Total of non-cancelled orders placed' })
  grossSales: number;
  @ApiProperty() averageOrderValue: number;
  @ApiProperty() cancelledOrders: number;
  @ApiProperty({ description: 'Money received in the period' })
  paymentsReceived: number;
  @ApiProperty({ description: 'Money refunded in the period' })
  refunds: number;
  @ApiProperty() netCashIn: number;
  @ApiProperty({ description: 'Approved expenses in the period' })
  expenses: number;
  @ApiProperty({
    description:
      "Cost of goods delivered in the period, at each item's current cost price",
  })
  costOfGoodsSold: number;
  @ApiProperty({ description: 'Revenue from delivered orders in the period' })
  deliveredRevenue: number;
  @ApiProperty({ description: 'deliveredRevenue - costOfGoodsSold - expenses' })
  estimatedProfit: number;
  @ApiProperty({ description: 'Unpaid balance on all open invoices (today)' })
  outstandingReceivables: number;
}

export class SalesPointDto {
  @ApiProperty({ example: '2026-01-05' }) period: string;
  @ApiProperty() orderCount: number;
  @ApiProperty() sales: number;
  @ApiProperty() paymentsReceived: number;
}

export class SalesReportDto {
  @ApiProperty() period: ReportPeriodDto;
  @ApiProperty() groupBy: string;
  @ApiProperty({ type: [SalesPointDto] }) series: SalesPointDto[];
}

export class PaymentMethodBreakdownDto {
  @ApiProperty() method: string;
  @ApiProperty() count: number;
  @ApiProperty() amount: number;
  @ApiProperty() refunded: number;
}

export class PaymentsReportDto {
  @ApiProperty() period: ReportPeriodDto;
  @ApiProperty({ type: [PaymentMethodBreakdownDto] })
  byMethod: PaymentMethodBreakdownDto[];
  @ApiProperty() pendingTransfers: number;
  @ApiProperty() pendingTransferAmount: number;
}

export class AgingBucketDto {
  @ApiProperty({ example: '1-30' }) bucket: string;
  @ApiProperty() invoiceCount: number;
  @ApiProperty() balance: number;
}

export class ReceivableDebtorDto {
  @ApiProperty() customerId: number;
  @ApiProperty() customerName: string;
  @ApiProperty() phone: string;
  @ApiProperty() balance: number;
  @ApiPropertyOptional() oldestDueDate?: string;
}

export class ReceivablesReportDto {
  @ApiProperty() asOf: string;
  @ApiProperty() totalOutstanding: number;
  @ApiProperty({ type: [AgingBucketDto] }) aging: AgingBucketDto[];
  @ApiProperty({ type: [ReceivableDebtorDto] })
  topDebtors: ReceivableDebtorDto[];
  @ApiProperty({ description: 'Installments past due and not fully paid' })
  overdueInstallments: number;
  @ApiProperty() overdueInstallmentAmount: number;
}

export class TopItemDto {
  @ApiProperty() itemId: number;
  @ApiProperty() name: string;
  @ApiProperty() sku: string;
  @ApiProperty() quantity: number;
  @ApiProperty() revenue: number;
  @ApiProperty() orderCount: number;
}

export class InventoryCategoryValueDto {
  @ApiProperty() category: string;
  @ApiProperty() units: number;
  @ApiProperty() costValue: number;
  @ApiProperty() retailValue: number;
}

export class InventoryReportDto {
  @ApiProperty() asOf: string;
  @ApiProperty() activeItems: number;
  @ApiProperty() totalUnits: number;
  @ApiProperty() reservedUnits: number;
  @ApiProperty() costValue: number;
  @ApiProperty() retailValue: number;
  @ApiProperty() lowStockItems: number;
  @ApiProperty() outOfStockItems: number;
  @ApiProperty({ type: [InventoryCategoryValueDto] })
  byCategory: InventoryCategoryValueDto[];
}

export class ExpenseCategoryTotalDto {
  @ApiProperty() category: string;
  @ApiProperty() count: number;
  @ApiProperty() amount: number;
}

export class ExpensesReportDto {
  @ApiProperty() period: ReportPeriodDto;
  @ApiProperty() totalApproved: number;
  @ApiProperty() pendingCount: number;
  @ApiProperty() pendingAmount: number;
  @ApiProperty({ type: [ExpenseCategoryTotalDto] })
  byCategory: ExpenseCategoryTotalDto[];
}
