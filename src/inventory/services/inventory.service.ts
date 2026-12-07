import {
  CreateRequestContext,
  EntityManager,
  EntityRepository,
  LockMode,
} from '@mikro-orm/core';
import { InjectRepository } from '@mikro-orm/nestjs';
import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';

import { User } from '../../auth/entities/user.entity';
import { PaginatedQueryDto } from '../../common/models/paginated-query.dto';
import { generateSKU } from '../../common/utils/helpers';
import { getTenantBusiness } from '../../common/utils/tenant';
import { StorageService, UploadedImage } from '../../storage/storage.service';
import { Item } from '../entities/item.entity';
import { ItemAttribute } from '../entities/item-attribute.entity';
import { Reservation } from '../entities/reservation.entity';
import { StockEntry } from '../entities/stock-entry.entity';
import { ItemStatus } from '../enums/item-status.enum';
import { ReservationStatus } from '../enums/reservation-status.enum';
import { StockEntryStatus } from '../enums/stock-entry-status.enum';
import { StockEntryType } from '../enums/stock-entry-type.enum';
import { AddStockRequestDto } from '../models/add-stock.request.dto';
import { CreateItemRequestDto } from '../models/create-item.request.dto';
import { CreateReservationRequestDto } from '../models/create-reservation.request.dto';
import { ItemResponseDto } from '../models/item.response.dto';
import { ListReservationsRequestDto } from '../models/list-reservations.request.dto';
import { ReservationResponseDto } from '../models/reservation.response.dto';
import { StockEntryResponseDto } from '../models/stock-entry.response.dto';
import { UpdateItemRequestDto } from '../models/update-item.request.dto';

const MAX_ITEM_IMAGES = 10;

@Injectable()
export class InventoryService {
  private readonly logger = new Logger(InventoryService.name);

  constructor(
    @InjectRepository(Item)
    private readonly itemRepository: EntityRepository<Item>,
    @InjectRepository(ItemAttribute)
    private readonly itemAttributeRepository: EntityRepository<ItemAttribute>,
    @InjectRepository(StockEntry)
    private readonly stockEntryRepository: EntityRepository<StockEntry>,
    @InjectRepository(Reservation)
    private readonly reservationRepository: EntityRepository<Reservation>,
    private readonly em: EntityManager,
    private readonly storage: StorageService,
  ) {}

  async createItem(
    businessId: string,
    dto: CreateItemRequestDto,
    createdBy: User,
  ): Promise<ItemResponseDto> {
    const business = await getTenantBusiness(this.em, businessId);
    const attributeData = (dto.attributes || []).map((a) => ({
      name: a.name,
      value: a.value,
    }));

    const item = this.itemRepository.create({
      business,
      sku: generateSKU(dto.name, dto.modelNo, attributeData),
      name: dto.name,
      modelNo: dto.modelNo,
      description: dto.description,
      category: dto.category,
      brand: dto.brand,
      images: dto.images,
      costPrice: dto.costPrice,
      sellingPrice: dto.sellingPrice,
      discountPrice: dto.discountPrice,
      unit: dto.unit,
      minimumStock: dto.minimumStock || 0,
      trackStock: dto.trackStock ?? true,
      allowPreOrder: dto.allowPreOrder ?? false,
      barcode: dto.barcode,
      createdBy,
    });

    for (const attrDto of dto.attributes || []) {
      this.itemAttributeRepository.create({
        business,
        item,
        name: attrDto.name,
        value: attrDto.value,
        dataType: attrDto.dataType || 'string',
        displayOrder: attrDto.displayOrder,
        isActive: attrDto.isActive ?? true,
        createdBy,
      });
    }

    await this.em.flush();

    // Reload item with attributes
    await this.em.populate(item, ['attributes']);

    return this.mapToItemResponse(item);
  }

