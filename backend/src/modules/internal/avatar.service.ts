import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  PayloadTooLargeException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { MediaService } from '../medias/media.service';
import { MinioService } from '../minio/minio.service';
import { exceedsQuota } from '../minio/upload-limits';
import { ServiceOrders } from '../serviceOrder/serviceOrder.entity';
import { avatarUrlOf, canEditAvatar } from '../users/avatar';
import { Users } from '../users/users.entity';
import { UsersService } from '../users/users.service';
import { isOffice } from './internal-access';
import { ServiceOrderParticipants } from './service-order-participant.entity';

export type Face = { user_id: number; name: string; avatar_url: string | null };
export type Crew = {
  service_order_id: number;
  responsible: Face;
  helpers: Face[];
};

@Injectable()
export class AvatarService {
  constructor(
    @InjectRepository(Users)
    private readonly users: Repository<Users>,
    @InjectRepository(ServiceOrders)
    private readonly orders: Repository<ServiceOrders>,
    @InjectRepository(ServiceOrderParticipants)
    private readonly participants: Repository<ServiceOrderParticipants>,
    private readonly usersService: UsersService,
    private readonly minio: MinioService,
    private readonly mediaService: MediaService,
    private readonly config: ConfigService,
  ) {}

  async face(u: Users): Promise<Face> {
    return {
      user_id: u.user_id,
      name: u.name,
      avatar_url: await avatarUrlOf(this.minio, u),
    };
  }

  /** Confere oficina e perfil; devolve quem vai ter a foto trocada. */
  private async loadTarget(actorId: number, targetId: number): Promise<Users> {
    const actor = await this.usersService.findById(actorId);
    const target = await this.users.findOne({
      where: { user_id: targetId },
      relations: { tenant: true },
    });
    if (!target) throw new NotFoundException('Funcionário não encontrado.');

    const allowed = canEditAvatar(
      {
        user_id: actor.user_id,
        role: actor.role,
        tenant_id: actor.tenant?.id ?? null,
      },
      { user_id: target.user_id, tenant_id: target.tenant?.id ?? null },
    );
    if (!allowed) {
      throw new ForbiddenException(
        'Você só pode trocar a sua foto. O escritório troca a de qualquer funcionário.',
      );
    }
    return target;
  }

  async upload(
    actorId: number,
    targetId: number,
    file: Express.Multer.File,
  ): Promise<Face> {
    if (!file) throw new BadRequestException('Foto não enviada.');
    const target = await this.loadTarget(actorId, targetId);
    const tenantId = target.tenant!.id;

    const quotaBytes =
      Number(this.config.get('TENANT_STORAGE_QUOTA_MB') ?? 2048) * 1024 * 1024;
    const used = await this.mediaService.getTenantUsageBytes(tenantId);
    // a foto antiga sai, então não conta duas vezes
    if (exceedsQuota(used - (target.avatar_size ?? 0), file.size, quotaBytes)) {
      throw new PayloadTooLargeException(
        'Limite de armazenamento da oficina atingido. Fale com o suporte para ampliar.',
      );
    }

    const uploaded = await this.minio.upload(file, {
      onlyImages: true,
      folder: 'avatars',
    });
    const previous = target.avatar_object_name;

    await this.users.update(
      { user_id: target.user_id },
      { avatar_object_name: uploaded.object_name, avatar_size: uploaded.size },
    );
    if (previous)
      await this.minio.removeObject(previous).catch(() => undefined);

    return this.face({
      ...target,
      avatar_object_name: uploaded.object_name,
    } as Users);
  }

  async remove(actorId: number, targetId: number): Promise<Face> {
    const target = await this.loadTarget(actorId, targetId);
    const previous = target.avatar_object_name;

    await this.users.update(
      { user_id: target.user_id },
      { avatar_object_name: null, avatar_size: null },
    );
    if (previous)
      await this.minio.removeObject(previous).catch(() => undefined);

    return { user_id: target.user_id, name: target.name, avatar_url: null };
  }

  /**
   * Quem está em cada OS (responsável + ajudantes), com a foto, pro painel do escritório.
   * Só nome e foto: porcentagem e tarefa continuam na tela da OS.
   */
  async crews(actorId: number, orderIds: number[]): Promise<Crew[]> {
    const me = await this.usersService.findById(actorId);
    if (!me.tenant || !isOffice(me.role)) {
      throw new ForbiddenException(
        'Só o escritório vê a equipe de todas as OS.',
      );
    }
    if (orderIds.length === 0) return [];

    const orders = await this.orders.find({
      where: { service_order_id: In(orderIds), tenant: { id: me.tenant.id } },
      relations: { user: true, responsible: true },
    });
    if (orders.length === 0) return [];

    const rows = await this.participants.find({
      where: {
        serviceOrder: {
          service_order_id: In(orders.map((o) => o.service_order_id)),
        },
        tenant: { id: me.tenant.id },
      },
      relations: { user: true, serviceOrder: true },
      order: { participant_id: 'ASC' },
    });

    return Promise.all(
      orders.map(async (o) => ({
        service_order_id: o.service_order_id,
        responsible: await this.face(o.responsible ?? o.user),
        helpers: await Promise.all(
          rows
            .filter(
              (r) => r.serviceOrder.service_order_id === o.service_order_id,
            )
            .map((r) => this.face(r.user)),
        ),
      })),
    );
  }
}
