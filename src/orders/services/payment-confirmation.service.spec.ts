import { Invoice } from '../entities/invoice.entity';
import { Order } from '../entities/order.entity';
import { Payment } from '../entities/payment.entity';
import { InvoiceStatus } from '../enums/invoice-status.enum';
import { OrderStatus } from '../enums/order-status.enum';
import { PaymentMethod } from '../enums/payment-method.enum';
import { PaymentStatus } from '../enums/payment-status.enum';
import { PaymentType } from '../enums/payment-type.enum';
import { PaymentConfirmationService } from './payment-confirmation.service';

describe('PaymentConfirmationService', () => {
  let service: PaymentConfirmationService;
  let em: any;
  let scheduleService: any;
  let providerService: any;
  let invoice: Invoice;
  let order: Order;
  let completedPayments: Payment[];

  const makePayment = (over: Partial<Payment> = {}): Payment =>
    Object.assign(new Payment(), {
      id: 1,
      paymentNumber: 'PAY_1',
      amount: 1000,
      refundedAmount: 0,
      method: PaymentMethod.BANK_TRANSFER,
      type: PaymentType.ONE_TIME,
      isDownPayment: false,
      status: PaymentStatus.PENDING,
      invoice: { id: 10 },
      ...over,
    });

  beforeEach(() => {
    order = Object.assign(new Order(), {
      id: 20,
      orderNumber: 'ORD_1',
      status: OrderStatus.PENDING,
    });
    invoice = Object.assign(new Invoice(), {
      id: 10,
      total: 1000,
      paidAmount: 0,
      balanceAmount: 1000,
      status: InvoiceStatus.DRAFT,
      business: { ggId: 'ABC123' },
      order,
    });
    completedPayments = [];

    em = {
      flush: jest.fn(),
      findOneOrFail: jest.fn().mockResolvedValue(invoice),
      findOne: jest.fn().mockResolvedValue(order),
      find: jest
        .fn()
        .mockImplementation(() => Promise.resolve(completedPayments)),
    };
    scheduleService = {
      distributePayment: jest.fn().mockResolvedValue({
        appliedAmount: 0,
        excessAmount: 0,
        updatedSchedules: [],
        invoiceFullyPaid: false,
      }),
    };
    providerService = { verifyPaymentWith: jest.fn() };
    service = new PaymentConfirmationService(
      em,
      scheduleService,
      providerService,
    );
  });

  describe('confirmFromProvider', () => {
    it('completes a pending payment and marks the invoice paid', async () => {
      const payment = makePayment();

      completedPayments = [payment];

      const { applied } = await service.confirmFromProvider(
        payment,
        { amount: 1000, transactionId: 'T1' },
        em,
      );

      expect(applied).toBe(true);
      expect(payment.status).toBe(PaymentStatus.COMPLETED);
      expect(payment.providerTransactionId).toBe('T1');
      expect(invoice.status).toBe(InvoiceStatus.PAID);
      expect(invoice.balanceAmount).toBe(0);
      expect(order.status).toBe(OrderStatus.CONFIRMED);
    });

    it('is idempotent for an already completed payment', async () => {
      const payment = makePayment({ status: PaymentStatus.COMPLETED });

      const { applied } = await service.confirmFromProvider(
        payment,
        { amount: 1000 },
        em,
      );

      expect(applied).toBe(false);
      expect(em.flush).not.toHaveBeenCalled();
    });

    it('records the amount actually received on underpayment', async () => {
      const payment = makePayment();

      completedPayments = [payment];

      await service.confirmFromProvider(payment, { amount: 600 }, em);

      expect(payment.amount).toBe(600);
      expect(payment.notes).toContain('Expected ₦1,000, received ₦600');
      expect(invoice.status).toBe(InvoiceStatus.PARTIAL_PAID);
      expect(invoice.balanceAmount).toBe(400);
      expect(order.status).toBe(OrderStatus.PENDING);
    });
  });

  describe('applyCompletedPayment', () => {
    it('spreads installment payments over the schedule', async () => {
      const payment = makePayment({
        type: PaymentType.INSTALLMENT,
        status: PaymentStatus.COMPLETED,
        amount: 300,
      });

      completedPayments = [payment];
      await service.applyCompletedPayment(payment, em);

      expect(scheduleService.distributePayment).toHaveBeenCalledWith(
        'ABC123',
        10,
        300,
      );
    });

    it('does not spread the down payment and confirms the order', async () => {
      const payment = makePayment({
        type: PaymentType.INSTALLMENT,
        isDownPayment: true,
        status: PaymentStatus.COMPLETED,
        amount: 300,
      });

      completedPayments = [payment];
      await service.applyCompletedPayment(payment, em);

      expect(scheduleService.distributePayment).not.toHaveBeenCalled();
      expect(invoice.paidAmount).toBe(300);
      expect(invoice.status).toBe(InvoiceStatus.PARTIAL_PAID);
      expect(order.status).toBe(OrderStatus.CONFIRMED);
    });

    it('nets refunds out of the paid amount', async () => {
      const payment = makePayment({
        status: PaymentStatus.COMPLETED,
        amount: 1000,
        refundedAmount: 250,
      });

      completedPayments = [payment];
      await service.applyCompletedPayment(payment, em);

      expect(invoice.paidAmount).toBe(750);
      expect(invoice.balanceAmount).toBe(250);
    });
  });

  describe('markFailed', () => {
    it('only touches pending payments', async () => {
      const done = makePayment({ status: PaymentStatus.COMPLETED });

      await service.markFailed(done, PaymentStatus.CANCELLED, 'x', em);
      expect(done.status).toBe(PaymentStatus.COMPLETED);

      const pending = makePayment();

      await service.markFailed(pending, PaymentStatus.CANCELLED, 'expired', em);
      expect(pending.status).toBe(PaymentStatus.CANCELLED);
      expect(pending.failureReason).toBe('expired');
    });
  });
});
