import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  PayloadTooLargeException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Not, Repository } from 'typeorm';
import {
  InternalContextService,
  OrderContext,
} from '../internal/internal-context.service';
import { isOffice } from '../internal/internal-access';
import { ServiceOrderServices } from '../internal/service-order-service.entity';
import { MediaService } from '../medias/media.service';
import { MinioService } from '../minio/minio.service';
import { exceedsQuota } from '../minio/upload-limits';
import { ServiceOrders } from '../serviceOrder/serviceOrder.entity';
import { Status } from '../serviceOrder/status.enum';
import { Users } from '../users/users.entity';
import {
  CreateRecommendationDto,
  UpdateRecommendationDto,
} from './dto/recommendation.dto';
import { ServiceOrderRecommendations } from './recommendation.entity';
import {
  CLIENT_VISIBLE,
  Decision,
  RecommendationStatus,
  Urgency,
  answerBlocker,
  byUrgency,
  careTotals,
  firstName,
  offerBlocker,
  statusAfter,
} from './recommendation-rules';

/** O que a equipe vê (mecânico e escritório). */
export type RecommendationView = {
  recommendation_id: number;
  service_order_id: number;
  title: string;
  mechanic_note: string | null;
  client_text: string | null;
  urgency: Urgency;
  status: RecommendationStatus;
  price: number | null;
  photo_url: string | null;
  created_by_name: string | null;
  offered_at: Date | null;
  responded_at: Date | null;
  response_channel: 'client_page' | 'office' | null;
  from_previous_visit: boolean;
};

/** O que o cliente vê. Nada interno: sem nota do mecânico, sem rascunho, sem nome completo. */
export type CareItemView = {
  recommendation_id: number;
  title: string;
  text: string;
  urgency: Urgency;
  status: 'offered' | 'approved' | 'declined';
  price: number;
  photo_url: string | null;
  checked_by: string | null;
};

const MECHANIC_EDIT_MSG =
  'Depois que a OS é finalizada, só o escritório mexe nas recomendações.';
const OFFICE_ONLY_MSG =
  'Só o escritório põe preço, libera e marca a resposta do cliente.';

@Injectable()
export class RecommendationsService {
  constructor(
    @InjectRepository(ServiceOrderRecommendations)
    private readonly recs: Repository<ServiceOrderRecommendations>,
    @InjectRepository(ServiceOrders)
    private readonly orders: Repository<ServiceOrders>,
    private readonly dataSource: DataSource,
    private readonly context: InternalContextService,
    private readonly minio: MinioService,
    private readonly mediaService: MediaService,
    private readonly config: ConfigService,
  ) {}

  // ---------------------------------------------------------------- equipe

  private requireOffice(ctx: OrderContext) {
    if (!isOffice(ctx.viewer.role))
      throw new ForbiddenException(OFFICE_ONLY_MSG);
  }

  private async toView(
    r: ServiceOrderRecommendations,
    orderId: number,
  ): Promise<RecommendationView> {
    return {
      recommendation_id: r.recommendation_id,
      service_order_id: orderId,
      title: r.title,
      mechanic_note: r.mechanic_note,
      client_text: r.client_text,
      urgency: r.urgency,
      status: r.status,
      price: r.price,
      photo_url: r.photo_object_name
        ? await this.minio.getPresignedUrl(r.photo_object_name)
        : null,
      created_by_name: r.createdBy?.name ?? null,
      offered_at: r.offered_at,
      responded_at: r.responded_at,
      response_channel: r.response_channel,
      from_previous_visit: r.source_recommendation_id !== null,
    };
  }

  private async carIdOf(orderId: number): Promise<number> {
    const order = await this.orders.findOne({
      where: { service_order_id: orderId },
      relations: { car: true },
    });
    if (!order?.car)
      throw new NotFoundException('Veículo da OS não encontrado.');
    return order.car.car_id;
  }

  private async findIn(
    ctx: OrderContext,
    recId: number,
  ): Promise<ServiceOrderRecommendations> {
    const rec = await this.recs.findOne({
      where: {
        recommendation_id: recId,
        serviceOrder: { service_order_id: ctx.order.service_order_id },
        tenant: { id: ctx.tenant.id },
      },
      relations: { createdBy: true },
    });
    if (!rec)
      throw new NotFoundException('Recomendação não encontrada nesta OS.');
    return rec;
  }