  async getItems(
    businessId: string,
    query: PaginatedQueryDto,
  ): Promise<{ items: ItemResponseDto[]; total: number }> {
    const filter: any = { business: { ggId: businessId } };
    const [items, total] = await this.itemRepository.findAndCount(
      {
        ...filter,
        status: { $ne: ItemStatus.DISCONTINUED },
        ...(query.search && {
          $or: [
            { name: { $ilike: `%${query.search}%` } },
            { sku: { $ilike: `%${query.search}%` } },
            { modelNo: { $ilike: `%${query.search}%` } },
            { brand: { $ilike: `%${query.search}%` } },
            { category: { $ilike: `%${query.search}%` } },
          ],
        }),
      },
      {
        limit: query.limit,
        offset: query.offset,
        orderBy: { [query.sortBy]: query.sortOrder },
        populate: ['attributes'],
      },
    );

    return {
      items: items.map((item) => this.mapToItemResponse(item)),
      total,
    };
  }

  async getItemById(
    businessId: string,
    itemId: number,
  ): Promise<ItemResponseDto> {
    const item = await this.itemRepository.findOne(
      {
        id: itemId,
        business: { ggId: businessId },
      },
      {
        populate: ['attributes'],
      },
    );

    if (!item) {
      throw new NotFoundException('Item not found');
    }

    return this.mapToItemResponse(item);
  }

  async addStock(
    businessId: string,
    itemId: number,
    dto: AddStockRequestDto,
    processedBy: User,
  ): Promise<StockEntryResponseDto> {
    return this.em.transactional(async (em) => {
      // Get item with lock to prevent concurrent modifications
      const item = await em.findOne(
        Item,
        {
          id: itemId,
          business: { ggId: businessId },
        },
        { lockMode: LockMode.PESSIMISTIC_WRITE },
      );

      if (!item) {
        throw new NotFoundException('Item not found');
      }

      if (!item.trackStock && dto.type !== StockEntryType.ADJUSTMENT) {
        throw new BadRequestException(
          'Cannot modify stock for non-tracked items',
        );
      }

      const previousStock = item.totalStock;
      const newStock = previousStock + dto.quantity;

      if (newStock < 0) {
        throw new BadRequestException(
          `Only ${previousStock} unit(s) in stock; cannot remove ${-dto.quantity}`,
        );
      }
      if (newStock < item.reservedStock) {
        throw new BadRequestException(
          `${item.reservedStock} unit(s) are reserved for orders; stock cannot drop below that`,
        );
      }

      // Create stock entry
      const stockEntry = em.create(StockEntry, {
        business: item.business,
        item,
        type: dto.type,
        quantity: dto.quantity,
        previousStock,
        newStock,
        unitCost: dto.unitCost,
        reference: dto.reference,
        notes: dto.notes,
        supplier: dto.supplier,
        expiryDate: dto.expiryDate ? new Date(dto.expiryDate) : undefined,
        batchNumber: dto.batchNumber,
        processedBy,
        processedAt: new Date(),
        status: StockEntryStatus.COMPLETED,
        createdBy: processedBy,
      });

      // Update item stock
      item.totalStock = newStock;

      // If stock increased, try to fulfill pending reservations
      if (dto.quantity > 0) {
        await this.fulfillReservations(em, item, processedBy);
      }

      await em.persistAndFlush([stockEntry, item]);

      return this.mapToStockEntryResponse(stockEntry);
    });
  }

  async createReservation(
    businessId: string,
    dto: CreateReservationRequestDto,
    reservedBy: User,
  ): Promise<ReservationResponseDto> {
    return this.em.transactional(async (em) => {
      const item = await em.findOne(
        Item,
        {
          id: dto.itemId,
          business: { ggId: businessId },
        },
        { lockMode: LockMode.PESSIMISTIC_WRITE },
      );

      if (!item) {
        throw new NotFoundException('Item not found');
      }

      if (!item.allowPreOrder && item.availableStock < dto.quantity) {
        throw new BadRequestException(
          'Insufficient stock and pre-orders not allowed',
        );
      }

      const reservation = em.create(Reservation, {
        business: item.business,
        item,
        quantity: dto.quantity,
        type: dto.type,
        customerName: dto.customerName,
        customerPhone: dto.customerPhone,
        reference: dto.reference,
        notes: dto.notes,
        expectedDate: dto.expectedDate ? new Date(dto.expectedDate) : undefined,
        expiryDate: dto.expiryDate ? new Date(dto.expiryDate) : undefined,
        reservedBy,
        createdBy: reservedBy,
      });

      // Hold whatever is on the shelf now; the rest is allocated when
      // stock arrives (oldest reservation first)
      const allocated = item.trackStock
        ? Math.min(item.availableStock, dto.quantity)
        : dto.quantity;

      if (item.trackStock) item.reservedStock += allocated;
      reservation.fulfilledQuantity = allocated;
      if (allocated >= dto.quantity) {
        reservation.status = ReservationStatus.FULFILLED;
        reservation.fulfilledAt = new Date();
        reservation.fulfilledBy = reservedBy;
      }

      await em.persistAndFlush([reservation, item]);

      return this.mapToReservationResponse(reservation);
    });
  }

