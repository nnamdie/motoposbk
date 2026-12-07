import { EntityManager } from '@mikro-orm/core';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { ALL_PERMISSIONS } from '../../auth/decorators/permissions.decorator';
import { Member } from '../../auth/entities/member.entity';
import { Permission } from '../../auth/entities/permission.entity';
import { Role } from '../../auth/entities/role.entity';
import { User } from '../../auth/entities/user.entity';
import { MemberStatus } from '../../auth/enums/member-status.enum';
import { AccessControlService } from '../../auth/services/access-control.service';
import { getTenantBusiness } from '../../common/utils/tenant';
import { InviteMemberRequestDto } from '../models/invite-member.request.dto';
import { MemberResponseDto } from '../models/member.response.dto';
import { PermissionResponseDto } from '../models/permission.response.dto';
import { RoleResponseDto } from '../models/role.response.dto';
import { UpdateMemberRequestDto } from '../models/update-member.request.dto';
import { UpsertRoleRequestDto } from '../models/upsert-role.request.dto';

const MEMBER_POPULATE = [
  'user',
  'roles',
  'roles.permissions',
  'directPermissions',
] as const;

@Injectable()
export class TeamService {
  constructor(
    private readonly em: EntityManager,
    private readonly accessControl: AccessControlService,
  ) {}

  // ---------------------------------------------------------------- catalog

  async listPermissions(): Promise<PermissionResponseDto[]> {
    const permissions = await this.em.find(
      Permission,
      { key: { $in: ALL_PERMISSIONS }, isActive: true },
      { orderBy: { key: 'ASC' } },
    );

    return permissions.map((p) => ({
      key: p.key,
      name: p.name,
      category: p.category,
      description: p.description,
    }));
  }

  // ------------------------------------------------------------------ roles

  async listRoles(businessId: string): Promise<RoleResponseDto[]> {
    const roles = await this.em.find(
      Role,
      { business: { ggId: businessId } },
      { populate: ['permissions', 'members'], orderBy: { name: 'ASC' } },
    );

    return roles.map((r) => this.toRoleResponse(r));
  }

  async createRole(
    businessId: string,
    dto: UpsertRoleRequestDto,
    actor: User,
  ): Promise<RoleResponseDto> {
    const business = await getTenantBusiness(this.em, businessId);
    const duplicate = await this.em.findOne(Role, {
      business,
      name: dto.name,
    });

    if (duplicate) {
      throw new ConflictException(`Role '${dto.name}' already exists`);
    }

    const role = this.em.create(Role, {
      business,
      name: dto.name,
      description: dto.description,
      isActive: dto.isActive ?? true,
      isSystem: false,
      createdBy: actor,
    });

    role.permissions.set(await this.loadPermissions(dto.permissions));
    await this.em.flush();

    return this.toRoleResponse(role, 0);
  }

  async updateRole(
    businessId: string,
    roleId: number,
    dto: UpsertRoleRequestDto,
    actor: User,
  ): Promise<RoleResponseDto> {
    const role = await this.findRole(businessId, roleId);

    if (role.isSystem && dto.name !== role.name) {
      throw new BadRequestException('System roles cannot be renamed');
    }

    if (dto.name !== role.name) {
      const duplicate = await this.em.findOne(Role, {
        business: role.business,
        name: dto.name,
        id: { $ne: role.id },
      });

      if (duplicate) {
        throw new ConflictException(`Role '${dto.name}' already exists`);
      }
    }

    role.name = dto.name;
    role.description = dto.description;
    if (dto.isActive !== undefined) role.isActive = dto.isActive;
    role.updatedBy = actor;
    role.permissions.set(await this.loadPermissions(dto.permissions));
    await this.em.flush();

    return this.toRoleResponse(role);
  }

  async deleteRole(businessId: string, roleId: number): Promise<void> {
    const role = await this.findRole(businessId, roleId);

    if (role.isSystem) {
      throw new BadRequestException('System roles cannot be deleted');
    }
    if (role.members.count() > 0) {
      throw new BadRequestException(
        'Role is still assigned to members. Unassign it first.',
      );
    }

    await this.em.removeAndFlush(role);
  }

  // ---------------------------------------------------------------- members

  async listMembers(businessId: string): Promise<MemberResponseDto[]> {
    const members = await this.em.find(
      Member,
      { business: { ggId: businessId } },
      { populate: MEMBER_POPULATE, orderBy: { createdAt: 'ASC' } },
    );

    return members.map((m) => this.toMemberResponse(m));
  }

  async getMember(
    businessId: string,
    memberId: number,
  ): Promise<MemberResponseDto> {
    return this.toMemberResponse(await this.findMember(businessId, memberId));
  }