  async list(ctx: OrderContext) {
    const orderId = ctx.order.service_order_id;
    const carId = await this.carIdOf(orderId);

    const rows = await this.recs.find({
      where: {
        serviceOrder: { service_order_id: orderId },
        tenant: { id: ctx.tenant.id },
      },
      relations: { createdBy: true },
    });

    // O que o cliente deixou pra depois em visitas anteriores do mesmo carro,
    // menos o que já foi oferecido de novo nesta OS.
    const alreadyReoffered = new Set(
      rows
        .map((r) => r.source_recommendation_id)
        .filter((id): id is number => id !== null),
    );
    const previous = await this.recs.find({
      where: {
        car: { car_id: carId },
        tenant: { id: ctx.tenant.id },
        status: 'declined',
        serviceOrder: { service_order_id: Not(orderId) },
      },
      relations: { createdBy: true, serviceOrder: true },
      order: { recommendation_id: 'DESC' },
      take: 30,
    });
    // um mesmo problema recusado em várias visitas aparece uma vez só (o mais recente)
    const seenTitles = new Set<string>();
    const previousDeclined = previous.filter((p) => {
      const key = p.title.trim().toLowerCase();
      if (alreadyReoffered.has(p.recommendation_id) || seenTitles.has(key))
        return false;
      seenTitles.add(key);
      return !rows.some(
        (r) =>
          r.source_recommendation_id !== null &&
          r.title.trim().toLowerCase() === key,
      );
    });

    const items = await Promise.all(
      rows.sort(byUrgency).map((r) => this.toView(r, orderId)),
    );
    const office = isOffice(ctx.viewer.role);

    return {
      items,
      previous_declined: await Promise.all(
        previousDeclined.map(async (p) => ({
          ...(await this.toView(p, p.serviceOrder.service_order_id)),
          declined_at: p.responded_at,
        })),
      ),
      totals: careTotals(rows),
      can: {
        create: office || !ctx.done,
        edit_draft: office || !ctx.done,
        price_and_offer: office,
      },
    };
  }

  async create(
    ctx: OrderContext,
    dto: CreateRecommendationDto,
  ): Promise<RecommendationView> {
    this.context.require(ctx, 'edit_items', MECHANIC_EDIT_MSG);
    const carId = await this.carIdOf(ctx.order.service_order_id);

    const saved = await this.recs.save(
      this.recs.create({
        title: dto.title.trim(),
        mechanic_note: dto.mechanic_note?.trim() || null,
        urgency: dto.urgency,
        status: 'draft',
        serviceOrder: ctx.order,
        tenant: ctx.tenant,
        car: { car_id: carId },
        createdBy: ctx.user,
      }),
    );
    saved.createdBy = ctx.user;
    return this.toView(saved, ctx.order.service_order_id);
  }

  async update(
    ctx: OrderContext,
    recId: number,
    dto: UpdateRecommendationDto,
  ): Promise<RecommendationView> {
    const office = isOffice(ctx.viewer.role);
    const rec = await this.findIn(ctx, recId);

    if (!office) {
      this.context.require(ctx, 'edit_items', MECHANIC_EDIT_MSG);
      if (rec.status !== 'draft') {
        throw new ForbiddenException(
          'Esse item já foi para o escritório oferecer ao cliente. Peça a eles para mudar.',
        );
      }
      if (dto.price !== undefined || dto.client_text !== undefined) {
        throw new ForbiddenException(OFFICE_ONLY_MSG);
      }
    }
    if (
      office &&
      (rec.status === 'approved' || rec.status === 'declined') &&
      (dto.price !== undefined || dto.title !== undefined)
    ) {
      throw new BadRequestException(
        'O cliente já respondeu esse item. Para mudar o preço, tire da oferta e libere de novo.',
      );
    }

    if (dto.title != null) rec.title = dto.title.trim();
    if (dto.urgency != null) rec.urgency = dto.urgency;
    if (dto.mechanic_note !== undefined)
      rec.mechanic_note = dto.mechanic_note?.trim() || null;
    if (dto.client_text !== undefined)
      rec.client_text = dto.client_text?.trim() || null;
    if (dto.price !== undefined) rec.price = dto.price;

    return this.toView(await this.recs.save(rec), ctx.order.service_order_id);
  }

  async remove(ctx: OrderContext, recId: number): Promise<{ deleted: true }> {
    const rec = await this.findIn(ctx, recId);
    if (!isOffice(ctx.viewer.role))
      this.context.require(ctx, 'edit_items', MECHANIC_EDIT_MSG);
    if (rec.status !== 'draft' && rec.status !== 'withdrawn') {
      throw new BadRequestException(
        'Esse item já foi oferecido ao cliente. Tire da oferta antes de apagar.',
      );
    }
    const photo = rec.photo_object_name;
    await this.recs.remove(rec);
    await this.removePhotoIfUnused(photo);
    return { deleted: true };
  }