  async updateItem(
    businessId: string,
    itemId: number,
    dto: UpdateItemRequestDto,
    updatedBy: User,
  ): Promise<ItemResponseDto> {
    const item = await this.itemRepository.findOne(
      { id: itemId, business: { ggId: businessId } },
      { populate: ['attributes'] },
    );

    if (!item) throw new NotFoundException('Item not found');

    if (dto.trackStock === false && item.reservedStock > 0) {
      throw new BadRequestException(
        'Item has stock reserved for orders; finish or cancel them first',
      );
    }

    const editable: Array<keyof UpdateItemRequestDto> = [
      'name',
      'modelNo',
      'description',
      'category',
      'brand',
      'images',
      'costPrice',
      'sellingPrice',
      'discountPrice',
      'unit',
      'minimumStock',
      'trackStock',
      'allowPreOrder',
      'barcode',
      'status',
    ];

    for (const key of editable) {
      if (dto[key] !== undefined) (item as any)[key] = dto[key];
    }
    item.updatedBy = updatedBy;

    await this.em.flush();
    return this.mapToItemResponse(item);
  }

  /**
   * Soft delete: items referenced by orders can't be removed.
   */
  async discontinueItem(
    businessId: string,
    itemId: number,
    updatedBy: User,
  ): Promise<ItemResponseDto> {
    return this.updateItem(
      businessId,
      itemId,
      { status: ItemStatus.DISCONTINUED },
      updatedBy,
    );
  }

  async getStockHistory(
    businessId: string,
    itemId: number,
    query: PaginatedQueryDto,
  ): Promise<{ entries: StockEntryResponseDto[]; total: number }> {
    const [entries, total] = await this.stockEntryRepository.findAndCount(
      { item: { id: itemId }, business: { ggId: businessId } },
      {
        populate: ['item', 'processedBy'],
        limit: query.limit,
        offset: query.offset,
        orderBy: { createdAt: 'DESC' },
      },
    );

    return {
      entries: entries.map((e) => this.mapToStockEntryResponse(e)),
      total,
    };
  }

  async getLowStockItems(businessId: string): Promise<ItemResponseDto[]> {
    const items = await this.em.find(
      Item,
      {
        business: { ggId: businessId },
        status: ItemStatus.ACTIVE,
        trackStock: true,
        minimumStock: { $gt: 0 },
      },
      { populate: ['attributes'], orderBy: { name: 'ASC' } },
    );

    return items
      .filter((i) => i.totalStock <= i.minimumStock)
      .map((i) => this.mapToItemResponse(i));
  }

  async listReservations(
    businessId: string,
    query: ListReservationsRequestDto,
  ): Promise<{ reservations: ReservationResponseDto[]; total: number }> {
    const [reservations, total] = await this.reservationRepository.findAndCount(
      {
        business: { ggId: businessId },
        ...(query.status && { status: query.status }),
        ...(query.itemId && { item: { id: query.itemId } }),
      },
      {
        populate: ['item'],
        limit: query.limit,
        offset: query.offset,
        orderBy: { createdAt: 'ASC' },
      },
    );

    return {
      reservations: reservations.map((r) => this.mapToReservationResponse(r)),
      total,
    };
  }

