import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Put,
  Query,
  UploadedFile,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';

import { ApiPaginatedResponse } from '@/common/decorators/api-paginated-response.decorator';
import { ApiBaseResponse } from '@/common/decorators/base-response.decorator';
import { ok, paginated } from '@/common/utils/response';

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
import {
  BaseResponseDto,
  PaginatedResponseDto,
} from '../../common/models/base-response.dto';
import { PaginatedQueryDto } from '../../common/models/paginated-query.dto';
import { ImageUpload } from '../../storage/image-upload.decorator';
import { UploadedImage } from '../../storage/storage.service';
import { AddStockRequestDto } from '../models/add-stock.request.dto';
import { CreateItemRequestDto } from '../models/create-item.request.dto';
import { CreateReservationRequestDto } from '../models/create-reservation.request.dto';
import { ItemResponseDto } from '../models/item.response.dto';
import { ListReservationsRequestDto } from '../models/list-reservations.request.dto';
import { RemoveItemImageRequestDto } from '../models/remove-item-image.request.dto';
import { ReservationResponseDto } from '../models/reservation.response.dto';
import { StockEntryResponseDto } from '../models/stock-entry.response.dto';
import { UpdateItemRequestDto } from '../models/update-item.request.dto';
import { InventoryService } from '../services/inventory.service';

@ApiTags('Inventory')
@Controller('business/:businessGgId/inventory')
@UseGuards(TenantResolveGuard, JwtAuthGuard, PermissionsGuard)
@ApiBearerAuth()
export class InventoryController {
  constructor(private readonly inventoryService: InventoryService) {}

  @Post('items')
  @RequirePermissions(PERMISSIONS.ITEMS.CREATE)
  @ApiOperation({
    summary: 'Create new item',
    description: 'Create a new inventory item with auto-generated SKU',
  })
  @ApiResponse({
    status: 201,
    description: 'Item created successfully',
    type: ItemResponseDto,
  })
  async createItem(
    @GetTenantContext() tenantContext: TenantContext,
    @CurrentUser() currentUser: AuthenticatedUser,
    @Body() dto: CreateItemRequestDto,
  ): Promise<BaseResponseDto<ItemResponseDto>> {
    const result = await this.inventoryService.createItem(
      tenantContext.businessId,
      dto,
      currentUser.user,
    );

    return {
      success: true,
      data: result,
      message: 'Item created successfully',
      timestamp: new Date().toISOString(),
    };
  }

