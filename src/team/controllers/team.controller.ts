import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import {
  PERMISSIONS,
  RequirePermissions,
} from '../../auth/decorators/permissions.decorator';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../../auth/guards/permissions.guard';
import { TenantResolveGuard } from '../../auth/guards/tenant-resolve.guard';
import { ApiBaseResponse } from '../../common/decorators/base-response.decorator';
import {
  AuthenticatedUser,
  CurrentUser,
} from '../../common/decorators/current-user.decorator';
import { BaseResponseDto } from '../../common/models/base-response.dto';
import { ok } from '../../common/utils/response';
import { InviteMemberRequestDto } from '../models/invite-member.request.dto';
import { MemberResponseDto } from '../models/member.response.dto';
import { PermissionResponseDto } from '../models/permission.response.dto';
import { RoleResponseDto } from '../models/role.response.dto';
import { UpdateMemberRequestDto } from '../models/update-member.request.dto';
import { UpsertRoleRequestDto } from '../models/upsert-role.request.dto';
import { TeamService } from '../services/team.service';

@ApiTags('Team')
@ApiBearerAuth()
@Controller('business/:businessGgId')
@UseGuards(TenantResolveGuard, JwtAuthGuard, PermissionsGuard)
export class TeamController {
  constructor(private readonly teamService: TeamService) {}

  @Get('permissions')
  @RequirePermissions(PERMISSIONS.ROLES.VIEW)
  @ApiOperation({ summary: 'Permission catalog for building roles' })
  async listPermissions(): Promise<BaseResponseDto<PermissionResponseDto[]>> {
    return ok(await this.teamService.listPermissions());
  }

  @Get('roles')
  @RequirePermissions(PERMISSIONS.ROLES.VIEW)
  @ApiOperation({ summary: 'List roles' })
  async listRoles(
    @Param('businessGgId') businessGgId: string,
  ): Promise<BaseResponseDto<RoleResponseDto[]>> {
    return ok(await this.teamService.listRoles(businessGgId));
  }

  @Post('roles')
  @RequirePermissions(PERMISSIONS.ROLES.MANAGE)
  @ApiOperation({ summary: 'Create a custom role' })
  @ApiBaseResponse({ status: 201, type: RoleResponseDto })
  async createRole(
    @Param('businessGgId') businessGgId: string,
    @CurrentUser() currentUser: AuthenticatedUser,
    @Body() dto: UpsertRoleRequestDto,
  ): Promise<BaseResponseDto<RoleResponseDto>> {
    return ok(
      await this.teamService.createRole(businessGgId, dto, currentUser.user),
      'Role created',
    );
  }

  @Put('roles/:roleId')
  @RequirePermissions(PERMISSIONS.ROLES.MANAGE)
  @ApiOperation({ summary: 'Update a role and its permissions' })
  @ApiBaseResponse({ status: 200, type: RoleResponseDto })
  async updateRole(
    @Param('businessGgId') businessGgId: string,
    @Param('roleId', ParseIntPipe) roleId: number,
    @CurrentUser() currentUser: AuthenticatedUser,
    @Body() dto: UpsertRoleRequestDto,
  ): Promise<BaseResponseDto<RoleResponseDto>> {
    return ok(
      await this.teamService.updateRole(
        businessGgId,
        roleId,
        dto,
        currentUser.user,
      ),
      'Role updated',
    );
  }

  @Delete('roles/:roleId')
  @HttpCode(200)
  @RequirePermissions(PERMISSIONS.ROLES.MANAGE)
  @ApiOperation({ summary: 'Delete an unused custom role' })
  async deleteRole(
    @Param('businessGgId') businessGgId: string,
    @Param('roleId', ParseIntPipe) roleId: number,
  ): Promise<BaseResponseDto<null>> {
    await this.teamService.deleteRole(businessGgId, roleId);
    return ok(null, 'Role deleted');
  }

  @Get('members')
  @RequirePermissions(PERMISSIONS.USERS.VIEW)
  @ApiOperation({ summary: 'List staff members' })
  async listMembers(
    @Param('businessGgId') businessGgId: string,
  ): Promise<BaseResponseDto<MemberResponseDto[]>> {
    return ok(await this.teamService.listMembers(businessGgId));
  }

  @Get('members/:memberId')
  @RequirePermissions(PERMISSIONS.USERS.VIEW)
  @ApiOperation({ summary: 'Get a staff member' })
  async getMember(
    @Param('businessGgId') businessGgId: string,
    @Param('memberId', ParseIntPipe) memberId: number,
  ): Promise<BaseResponseDto<MemberResponseDto>> {
    return ok(await this.teamService.getMember(businessGgId, memberId));
  }

  @Post('members')
  @RequirePermissions(PERMISSIONS.USERS.INVITE)
  @ApiOperation({
    summary: 'Add a staff member',
    description:
      'Creates the user account if the phone number is new, then adds them to this business with the given roles.',
  })
  @ApiBaseResponse({ status: 201, type: MemberResponseDto })
  async inviteMember(
    @Param('businessGgId') businessGgId: string,
    @CurrentUser() currentUser: AuthenticatedUser,
    @Body() dto: InviteMemberRequestDto,
  ): Promise<BaseResponseDto<MemberResponseDto>> {
    return ok(
      await this.teamService.inviteMember(businessGgId, dto, currentUser.user),
      'Member added',
    );
  }

  @Put('members/:memberId')
  @RequirePermissions(PERMISSIONS.USERS.MANAGE)
  @ApiOperation({
    summary: 'Update a member (position, status, roles, extra permissions)',
  })
  @ApiBaseResponse({ status: 200, type: MemberResponseDto })
  async updateMember(
    @Param('businessGgId') businessGgId: string,
    @Param('memberId', ParseIntPipe) memberId: number,
    @CurrentUser() currentUser: AuthenticatedUser,
    @Body() dto: UpdateMemberRequestDto,
  ): Promise<BaseResponseDto<MemberResponseDto>> {
    return ok(
      await this.teamService.updateMember(
        businessGgId,
        memberId,
        dto,
        currentUser.user,
      ),
      'Member updated',
    );
  }
}
