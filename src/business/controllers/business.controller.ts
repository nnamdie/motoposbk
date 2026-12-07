import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseEnumPipe,
  Post,
  Put,
  UploadedFile,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import { ApiBaseResponse } from '@/common/decorators/base-response.decorator';

import {
  PERMISSIONS,
  RequirePermissions,
} from '../../auth/decorators/permissions.decorator';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../../auth/guards/permissions.guard';
import { TenantResolveGuard } from '../../auth/guards/tenant-resolve.guard';
import {
  AuthenticatedUser,
  CurrentUser,
} from '../../common/decorators/current-user.decorator';
import {
  GetTenantContext,
  TenantContext,
} from '../../common/decorators/tenant-context.decorator';
import { BaseResponseDto } from '../../common/models/base-response.dto';
import { ok } from '../../common/utils/response';
import { ImageUpload } from '../../storage/image-upload.decorator';
import { UploadedImage } from '../../storage/storage.service';
import { BusinessProfileResponseDto } from '../models/business-profile.response.dto';
import { UpdateBusinessProfileRequestDto } from '../models/update-business-profile.request.dto';
import { BusinessService } from '../services/business.service';

@ApiTags('Business')
@Controller('business/:businessGgId')
@UseGuards(TenantResolveGuard, JwtAuthGuard, PermissionsGuard)
@ApiBearerAuth()
export class BusinessController {
  constructor(private readonly businessService: BusinessService) {}

  @Get('profile')
  @RequirePermissions(PERMISSIONS.BUSINESS.VIEW)
  @ApiOperation({
    summary: 'Get business profile',
    description: 'Retrieve the current business profile information',
  })
  @ApiBaseResponse({
    status: 200,
    description: 'Business profile retrieved successfully',
    type: BusinessProfileResponseDto,
  })
  async getProfile(
    @GetTenantContext() tenantContext: TenantContext,
  ): Promise<BaseResponseDto<BusinessProfileResponseDto>> {
    const result = await this.businessService.getProfile(
      tenantContext.businessId,
    );

    return {
      success: true,
      data: result,
      timestamp: new Date().toISOString(),
    };
  }

  @Put('profile')
  @RequirePermissions(PERMISSIONS.BUSINESS.UPDATE)
  @ApiOperation({
    summary: 'Update business profile',
    description: 'Update the current business profile information',
  })
  @ApiBaseResponse({
    status: 200,
    description: 'Business profile updated successfully',
    type: BusinessProfileResponseDto,
  })
  async updateProfile(
    @GetTenantContext() tenantContext: TenantContext,
    @CurrentUser() currentUser: AuthenticatedUser,
    @Body() dto: UpdateBusinessProfileRequestDto,
  ): Promise<BaseResponseDto<BusinessProfileResponseDto>> {
    const result = await this.businessService.updateProfile(
      tenantContext.businessId,
      dto,
    );

    return {
      success: true,
      data: result,
      message: 'Business profile updated successfully',
      timestamp: new Date().toISOString(),
    };
  }

  @Post('profile/:kind')
  @RequirePermissions(PERMISSIONS.BUSINESS.UPDATE)
  @ImageUpload()
  @ApiOperation({
    summary: 'Upload logo or banner',
    description: 'kind is "logo" or "banner". JPEG, PNG or WebP up to 5MB.',
  })
  @ApiBaseResponse({ status: 201, type: BusinessProfileResponseDto })
  async uploadImage(
    @GetTenantContext() tenantContext: TenantContext,
    @Param('kind', new ParseEnumPipe({ logo: 'logo', banner: 'banner' }))
    kind: 'logo' | 'banner',
    @UploadedFile() file: UploadedImage,
  ): Promise<BaseResponseDto<BusinessProfileResponseDto>> {
    return ok(
      await this.businessService.setImage(tenantContext.businessId, kind, file),
      `Business ${kind} updated`,
    );
  }

  @Delete('profile/:kind')
  @RequirePermissions(PERMISSIONS.BUSINESS.UPDATE)
  @ApiOperation({ summary: 'Remove logo or banner' })
  @ApiBaseResponse({ status: 200, type: BusinessProfileResponseDto })
  async removeImage(
    @GetTenantContext() tenantContext: TenantContext,
    @Param('kind', new ParseEnumPipe({ logo: 'logo', banner: 'banner' }))
    kind: 'logo' | 'banner',
  ): Promise<BaseResponseDto<BusinessProfileResponseDto>> {
    return ok(
      await this.businessService.removeImage(tenantContext.businessId, kind),
      `Business ${kind} removed`,
    );
  }
}
