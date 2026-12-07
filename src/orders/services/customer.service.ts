import { EntityManager } from '@mikro-orm/core';
import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { User } from '../../auth/entities/user.entity';
import { PaginatedQueryDto } from '../../common/models/paginated-query.dto';
import { Customer } from '../entities/customer.entity';
import { CustomerDetailResponseDto } from '../models/customer-detail.response.dto';
import { UpdateCustomerRequestDto } from '../models/update-customer.request.dto';

@Injectable()
export class CustomerService {
  constructor(private readonly em: EntityManager) {}

  async list(
    businessId: string,
    query: PaginatedQueryDto,
  ): Promise<{ customers: CustomerDetailResponseDto[]; total: number }> {
    const [customers, total] = await this.em.findAndCount(
      Customer,
      {
        business: { ggId: businessId },
        ...(query.search && {
          $or: [
            { firstName: { $ilike: `%${query.search}%` } },
            { lastName: { $ilike: `%${query.search}%` } },
            { phone: { $ilike: `%${query.search}%` } },
          ],
        }),
      },
      {
        limit: query.limit,
        offset: query.offset,
        orderBy: { createdAt: 'DESC' },
      },
    );
    const stats = await this.stats(customers.map((c) => c.id));

    return {
      customers: customers.map((c) => this.toResponse(c, stats.get(c.id))),
      total,
    };
  }

  async get(
    businessId: string,
    customerId: number,
  ): Promise<CustomerDetailResponseDto> {
    const customer = await this.find(businessId, customerId);
    const stats = await this.stats([customer.id]);

    return this.toResponse(customer, stats.get(customer.id));
  }

  async update(
    businessId: string,
    customerId: number,
    dto: UpdateCustomerRequestDto,
    user: User,
  ): Promise<CustomerDetailResponseDto> {
    const customer = await this.find(businessId, customerId);

    if (dto.phone && dto.phone !== customer.phone) {
      const clash = await this.em.findOne(Customer, {
        business: customer.business,
        phone: dto.phone,
        id: { $ne: customer.id },
      });

      if (clash) {
        throw new ConflictException(
          'Another customer already uses this phone number',
        );
      }
    }

    const { dateOfBirth, ...rest } = dto;

    Object.entries(rest).forEach(([key, value]) => {
      if (value !== undefined) (customer as any)[key] = value;
    });
    if (dateOfBirth !== undefined) customer.dateOfBirth = new Date(dateOfBirth);
    customer.updatedBy = user;

    await this.em.flush();
    return this.get(businessId, customerId);
  }

  private async find(businessId: string, customerId: number) {
    const customer = await this.em.findOne(Customer, {
      id: customerId,
      business: { ggId: businessId },
    });

    if (!customer) throw new NotFoundException('Customer not found');
    return customer;
  }

  /** One round trip for order/payment/balance stats of many customers */
  private async stats(ids: number[]) {
    const map = new Map<
      number,
      {
        orderCount: number;
        totalPaid: number;
        outstanding: number;
        lastOrderAt?: Date;
      }
    >();

    if (!ids.length) return map;

    const rows: any[] = await this.em.getConnection().execute(
      `select c.id,
          (select count(*) from orders o
             where o.customer_id = c.id and o.status <> 'Cancelled') as order_count,
          (select max(o.created_at) from orders o where o.customer_id = c.id) as last_order_at,
          (select coalesce(sum(p.amount - p.refunded_amount), 0) from payments p
             where p.customer_id = c.id and p.status in ('Completed', 'Refunded')) as total_paid,
          (select coalesce(sum(i.balance_amount), 0) from invoices i
             where i.customer_id = c.id and i.status <> 'Voided') as outstanding
        from customers c where c.id in (${ids.map(() => '?').join(',')})`,
      ids,
    );

    for (const r of rows) {
      map.set(Number(r.id), {
        orderCount: Number(r.order_count),
        totalPaid: Number(r.total_paid),
        outstanding: Number(r.outstanding),
        lastOrderAt: r.last_order_at ? new Date(r.last_order_at) : undefined,
      });
    }
    return map;
  }

  private toResponse(
    c: Customer,
    s?: {
      orderCount: number;
      totalPaid: number;
      outstanding: number;
      lastOrderAt?: Date;
    },
  ): CustomerDetailResponseDto {
    return {
      id: c.id,
      firstName: c.firstName,
      lastName: c.lastName,
      phone: c.phone,
      fullName: c.fullName,
      address: c.address,
      city: c.city,
      state: c.state,
      dateOfBirth: c.dateOfBirth
        ? new Date(c.dateOfBirth).toISOString().split('T')[0]
        : undefined,
      gender: c.gender,
      notes: c.notes,
      isActive: c.isActive,
      orderCount: s?.orderCount ?? 0,
      totalPaid: s?.totalPaid ?? 0,
      outstandingBalance: s?.outstanding ?? 0,
      lastOrderAt: s?.lastOrderAt?.toISOString(),
      createdAt: c.createdAt.toISOString(),
    };
  }
}
