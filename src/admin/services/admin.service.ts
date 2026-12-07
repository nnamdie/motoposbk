import { EntityManager } from '@mikro-orm/core';
import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';

import { Member } from '../../auth/entities/member.entity';
import { AccessControlService } from '../../auth/services/access-control.service';
import { Business } from '../../business/entities/business.entity';
import { BusinessStatus } from '../../business/enums/business-status.enum';
import { AdminBusinessResponseDto } from '../models/admin-business.response.dto';
import { ListBusinessesRequestDto } from '../models/list-businesses.request.dto';

@Injectable()
export class AdminService {
  private readonly logger = new Logger(AdminService.name);

  constructor(
    private readonly em: EntityManager,
    private readonly accessControl: AccessControlService,
  ) {}

  async listBusinesses(
    query: ListBusinessesRequestDto,
  ): Promise<{ businesses: AdminBusinessResponseDto[]; total: number }> {
    const [businesses, total] = await this.em.findAndCount(
      Business,
      {
        ...(query.status && { status: query.status }),
        ...(query.search && {
          $or: [
            { name: { $ilike: `%${query.search}%` } },
            { ggId: { $ilike: `%${query.search}%` } },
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

    const owners = await this.em.find(
      Member,
      { business: { $in: businesses }, isOwner: true },
      { populate: ['user'] },
    );

    return {
      businesses: businesses.map((b) =>
        this.toResponse(
          b,
          owners.find((o) => o.business.id === b.id),
        ),
      ),
      total,
    };
  }

  async approve(ggId: string, reason?: string) {
    return this.em.transactional(async (em) => {
      const business = await this.find(em, ggId);

      if (business.status === BusinessStatus.ACTIVE) {
        throw new BadRequestException('Business is already active');
      }

      business.status = BusinessStatus.ACTIVE;
      business.approvedAt = business.approvedAt || new Date();
      this.recordStatusReason(business, reason);

      await this.accessControl.seedPermissions();
      await this.accessControl.ensureDefaultRoles(business, em);
      await em.flush();

      this.logger.log(`Business ${ggId} approved`);
      return this.toResponse(business);
    });
  }

  async suspend(ggId: string, reason?: string) {
    const business = await this.find(this.em, ggId);

    if (business.status === BusinessStatus.SUSPENDED) {
      throw new BadRequestException('Business is already suspended');
    }

    business.status = BusinessStatus.SUSPENDED;
    this.recordStatusReason(business, reason);
    await this.em.flush();

    this.logger.warn(`Business ${ggId} suspended`);
    return this.toResponse(business);
  }

  private async find(em: EntityManager, ggId: string): Promise<Business> {
    const business = await em.findOne(Business, { ggId });

    if (!business) throw new NotFoundException('Business not found');
    return business;
  }

  private recordStatusReason(business: Business, reason?: string) {
    business.settings = {
      ...(business.settings || {}),
      statusReason: reason || null,
      statusChangedAt: new Date().toISOString(),
    };
  }

  private toResponse(
    business: Business,
    owner?: Member,
  ): AdminBusinessResponseDto {
    return {
      id: business.id,
      ggId: business.ggId,
      name: business.name,
      phone: business.phone,
      industry: business.industry,
      status: business.status,
      ownerName: owner?.user?.fullName,
      ownerPhone: owner?.user?.phone,
      approvedAt: business.approvedAt?.toISOString(),
      statusReason: business.settings?.statusReason || undefined,
      createdAt: business.createdAt.toISOString(),
    };
  }
}
