import {
  Body,
  Controller,
  HttpCode,
  Param,
  Post,
  RawBodyRequest,
  Req,
} from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { Request } from 'express';

import { PaymentWebhookService } from '../services/payment-webhook.service';

/**
 * Public endpoint the payment providers call. Configure on the dashboard:
 *   Paystack:    {BASE_URL}/api/payments/webhooks/paystack
 *   Flutterwave: {BASE_URL}/api/payments/webhooks/flutterwave
 * Requests are authenticated by the provider signature, not a JWT.
 */
@ApiExcludeController()
@Controller('payments/webhooks')
export class PaymentWebhookController {
  constructor(private readonly webhookService: PaymentWebhookService) {}

  @Post(':provider')
  @HttpCode(200)
  async receive(
    @Param('provider') provider: string,
    @Req() req: RawBodyRequest<Request>,
    @Body() body: any,
  ) {
    const result = await this.webhookService.handle(
      provider,
      req.rawBody,
      req.headers,
      body,
    );

    return { received: true, ...result };
  }
}