  /**
   * Cancel a manual reservation and return its held units to the shelf.
   * Reservations created by orders are released by cancelling the order.
   */
  async cancelReservation(
    businessId: string,
    reservationId: number,
  ): Promise<ReservationResponseDto> {
    return this.em.transactional(async (em) => {
      const reservation = await em.findOne(
        Reservation,
        { id: reservationId, business: { ggId: businessId } },
        { populate: ['item'] },
      );

      if (!reservation) throw new NotFoundException('Reservation not found');
      if (reservation.orderItem) {
        throw new BadRequestException(
          'This reservation belongs to an order. Cancel the order instead.',
        );
      }
      if (
        ![ReservationStatus.ACTIVE, ReservationStatus.FULFILLED].includes(
          reservation.status,
        )
      ) {
        throw new BadRequestException(
          `Reservation is already ${reservation.status}`,
        );
      }

      await this.releaseReservation(
        em,
        reservation,
        ReservationStatus.CANCELLED,
      );
      return this.mapToReservationResponse(reservation);
    });
  }

  /**
   * Release manual reservations whose expiry date has passed.
   */
  @Cron(CronExpression.EVERY_HOUR)
  @CreateRequestContext()
  async expireReservations(): Promise<number> {
    const expired = await this.em.find(
      Reservation,
      {
        orderItem: null,
        expiryDate: { $lt: new Date() },
        status: {
          $in: [ReservationStatus.ACTIVE, ReservationStatus.FULFILLED],
        },
      },
      { limit: 500 },
    );

    for (const candidate of expired) {
      await this.em.transactional(async (em) => {
        const reservation = await em.findOneOrFail(Reservation, candidate.id);

        await this.releaseReservation(
          em,
          reservation,
          ReservationStatus.EXPIRED,
        );
      });
    }

    if (expired.length) {
      this.logger.log(`Expired ${expired.length} reservation(s)`);
    }
    return expired.length;
  }

  async addItemImage(
    businessId: string,
    itemId: number,
    file: UploadedImage | undefined,
    user: User,
  ): Promise<ItemResponseDto> {
    const item = await this.findItemForUpdate(businessId, itemId);

    if ((item.images?.length ?? 0) >= MAX_ITEM_IMAGES) {
      throw new BadRequestException(
        `An item can have at most ${MAX_ITEM_IMAGES} images`,
      );
    }

    const url = await this.storage.uploadImage(file, businessId, 'items');

    item.images = [...(item.images ?? []), url];
    item.updatedBy = user;
    await this.em.flush();

    return this.getItemById(businessId, itemId);
  }

  async removeItemImage(
    businessId: string,
    itemId: number,
    url: string,
    user: User,
  ): Promise<ItemResponseDto> {
    const item = await this.findItemForUpdate(businessId, itemId);

    if (!item.images?.includes(url)) {
      throw new NotFoundException('This image is not on the item');
    }

    item.images = item.images.filter((i) => i !== url);
    item.updatedBy = user;
    await this.em.flush();
    await this.storage.deleteByUrl(url, businessId);

    return this.getItemById(businessId, itemId);
  }

  private async findItemForUpdate(businessId: string, itemId: number) {
    const item = await this.em.findOne(Item, {
      id: itemId,
      business: { ggId: businessId },
    });

    if (!item) throw new NotFoundException('Item not found');
    return item;
  }

  private async releaseReservation(
    em: EntityManager,
    reservation: Reservation,
    status: ReservationStatus,
  ): Promise<void> {
    const item = await em.findOneOrFail(
      Item,
      { id: reservation.item.id },
      { lockMode: LockMode.PESSIMISTIC_WRITE },
    );

    if (item.trackStock) {
      item.reservedStock = Math.max(
        0,
        item.reservedStock - reservation.fulfilledQuantity,
      );
    }
    reservation.status = status;
    await em.flush();

    // Freed units may satisfy someone else who is waiting
    if (item.trackStock && reservation.fulfilledQuantity > 0) {
      await this.fulfillReservations(em, item, undefined);
    }
  }

