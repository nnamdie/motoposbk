import { MikroOrmModule } from '@mikro-orm/nestjs';
import { Module } from '@nestjs/common';

import { Business } from '../business/entities/business.entity';
import { Item } from '../inventory/entities/item.entity';
import { Reservation } from '../inventory/entities/reservation.entity';
import { StockEntry } from '../inventory/entities/stock-entry.entity';
import { CustomersController } from './controllers/customers.controller';
import { InvoicesController } from './controllers/invoices.controller';
import { OrdersController } from './controllers/orders.controller';
import { PaymentWebhookController } from './controllers/payment-webhook.controller';
import { PaymentsController } from './controllers/payments.controller';
import { Customer } from './entities/customer.entity';
import { Invoice } from './entities/invoice.entity';
import { Order } from './entities/order.entity';
import { OrderItem } from './entities/order-item.entity';
import { Payment } from './entities/payment.entity';
import { PaymentSchedule } from './entities/payment-schedule.entity';
import { WebhookEvent } from './entities/webhook-event.entity';
import {
  paymentProviderFactory,
  paymentProvidersFactory,
} from './factories/payment-provider.factory';
import { FlutterwaveProvider } from './providers/flutterwave-provider';
import { MockPaymentProvider } from './providers/mock-payment-provider';
import { PaystackProvider } from './providers/paystack-provider';
import { CustomerService } from './services/customer.service';
import { InvoiceService } from './services/invoice.service';
import { OrderLifecycleService } from './services/order-lifecycle.service';
import { OrdersService } from './services/orders.service';
import { PaymentConfirmationService } from './services/payment-confirmation.service';
import { PaymentProviderService } from './services/payment-provider.service';
import { PaymentScheduleService } from './services/payment-schedule.service';
import { PaymentWebhookService } from './services/payment-webhook.service';

@Module({
  imports: [
    MikroOrmModule.forFeature([
      Customer,
      Order,
      OrderItem,
      Invoice,
      Payment,
      PaymentSchedule,
      WebhookEvent,
      Item,
      Reservation,
      StockEntry,
      Business,
    ]),
  ],
  controllers: [
    OrdersController,
    InvoicesController,
    PaymentsController,
    PaymentWebhookController,
    CustomersController,
  ],
  providers: [
    OrdersService,
    InvoiceService,
    CustomerService,
    OrderLifecycleService,
    PaymentProviderService,
    PaymentScheduleService,
    PaymentConfirmationService,
    PaymentWebhookService,
    PaystackProvider,
    FlutterwaveProvider,
    MockPaymentProvider,
    paymentProvidersFactory,
    paymentProviderFactory,
  ],
  exports: [OrdersService, PaymentProviderService, PaymentConfirmationService],
})
export class OrdersModule {}