  @Get('items')
  @RequirePermissions(PERMISSIONS.ITEMS.VIEW)
  @ApiOperation({
    summary: 'Get items',
    description: 'Retrieve paginated list of inventory items',
  })
  @ApiPaginatedResponse({
    status: 200,
    type: ItemResponseDto,
    description: 'Items retrieved successfully',
  })
  async getItems(
    @GetTenantContext() tenantContext: TenantContext,
    @Query() query: PaginatedQueryDto,
  ): Promise<PaginatedResponseDto<ItemResponseDto>> {
    const { items, total } = await this.inventoryService.getItems(
      tenantContext.businessId,
      query,
    );

    return {
      success: true,
      data: items,
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / query.limit),
        hasNextPage: query.page < Math.ceil(total / query.limit),
        hasPreviousPage: query.page > 1,
      },
      timestamp: new Date().toISOString(),
    };
  }

  @Get('items/:itemId')
  @RequirePermissions(PERMISSIONS.ITEMS.VIEW)
  @ApiOperation({
    summary: 'Get item by ID',
    description: 'Retrieve a specific inventory item by ID',
  })
  @ApiResponse({
    status: 200,
    description: 'Item retrieved successfully',
    type: ItemResponseDto,
  })
  async getItemById(
    @GetTenantContext() tenantContext: TenantContext,
    @Param('itemId', ParseIntPipe) itemId: number,
  ): Promise<BaseResponseDto<ItemResponseDto>> {
    const result = await this.inventoryService.getItemById(
      tenantContext.businessId,
      itemId,
    );

    return {
      success: true,
      data: result,
      timestamp: new Date().toISOString(),
    };
  }

  @Post('items/:itemId/stock')
  @RequirePermissions(PERMISSIONS.INVENTORY.MANAGE)
  @ApiOperation({
    summary: 'Add stock to item',
    description:
      'Add or adjust stock for an inventory item with automatic reservation fulfillment',
  })
  @ApiResponse({
    status: 201,
    description: 'Stock added successfully',
    type: StockEntryResponseDto,
  })
  async addStock(
    @GetTenantContext() tenantContext: TenantContext,
    @CurrentUser() currentUser: AuthenticatedUser,
    @Param('itemId', ParseIntPipe) itemId: number,
    @Body() dto: AddStockRequestDto,
  ): Promise<BaseResponseDto<StockEntryResponseDto>> {
    const result = await this.inventoryService.addStock(
      tenantContext.businessId,
      itemId,
      dto,
      currentUser.user,
    );

    return {
      success: true,
      data: result,
      message: 'Stock updated successfully',
      timestamp: new Date().toISOString(),
    };
  }

  @Post('reservations')
  @RequirePermissions(PERMISSIONS.INVENTORY.MANAGE)
  @ApiOperation({
    summary: 'Create reservation',
    description: 'Create a stock reservation (pre-order) for an item',
  })
  @ApiResponse({
    status: 201,
    description: 'Reservation created successfully',
  })
  async createReservation(
    @GetTenantContext() tenantContext: TenantContext,
    @CurrentUser() currentUser: AuthenticatedUser,
    @Body() dto: CreateReservationRequestDto,
  ): Promise<BaseResponseDto<ReservationResponseDto>> {
    const result = await this.inventoryService.createReservation(
      tenantContext.businessId,
      dto,
      currentUser.user,
    );

    return {
      success: true,
      data: result,
      message: 'Reservation created successfully',
      timestamp: new Date().toISOString(),
    };
  }

  @Put('items/:itemId')
  @RequirePermissions(PERMISSIONS.ITEMS.UPDATE)
  @ApiOperation({
    summary: 'Update item details, pricing or status',
    description: 'Stock levels change only through stock entries.',
  })
  @ApiBaseResponse({ status: 200, type: ItemResponseDto })
  async updateItem(
    @GetTenantContext() tenantContext: TenantContext,
    @CurrentUser() currentUser: AuthenticatedUser,
    @Param('itemId', ParseIntPipe) itemId: number,
    @Body() dto: UpdateItemRequestDto,
  ): Promise<BaseResponseDto<ItemResponseDto>> {
    return ok(
      await this.inventoryService.updateItem(
        tenantContext.businessId,
        itemId,
        dto,
        currentUser.user,
      ),
      'Item updated',
    );
  }

  @Post('items/:itemId/images')
  @RequirePermissions(PERMISSIONS.ITEMS.UPDATE)
  @ImageUpload()
  @ApiOperation({
    summary: 'Upload an item photo',
    description: 'JPEG, PNG or WebP up to 5MB, at most 10 photos per item.',
  })
  @ApiBaseResponse({ status: 201, type: ItemResponseDto })
  async addItemImage(
    @GetTenantContext() tenantContext: TenantContext,
    @CurrentUser() currentUser: AuthenticatedUser,
    @Param('itemId', ParseIntPipe) itemId: number,
    @UploadedFile() file: UploadedImage,
  ): Promise<BaseResponseDto<ItemResponseDto>> {
    return ok(
      await this.inventoryService.addItemImage(
        tenantContext.businessId,
        itemId,
        file,
        currentUser.user,
      ),
      'Image added',
    );
  }

  @Delete('items/:itemId/images')
  @RequirePermissions(PERMISSIONS.ITEMS.UPDATE)
  @ApiOperation({ summary: 'Remove an item photo' })
  @ApiBaseResponse({ status: 200, type: ItemResponseDto })
  async removeItemImage(
    @GetTenantContext() tenantContext: TenantContext,
    @CurrentUser() currentUser: AuthenticatedUser,
    @Param('itemId', ParseIntPipe) itemId: number,
    @Body() dto: RemoveItemImageRequestDto,
  ): Promise<BaseResponseDto<ItemResponseDto>> {
    return ok(
      await this.inventoryService.removeItemImage(
        tenantContext.businessId,
        itemId,
        dto.url,
        currentUser.user,
      ),
      'Image removed',
    );
  }

  @Delete('items/:itemId')
  @RequirePermissions(PERMISSIONS.ITEMS.DELETE)
  @ApiOperation({
    summary: 'Discontinue an item',
    description:
      'Soft delete. The item disappears from listings but past orders keep it.',
  })
  @ApiBaseResponse({ status: 200, type: ItemResponseDto })
  async discontinueItem(
    @GetTenantContext() tenantContext: TenantContext,
    @CurrentUser() currentUser: AuthenticatedUser,
    @Param('itemId', ParseIntPipe) itemId: number,
  ): Promise<BaseResponseDto<ItemResponseDto>> {
    return ok(
      await this.inventoryService.discontinueItem(
        tenantContext.businessId,
        itemId,
        currentUser.user,
      ),
      'Item discontinued',
    );
  }

  @Get('items/:itemId/stock')
  @RequirePermissions(PERMISSIONS.INVENTORY.VIEW)
  @ApiOperation({ summary: 'Stock movement history for an item' })
  @ApiPaginatedResponse({ status: 200, type: StockEntryResponseDto })
  async getStockHistory(
    @GetTenantContext() tenantContext: TenantContext,
    @Param('itemId', ParseIntPipe) itemId: number,
    @Query() query: PaginatedQueryDto,
  ): Promise<PaginatedResponseDto<StockEntryResponseDto>> {
    const { entries, total } = await this.inventoryService.getStockHistory(
      tenantContext.businessId,
      itemId,
      query,
    );

    return paginated(entries, total, query);
  }

  @Get('low-stock')
  @RequirePermissions(PERMISSIONS.INVENTORY.VIEW)
  @ApiOperation({ summary: 'Active items at or below their reorder level' })
  async getLowStock(
    @GetTenantContext() tenantContext: TenantContext,
  ): Promise<BaseResponseDto<ItemResponseDto[]>> {
    return ok(
      await this.inventoryService.getLowStockItems(tenantContext.businessId),
    );
  }

  @Get('reservations')
  @RequirePermissions(PERMISSIONS.INVENTORY.VIEW)
  @ApiOperation({ summary: 'List reservations (pre-orders waiting for stock)' })
  @ApiPaginatedResponse({ status: 200, type: ReservationResponseDto })
  async listReservations(
    @GetTenantContext() tenantContext: TenantContext,
    @Query() query: ListReservationsRequestDto,
  ): Promise<PaginatedResponseDto<ReservationResponseDto>> {
    const { reservations, total } =
      await this.inventoryService.listReservations(
        tenantContext.businessId,
        query,
      );

    return paginated(reservations, total, query);
  }

  @Post('reservations/:reservationId/cancel')
  @RequirePermissions(PERMISSIONS.INVENTORY.MANAGE)
  @ApiOperation({
    summary: 'Cancel a manual reservation and release its stock',
  })
  @ApiBaseResponse({ status: 201, type: ReservationResponseDto })
  async cancelReservation(
    @GetTenantContext() tenantContext: TenantContext,
    @Param('reservationId', ParseIntPipe) reservationId: number,
  ): Promise<BaseResponseDto<ReservationResponseDto>> {
    return ok(
      await this.inventoryService.cancelReservation(
        tenantContext.businessId,
        reservationId,
      ),
      'Reservation cancelled',
    );
  }
}