  /** A foto pode ser a mesma de um item de visita anterior oferecido de novo: só apaga se ninguém mais usa. */
  private async removePhotoIfUnused(objectName: string | null) {
    if (!objectName) return;
    const stillUsed = await this.recs.count({
      where: { photo_object_name: objectName },
    });
    if (stillUsed === 0)
      await this.minio.removeObject(objectName).catch(() => undefined);
  }

  async uploadPhoto(
    ctx: OrderContext,
    recId: number,
    file: Express.Multer.File,
  ): Promise<RecommendationView> {
    if (!file) throw new BadRequestException('Foto não enviada.');
    const rec = await this.findIn(ctx, recId);
    if (!isOffice(ctx.viewer.role)) {
      this.context.require(ctx, 'edit_items', MECHANIC_EDIT_MSG);
      if (rec.status !== 'draft')
        throw new ForbiddenException('Esse item já foi para o escritório.');
    }

    const quotaBytes =
      Number(this.config.get('TENANT_STORAGE_QUOTA_MB') ?? 2048) * 1024 * 1024;
    const used = await this.mediaService.getTenantUsageBytes(ctx.tenant.id);
    if (exceedsQuota(used, file.size, quotaBytes)) {
      throw new PayloadTooLargeException(
        'Limite de armazenamento da oficina atingido. Fale com o suporte para ampliar.',
      );
    }

    const uploaded = await this.minio.upload(file, { onlyImages: true });
    const previous = rec.photo_object_name;
    rec.photo_object_name = uploaded.object_name;
    rec.photo_mime = uploaded.mime_type;
    rec.photo_size = uploaded.size;
    const saved = await this.recs.save(rec);
    await this.removePhotoIfUnused(previous);
    return this.toView(saved, ctx.order.service_order_id);
  }

  async offer(ctx: OrderContext, recId: number): Promise<RecommendationView> {
    this.requireOffice(ctx);
    if (ctx.done) {
      throw new BadRequestException(
        'A OS já foi finalizada. O que não foi feito agora aparece na próxima visita.',
      );
    }
    const rec = await this.findIn(ctx, recId);
    const blocker = offerBlocker(rec);
    if (blocker) throw new BadRequestException(blocker);

    rec.status = 'offered';
    rec.offered_at = new Date();
    rec.offeredBy = ctx.user;
    rec.responded_at = null;
    rec.response_channel = null;
    rec.respondedBy = null;
    return this.toView(await this.recs.save(rec), ctx.order.service_order_id);
  }

  async withdraw(
    ctx: OrderContext,
    recId: number,
  ): Promise<RecommendationView> {
    this.requireOffice(ctx);
    const rec = await this.findIn(ctx, recId);
    if (
      rec.status !== 'offered' &&
      rec.status !== 'approved' &&
      rec.status !== 'declined'
    ) {
      throw new BadRequestException('Esse item não está com o cliente.');
    }
    await this.dataSource.transaction(async (manager) => {
      await this.dropServiceLine(
        manager.getRepository(ServiceOrderServices),
        rec,
        ctx.tenant.id,
      );
      rec.status = 'withdrawn';
      await manager.getRepository(ServiceOrderRecommendations).save(rec);
    });
    return this.toView(rec, ctx.order.service_order_id);
  }

  /** O cliente respondeu por telefone ou no balcão: o escritório marca por ele. */
  async answerByOffice(
    ctx: OrderContext,
    recId: number,
    decision: Decision,
  ): Promise<RecommendationView> {
    this.requireOffice(ctx);
    const rec = await this.findIn(ctx, recId);
    await this.applyAnswer(
      rec,
      ctx.order,
      ctx.done,
      decision,
      'office',
      ctx.user,
    );
    return this.toView(rec, ctx.order.service_order_id);
  }

  /** Traz de volta, como rascunho nesta OS, um item que o cliente deixou pra depois numa visita anterior. */
  async reoffer(
    ctx: OrderContext,
    previousId: number,
  ): Promise<RecommendationView> {
    this.context.require(ctx, 'edit_items', MECHANIC_EDIT_MSG);
    const carId = await this.carIdOf(ctx.order.service_order_id);
    const prev = await this.recs.findOne({
      where: {
        recommendation_id: previousId,
        car: { car_id: carId },
        tenant: { id: ctx.tenant.id },
        status: 'declined',
        serviceOrder: { service_order_id: Not(ctx.order.service_order_id) },
      },
    });
    if (!prev)
      throw new NotFoundException(
        'Esse item não está entre os que ficaram pra depois deste carro.',
      );

    const already = await this.recs.count({
      where: {
        serviceOrder: { service_order_id: ctx.order.service_order_id },
        source_recommendation_id: prev.recommendation_id,
      },
    });
    if (already > 0)
      throw new BadRequestException('Esse item já foi trazido para esta OS.');

    const saved = await this.recs.save(
      this.recs.create({
        title: prev.title,
        mechanic_note: prev.mechanic_note,
        client_text: prev.client_text,
        urgency: prev.urgency,
        // preço pode ter mudado: o escritório confere antes de liberar
        price: null,
        status: 'draft',
        photo_object_name: prev.photo_object_name,
        photo_mime: prev.photo_mime,
        // a foto não ocupa espaço de novo: é o mesmo arquivo
        photo_size: null,
        source_recommendation_id: prev.recommendation_id,
        serviceOrder: ctx.order,
        tenant: ctx.tenant,
        car: { car_id: carId },
        createdBy: ctx.user,
      }),
    );
    saved.createdBy = ctx.user;
    return this.toView(saved, ctx.order.service_order_id);
  }

