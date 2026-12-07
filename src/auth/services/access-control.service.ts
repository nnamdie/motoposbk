import { CreateRequestContext, EntityManager } from '@mikro-orm/core';
import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';

import { Business } from '../../business/entities/business.entity';
import {
  ALL_PERMISSIONS,
  DEFAULT_ROLES,
  permissionCategoryOf,
} from '../decorators/permissions.decorator';
import { Member } from '../entities/member.entity';
import { Permission } from '../entities/permission.entity';
import { Role } from '../entities/role.entity';
import { PermissionCategory } from '../enums/permission-category.enum';

@Injectable()
export class AccessControlService implements OnApplicationBootstrap {
  private readonly logger = new Logger(AccessControlService.name);

  constructor(private readonly em: EntityManager) {}

  async onApplicationBootstrap(): Promise<void> {
    if (process.env.NODE_ENV === 'test') return;
    try {
      await this.seedPermissions();
    } catch (error) {
      // Never block boot (e.g. migrations not yet applied)
      this.logger.warn(`Permission seeding skipped: ${error.message}`);
    }
  }

  /**
   * Make sure every permission key in the catalog exists in the database.
   * Safe to run repeatedly.
   */
  @CreateRequestContext()
  async seedPermissions(): Promise<number> {
    const existing = await this.em.find(Permission, {});
    const existingKeys = new Set(existing.map((p) => p.key));
    const validCategories = new Set<string>(Object.values(PermissionCategory));
    let created = 0;

    for (const key of ALL_PERMISSIONS) {
      if (existingKeys.has(key)) continue;
      const category = permissionCategoryOf(key);

      this.em.create(Permission, {
        key,
        name: this.humanize(key),
        category: (validCategories.has(category)
          ? category
          : PermissionCategory.BUSINESS) as PermissionCategory,
        isActive: true,
      });
      created++;
    }

    if (created > 0) {
      await this.em.flush();
      this.logger.log(`Seeded ${created} permission(s)`);
    }

    return created;
  }

  /**
   * Create the system roles for a business if they don't exist yet.
   */
  async ensureDefaultRoles(
    business: Business,
    em: EntityManager = this.em,
  ): Promise<Role[]> {
    const permissions = await em.find(Permission, {
      key: { $in: ALL_PERMISSIONS },
    });
    const byKey = new Map(permissions.map((p) => [p.key, p]));
    const roles: Role[] = [];

    for (const template of DEFAULT_ROLES) {
      let role: Role | null = await em.findOne(Role, {
        business,
        name: template.name,
      });

      if (!role) {
        role = em.create(Role, {
          business,
          name: template.name,
          description: template.description,
          isActive: true,
          isSystem: true,
        });
        for (const key of template.permissions) {
          const permission = byKey.get(key);

          if (permission) role.permissions.add(permission);
        }
      }
      roles.push(role);
    }

    await em.flush();
    return roles;
  }

  /**
   * Effective permission keys for a member. Owners hold every permission.
   * Expects roles, roles.permissions and directPermissions to be loaded.
   */
  resolvePermissions(member: Member): string[] {
    if (member.isOwner) return [...ALL_PERMISSIONS];

    const fromRoles = member.roles
      .getItems()
      .filter((role) => role.isActive)
      .flatMap((role) =>
        role.permissions
          .getItems()
          .filter((p) => p.isActive)
          .map((p) => p.key),
      );
    const direct = member.directPermissions
      .getItems()
      .filter((p) => p.isActive)
      .map((p) => p.key);

    return [...new Set([...fromRoles, ...direct])].sort();
  }

  private humanize(key: string): string {
    const [resource, action] = key.split('.');
    const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

    return `${cap(action)} ${resource}`;
  }
}
