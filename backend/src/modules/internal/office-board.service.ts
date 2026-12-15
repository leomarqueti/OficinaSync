import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Brackets, In, Repository } from 'typeorm';
import { ServiceOrders } from '../serviceOrder/serviceOrder.entity';
import { Status } from '../serviceOrder/status.enum';
import { orderClient } from '../serviceOrder/order-client';
import { computeMissingData, isComplete } from '../serviceOrder/missing-data';
import { SectionType } from '../sections/typeSection.enum';
import { MinioService } from '../minio/minio.service';
import { UsersService } from '../users/users.service';
import { brtDateString, brtDayStart } from './day-range';
import { isOffice } from './internal-access';
import { itemTotals } from './internal-math';
import {
  compareCards,
  isStale,
  nextStepOf,
  stageOf,
} from './office-board.logic';
import { ServiceOrderParticipants } from './service-order-participant.entity';
import { ServiceOrderParts } from './service-order-part.entity';
import { ServiceOrderServices } from './service-order-service.entity';

const FRONT_PHOTO_LABEL = 'Frente do veículo';

/** "Oficina agora": todo carro que está na oficina + os finalizados hoje. Só escritório. */
@Injectable()
export class OfficeBoardService {
  constructor(
    @InjectRepository(ServiceOrders)
    private readonly orders: Repository<ServiceOrders>,
    @InjectRepository(ServiceOrderParts)
    private readonly parts: Repository<ServiceOrderParts>,
    @InjectRepository(ServiceOrderServices)
    private readonly services: Repository<ServiceOrderServices>,
    @InjectRepository(ServiceOrderParticipants)
    private readonly participants: Repository<ServiceOrderParticipants>,
    private readonly usersService: UsersService,
    private readonly minio: MinioService,
  ) {}

  async build(userId: number, now = new Date()) {
    const user = await this.usersService.findById(userId);
    if (!user.tenant) throw new NotFoundException('Oficina não encontrada!');
    if (!isOffice(user.role)) {
      throw new ForbiddenException(
        'O painel "Oficina agora" é só do escritório.',
      );
    }
    const tenantId = user.tenant.id;
    const todayStart = brtDayStart(brtDateString(now));

    const orders = await this.orders
      .createQueryBuilder('so')
      .leftJoin('so.tenant', 'tenant')
      .leftJoinAndSelect('so.car', 'car')
      .leftJoinAndSelect('car.client', 'carClient')
      .leftJoinAndSelect('so.client', 'client')
      .leftJoinAndSelect('so.user', 'opener')
      .leftJoinAndSelect('so.responsible', 'responsible')
      .leftJoinAndSelect('so.sections', 'section')
      .leftJoinAndSelect('section.medias', 'media', 'media.label = :front', {
        front: FRONT_PHOTO_LABEL,
      })
      .where('tenant.id = :tenantId', { tenantId })
      .andWhere(
        new Brackets((qb) =>
          qb
            .where('so.status IN (:...active)', {
              active: [Status.OPEN, Status.IN_PROGRESS],
            })
            .orWhere('(so.status = :done AND so.finished_at >= :todayStart)', {
              done: Status.DONE,
              todayStart,
            }),
        ),
      )
      .getMany();

    const ids = orders.map((o) => o.service_order_id);
    const [parts, services, helpers] = ids.length
      ? await Promise.all([
          this.parts.find({
            where: {
              serviceOrder: { service_order_id: In(ids) },
              tenant: { id: tenantId },
            },
            relations: { serviceOrder: true },
          }),
          this.services.find({
            where: {
              serviceOrder: { service_order_id: In(ids) },
              tenant: { id: tenantId },
            },
            relations: { serviceOrder: true },
          }),
          this.participants.find({
            where: {
              serviceOrder: { service_order_id: In(ids) },
              tenant: { id: tenantId },
            },
            relations: { serviceOrder: true, user: true },
          }),
        ])
      : [[], [], []];

    const byOrder = <T extends { serviceOrder: ServiceOrders }>(
      rows: T[],
      id: number,
    ) => rows.filter((r) => r.serviceOrder.service_order_id === id);

    const cards = await Promise.all(
      orders.map(async (order) => {
        const sections = order.sections ?? [];
        const { stage, since } = stageOf({
          status: order.status,
          pre_open: order.pre_open,
          created_at: order.created_at,
          finished_at: order.finished_at,
          sections,
        });
        const orderParts = byOrder(parts, order.service_order_id);
        const orderServices = byOrder(services, order.service_order_id);
        const totals = itemTotals(orderParts, orderServices);
        const missing = computeMissingData(order.car, orderClient(order));
        const complete = isComplete(missing);
        const responsible = order.responsible ?? order.user;
        const photo = sections
          .filter((s) => s.type === SectionType.CHECKIN)
          .flatMap((s) => s.medias ?? [])[0];
        const client = orderClient(order);

        return {
          service_order_id: order.service_order_id,
          status: order.status,
          stage,
          stage_since: since,
          entered_at: order.created_at,
          stale: isStale(stage, since, now),
          car: {
            brand: order.car.brand,
            model: order.car.model,
            year: order.car.year,
            plate: order.car.plate,
            color: order.car.color,
          },
          client: client ? { name: client.name, phone: client.phone } : null,
          complaint: order.client_complaint,
          responsible: { user_id: responsible.user_id, name: responsible.name },
          helpers: byOrder(helpers, order.service_order_id).map(
            (h) => h.user.name,
          ),
          total: totals.grand_total,
          unpriced_items: totals.unpriced_items,
          has_items: orderParts.length + orderServices.length > 0,
          is_complete: complete,
          next_step: nextStepOf({
            stage,
            is_complete: complete,
            unpriced_items: totals.unpriced_items,
            has_items: orderParts.length + orderServices.length > 0,
          }),
          photo_url: photo
            ? await this.minio.getPresignedUrl(photo.object_name)
            : null,
        };
      }),
    );

    cards.sort(compareCards);
    return { generated_at: now, cards };
  }
}