  // ---------------------------------------------------------------- resposta (cliente ou escritório)

  private async dropServiceLine(
    services: Repository<ServiceOrderServices>,
    rec: ServiceOrderRecommendations,
    tenantId: number,
  ) {
    if (rec.service_id === null) return;
    await services.delete({
      service_id: rec.service_id,
      tenant: { id: tenantId },
    });
    rec.service_id = null;
  }

  private async applyAnswer(
    rec: ServiceOrderRecommendations,
    order: ServiceOrders,
    orderDone: boolean,
    decision: Decision,
    channel: 'client_page' | 'office',
    by: Users | null,
  ) {
    const blocker = answerBlocker(rec.status, orderDone);
    if (blocker) throw new BadRequestException(blocker);

    const next = statusAfter(decision);
    const tenantId = order.tenant.id;

    await this.dataSource.transaction(async (manager) => {
      const services = manager.getRepository(ServiceOrderServices);
      if (next === 'approved' && rec.service_id === null) {
        // aprovado entra direto nos serviços da ficha do escritório, com o preço oferecido
        const line = await services.save(
          services.create({
            description: rec.title.slice(0, 200),
            price: rec.price,
            serviceOrder: order,
            tenant: { id: tenantId },
            createdBy: by,
          }),
        );
        rec.service_id = line.service_id;
      }
      if (next === 'declined') {
        await this.dropServiceLine(services, rec, tenantId);
      }
      rec.status = next;
      rec.responded_at = new Date();
      rec.response_channel = channel;
      rec.respondedBy = by;
      await manager.getRepository(ServiceOrderRecommendations).save(rec);
    });
  }

  // ---------------------------------------------------------------- página pública do cliente

  private async orderByToken(token: string): Promise<ServiceOrders> {
    if (!/^[a-f0-9]{64}$/i.test(token))
      throw new NotFoundException('Serviço não encontrado.');
    const order = await this.orders.findOne({
      where: { public_token: token },
      relations: { tenant: true },
    });
    if (!order) throw new NotFoundException('Serviço não encontrado.');
    return order;
  }

  private async toCareItem(
    r: ServiceOrderRecommendations,
  ): Promise<CareItemView> {
    return {
      recommendation_id: r.recommendation_id,
      title: r.title,
      text: r.client_text ?? '',
      urgency: r.urgency,
      status: r.status as CareItemView['status'],
      price: r.price ?? 0,
      photo_url: r.photo_object_name
        ? await this.minio.getPresignedUrl(r.photo_object_name)
        : null,
      checked_by: firstName(r.createdBy?.name),
    };
  }

  async publicCare(token: string) {
    const order = await this.orderByToken(token);
    const rows = await this.recs.find({
      where: {
        serviceOrder: { service_order_id: order.service_order_id },
        tenant: { id: order.tenant.id },
        status: In([...CLIENT_VISIBLE]),
      },
      relations: { createdBy: true },
    });
    return {
      items: await Promise.all(
        rows.sort(byUrgency).map((r) => this.toCareItem(r)),
      ),
      totals: careTotals(rows),
      can_answer: order.status !== Status.DONE,
    };
  }

  async publicAnswer(
    token: string,
    recId: number,
    decision: Decision,
  ): Promise<CareItemView> {
    const order = await this.orderByToken(token);
    const rec = await this.recs.findOne({
      where: {
        recommendation_id: recId,
        serviceOrder: { service_order_id: order.service_order_id },
        tenant: { id: order.tenant.id },
      },
      relations: { createdBy: true },
    });
    // item de outra OS ou ainda em rascunho: para o cliente, não existe
    if (!rec || !CLIENT_VISIBLE.includes(rec.status))
      throw new NotFoundException('Item não encontrado.');

    await this.applyAnswer(
      rec,
      order,
      order.status === Status.DONE,
      decision,
      'client_page',
      null,
    );
    return this.toCareItem(rec);
  }
}