  async inviteMember(
    businessId: string,
    dto: InviteMemberRequestDto,
    actor: User,
  ): Promise<MemberResponseDto> {
    return this.em.transactional(async (em) => {
      const business = await getTenantBusiness(em, businessId);
      let user = await em.findOne(User, { phone: dto.phone });

      if (user) {
        const existing = await em.findOne(Member, { user, business });

        if (existing) {
          throw new ConflictException(
            'This person is already a member of the business',
          );
        }
      } else {
        if (!dto.password) {
          throw new BadRequestException(
            'A password is required for people without an account',
          );
        }
        user = em.create(User, {
          firstName: dto.firstName,
          lastName: dto.lastName,
          phone: dto.phone,
          password: dto.password,
          isActive: true,
        });
      }

      const member = em.create(Member, {
        user,
        business,
        position: dto.position,
        status: MemberStatus.ACTIVE,
        isOwner: false,
        joinedAt: new Date(),
        createdBy: actor,
      });

      if (dto.roleIds?.length) {
        member.roles.set(await this.loadRoles(em, businessId, dto.roleIds));
      }

      await em.flush();
      await em.populate(member, MEMBER_POPULATE);

      return this.toMemberResponse(member);
    });
  }

  async updateMember(
    businessId: string,
    memberId: number,
    dto: UpdateMemberRequestDto,
    actor: User,
  ): Promise<MemberResponseDto> {
    const member = await this.findMember(businessId, memberId);

    if (
      member.isOwner &&
      (dto.status || dto.roleIds || dto.directPermissions)
    ) {
      throw new ForbiddenException(
        "The owner's status and permissions cannot be changed",
      );
    }
    if (member.user.id === actor.id && dto.status) {
      throw new ForbiddenException('You cannot change your own status');
    }

    if (dto.position !== undefined) member.position = dto.position;
    if (dto.status) {
      member.status = dto.status;
      member.leftAt =
        dto.status === MemberStatus.ACTIVE ? undefined : new Date();
    }
    if (dto.roleIds) {
      member.roles.set(await this.loadRoles(this.em, businessId, dto.roleIds));
    }
    if (dto.directPermissions) {
      member.directPermissions.set(
        await this.loadPermissions(dto.directPermissions),
      );
    }
    member.updatedBy = actor;

    await this.em.flush();
    await this.em.populate(member, ['roles.permissions']);

    return this.toMemberResponse(member);
  }

  // ---------------------------------------------------------------- helpers

  private async findRole(businessId: string, roleId: number): Promise<Role> {
    const role = await this.em.findOne(
      Role,
      { id: roleId, business: { ggId: businessId } },
      { populate: ['permissions', 'members'] },
    );

    if (!role) throw new NotFoundException('Role not found');
    return role;
  }

  private async findMember(
    businessId: string,
    memberId: number,
  ): Promise<Member> {
    const member = await this.em.findOne(
      Member,
      { id: memberId, business: { ggId: businessId } },
      { populate: MEMBER_POPULATE },
    );

    if (!member) throw new NotFoundException('Member not found');
    return member;
  }

  private async loadRoles(
    em: EntityManager,
    businessId: string,
    roleIds: number[],
  ): Promise<Role[]> {
    const ids = [...new Set(roleIds)];
    const roles = await em.find(
      Role,
      { id: { $in: ids }, business: { ggId: businessId } },
      { populate: ['permissions'] },
    );

    if (roles.length !== ids.length) {
      throw new BadRequestException('One or more roles were not found');
    }
    return roles;
  }

  private async loadPermissions(keys: string[]): Promise<Permission[]> {
    const unique = [...new Set(keys)];
    const unknown = unique.filter((k) => !ALL_PERMISSIONS.includes(k));

    if (unknown.length) {
      throw new BadRequestException(
        `Unknown permission(s): ${unknown.join(', ')}`,
      );
    }

    await this.accessControl.seedPermissions();
    return unique.length
      ? this.em.find(Permission, { key: { $in: unique } })
      : [];
  }

  private toRoleResponse(role: Role, memberCount?: number): RoleResponseDto {
    return {
      id: role.id,
      name: role.name,
      description: role.description,
      isActive: role.isActive,
      isSystem: role.isSystem,
      permissions: role.permissions
        .getItems()
        .map((p) => p.key)
        .sort(),
      memberCount:
        memberCount ??
        (role.members.isInitialized() ? role.members.count() : 0),
    };
  }

  private toMemberResponse(member: Member): MemberResponseDto {
    return {
      id: member.id,
      userId: member.user.id,
      firstName: member.user.firstName,
      lastName: member.user.lastName,
      phone: member.user.phone,
      position: member.position,
      status: member.status,
      isOwner: member.isOwner,
      roles: member.roles.getItems().map((r) => ({ id: r.id, name: r.name })),
      directPermissions: member.directPermissions
        .getItems()
        .map((p) => p.key)
        .sort(),
      effectivePermissions: this.accessControl.resolvePermissions(member),
      joinedAt: member.joinedAt?.toISOString(),
      lastLoginAt: member.user.lastLoginAt?.toISOString(),
    };
  }
}