  private mapToReservationResponse(r: Reservation): ReservationResponseDto {
    return {
      id: r.id,
      itemId: r.item.id,
      itemName: r.item.name,
      itemSku: r.item.sku,
      quantity: r.quantity,
      fulfilledQuantity: r.fulfilledQuantity,
      remainingQuantity: r.remainingQuantity,
      type: r.type,
      status: r.status,
      customerName: r.customerName,
      customerPhone: r.customerPhone,
      reference: r.reference,
      orderItemId: r.orderItem?.id,
      expectedDate: r.expectedDate?.toISOString(),
      expiryDate: r.expiryDate?.toISOString(),
      fulfilledAt: r.fulfilledAt?.toISOString(),
      createdAt: r.createdAt.toISOString(),
    };
  }

  /**
   * Allocate newly arrived stock to waiting reservations, oldest first.
   * Allocated units move into reservedStock so they can't be sold to
   * someone else, and the linked order line is updated.
   */
  private async fulfillReservations(
    em: EntityManager,
    item: Item,
    processedBy: User,
  ): Promise<void> {
    const reservations = await em.find(
      Reservation,
      {
        item,
        status: ReservationStatus.ACTIVE,
        $or: [{ expiryDate: null }, { expiryDate: { $gt: new Date() } }],
      },
      {
        orderBy: { createdAt: 'ASC' },
        populate: ['orderItem'],
      },
    );

    for (const reservation of reservations) {
      if (item.availableStock <= 0) break;

      const allocate = Math.min(
        reservation.remainingQuantity,
        item.availableStock,
      );

      if (allocate <= 0) continue;

      reservation.fulfilledQuantity += allocate;
      item.reservedStock += allocate;

      if (reservation.orderItem) {
        reservation.orderItem.reservedQuantity += allocate;
        reservation.orderItem.fulfilledQuantity += allocate;
      }

      if (reservation.isFullyFulfilled) {
        reservation.status = ReservationStatus.FULFILLED;
        reservation.fulfilledAt = new Date();
        reservation.fulfilledBy = processedBy;
      }
    }

    await em.flush();
  }

  private mapToItemResponse(item: Item): ItemResponseDto {
    return {
      id: item.id,
      sku: item.sku,
      name: item.name,
      modelNo: item.modelNo,
      description: item.description,
      category: item.category,
      brand: item.brand,
      images: item.images,
      attributes: item.attributes.getItems().map((attr) => ({
        id: attr.id,
        name: attr.name,
        value: attr.value,
        dataType: attr.dataType,
        displayOrder: attr.displayOrder,
        isActive: attr.isActive,
        createdAt: attr.createdAt,
        updatedAt: attr.updatedAt,
      })),
      costPrice: item.costPrice,
      sellingPrice: item.sellingPrice,
      discountPrice: item.discountPrice,
      currency: item.currency,
      unit: item.unit,
      totalStock: item.totalStock,
      reservedStock: item.reservedStock,
      availableStock: item.availableStock,
      minimumStock: item.minimumStock,
      status: item.status,
      trackStock: item.trackStock,
      allowPreOrder: item.allowPreOrder,
      inStock: item.inStock,
      isLowStock: item.isLowStock,
      canOrder: item.canOrder,
      barcode: item.barcode,
      createdAt: item.createdAt.toISOString(),
      updatedAt: item.updatedAt.toISOString(),
    };
  }

  private mapToStockEntryResponse(
    stockEntry: StockEntry,
  ): StockEntryResponseDto {
    return {
      id: stockEntry.id,
      itemId: stockEntry.item.id,
      itemName: stockEntry.item.name,
      itemSku: stockEntry.item.sku,
      type: stockEntry.type,
      quantity: stockEntry.quantity,
      previousStock: stockEntry.previousStock,
      newStock: stockEntry.newStock,
      unitCost: stockEntry.unitCost,
      reference: stockEntry.reference,
      notes: stockEntry.notes,
      status: stockEntry.status,
      processedByName: stockEntry.processedBy?.fullName,
      processedAt: stockEntry.processedAt?.toISOString(),
      supplier: stockEntry.supplier,
      expiryDate: stockEntry.expiryDate?.toISOString(),
      batchNumber: stockEntry.batchNumber,
      createdAt: stockEntry.createdAt.toISOString(),
    };
  }
}
