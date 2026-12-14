import {
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Brackets, In, IsNull, Repository } from 'typeorm';
import { brtDateString, brtDayStart } from '../internal/day-range';
import { isOffice } from '../internal/internal-access';
import { ServiceOrderParticipants } from '../internal/service-order-participant.entity';
import { MinioService } from '../minio/minio.service';
import { SectionType } from '../sections/typeSection.enum';
import { ServiceOrders } from '../serviceOrder/serviceOrder.entity';
import { Status } from '../serviceOrder/status.enum';
import { avatarUrlOf } from '../users/avatar';
import { Users } from '../users/users.entity';
import { UsersService } from '../users/users.service';
import { Tenants } from '../tenants/tenants.entity';
import { ClaimScreenDto } from './dto/claim-screen.dto';
import {
  BOARD_TOKEN_PATTERN,
  BoardStage,
  PAIR_TTL_MS,
  STAGE_LABELS,
  compareCards,
  hashBoardToken,
  newBoardToken,
  newPairCode,
  normalizePairCode,
  shouldTouch,
  stageOf,
} from './yard-board.logic';
import { YardBoardScreens } from './yard-board-screen.entity';

/** Mesma etiqueta da foto da frente usada no dashboard (serviceOrder.service.ts). */
const FRONT_PHOTO_LABEL = 'Frente do veículo';
/** A TV pede de novo a cada 20 s; a foto assinada vale bem mais que isso. */
const REFRESH_SECONDS = 20;
const PHOTO_URL_SECONDS = 30 * 60;
/** Mais que isso não cabe numa TV; o resto fica de fora (mais antigos por último). */
const MAX_CARDS = 40;

export type BoardFace = {
  user_id: number;
  name: string;
  avatar_url: string | null;
  lead: boolean;
};

/**
 * O que a TV recebe. De propósito NÃO tem: nome/telefone/CPF do cliente, queixa, valores,
 * peças, comissão, anotações internas nem link da página do cliente — a TV fica onde
 * cliente vê. `yard-board.e2e-spec.ts` varre a resposta atrás desses campos.
 */
export type BoardCard = {
  id: number;
  plate: string | null;
  brand: string | null;
  model: string | null;
  color: string | null;
  year: number | null;
  photo_url: string | null;
  stage: BoardStage;
  stage_label: string;
  entered_at: Date;
  stage_since: Date;
  team: BoardFace[];
};

@Injectable()
export class YardBoardService {
  constructor(
    @InjectRepository(YardBoardScreens)
    private readonly screens: Repository<YardBoardScreens>,
    @InjectRepository(ServiceOrders)
    private readonly orders: Repository<ServiceOrders>,
    @InjectRepository(ServiceOrderParticipants)
    private readonly participants: Repository<ServiceOrderParticipants>,
    private readonly usersService: UsersService,
    private readonly minio: MinioService,
  ) {}

  // ------------------------------------------------------------------
  // TV pedindo pra ser ligada (sem login)
  // ------------------------------------------------------------------

  /**
   * A TV abre /patio sem token: ganha um token secreto (guardado só nela) e um código curto
   * pra mostrar na tela. Nada da oficina é visível até alguém do escritório digitar o código.
   */
  async startPairing() {
    const now = new Date();
    // TV que pediu código e ninguém ligou: some quando o código vence
    await this.screens
      .createQueryBuilder()
      .delete()
      .where('tenant_id IS NULL AND pair_expires_at < :now', { now })
      .execute();

    let code = newPairCode();
    for (let i = 0; i < 5; i++) {
      const taken = await this.screens.exists({
        where: { pair_code_hash: hashBoardToken(code) },
      });
      if (!taken) break;
      code = newPairCode();
    }

    const token = newBoardToken();
    const expiresAt = new Date(now.getTime() + PAIR_TTL_MS);
    await this.screens.save(
      this.screens.create({
        name: 'TV do pátio',
        token_hash: hashBoardToken(token),
        pair_code_hash: hashBoardToken(code),
        pair_expires_at: expiresAt,
        tenant: null,
        createdBy: null,
      }),
    );

    return { token, code, expires_at: expiresAt };
  }

  // ------------------------------------------------------------------
  // Escritório (JWT): liga, lista e desliga TVs
  // ------------------------------------------------------------------

  private async office(userId: number) {
    const me = await this.usersService.findById(userId);
    if (!me.tenant || !isOffice(me.role)) {
      throw new ForbiddenException(
        'Só o escritório (dono e recepção) liga ou desliga a TV do pátio.',
      );
    }
    return { me, tenantId: me.tenant.id };
  }

  /** O escritório digita o código que a TV mostra: a TV passa a ser desta oficina. */
  async claimScreen(userId: number, dto: ClaimScreenDto) {
    const { me, tenantId } = await this.office(userId);
    const code = normalizePairCode(dto.code);
    const notFound = new NotFoundException(
      'Código não encontrado ou vencido. Confira o que está na TV (o código muda a cada 10 minutos).',
    );
    if (!code) throw notFound;

    const screen = await this.screens.findOne({
      where: { pair_code_hash: hashBoardToken(code), revoked_at: IsNull() },
      relations: { tenant: true },
    });
    const waiting = screen && !screen.tenant && screen.pair_expires_at;
    if (!screen || !waiting || screen.pair_expires_at!.getTime() < Date.now()) {
      throw notFound;
    }

    screen.tenant = { id: tenantId } as Tenants;
    screen.createdBy = { user_id: me.user_id } as Users;
    screen.name = dto.name?.trim() || 'TV do pátio';
    screen.pair_code_hash = null;
    screen.pair_expires_at = null;
    screen.paired_at = new Date();
    await this.screens.save(screen);

    return {
      screen_id: screen.screen_id,
      name: screen.name,
      paired_at: screen.paired_at,
    };
  }

  async listScreens(userId: number) {
    const { tenantId } = await this.office(userId);
    const rows = await this.screens.find({
      where: { tenant: { id: tenantId }, revoked_at: IsNull() },
      order: { created_at: 'DESC' },
    });
    return rows.map((s) => ({
      screen_id: s.screen_id,
      name: s.name,
      paired_at: s.paired_at,
      last_seen_at: s.last_seen_at,
    }));
  }

  async revokeScreen(userId: number, screenId: number) {
    const { tenantId } = await this.office(userId);
    const screen = await this.screens.findOne({
      where: {
        screen_id: screenId,
        tenant: { id: tenantId },
        revoked_at: IsNull(),
      },
    });
    if (!screen) throw new NotFoundException('TV não encontrada.');

    screen.revoked_at = new Date();
    await this.screens.save(screen);
    return { screen_id: screen.screen_id, revoked: true };
  }

  // ------------------------------------------------------------------
  // TV (token, só leitura)
  // ------------------------------------------------------------------

  private async screenByToken(
    token: string | undefined,
  ): Promise<YardBoardScreens> {
    if (!token || !BOARD_TOKEN_PATTERN.test(token)) {
      throw new UnauthorizedException(
        'Esta TV não está ligada ao OficinaSync.',
      );
    }
    const screen = await this.screens.findOne({
      where: { token_hash: hashBoardToken(token), revoked_at: IsNull() },
      relations: { tenant: true },
    });
    const expiredPairing =
      screen &&
      !screen.tenant &&
      (!screen.pair_expires_at ||
        screen.pair_expires_at.getTime() < Date.now());
    if (!screen || expiredPairing) {
      throw new UnauthorizedException(
        'Esta TV foi desligada ou o código venceu. Gere outro código.',
      );
    }
    return screen;
  }

  async feed(token: string | undefined) {
    const screen = await this.screenByToken(token);
    // ainda esperando o escritório digitar o código: a TV só fica mostrando o código
    if (!screen.tenant) {
      return { paired: false as const, expires_at: screen.pair_expires_at };
    }
    const tenantId = screen.tenant.id;
    const now = new Date();

    if (shouldTouch(screen.last_seen_at, now)) {
      await this.screens.update(
        { screen_id: screen.screen_id },
        { last_seen_at: now },
      );
    }

    const startOfToday = brtDayStart(brtDateString(now));

    const orders = await this.orders
      .createQueryBuilder('so')
      .leftJoinAndSelect('so.car', 'car')
      .leftJoinAndSelect('so.user', 'opener')
      .leftJoinAndSelect('so.responsible', 'responsible')
      .leftJoinAndSelect('so.sections', 'section')
      .leftJoinAndSelect(
        'section.medias',
        'media',
        'media.label = :frontLabel AND section.type = :checkinType',
        { frontLabel: FRONT_PHOTO_LABEL, checkinType: SectionType.CHECKIN },
      )
      .where('so.tenant_id = :tenantId', { tenantId })
      .andWhere(
        new Brackets((qb) => {
          qb.where('so.status IN (:...active)', {
            active: [Status.OPEN, Status.IN_PROGRESS],
          }).orWhere(
            '(so.status = :done AND so.finished_at >= :startOfToday)',
            { done: Status.DONE, startOfToday },
          );
        }),
      )
      .getMany();

    const ids = orders.map((o) => o.service_order_id);
    const helpers = ids.length
      ? await this.participants.find({
          where: {
            serviceOrder: { service_order_id: In(ids) },
            tenant: { id: tenantId },
          },
          relations: { user: true, serviceOrder: true },
          order: { participant_id: 'ASC' },
        })
      : [];

    // a mesma pessoa aparece em vários carros: assina a foto dela uma vez só
    const faceUrls = new Map<number, Promise<string | null>>();
    const face = async (u: Users, lead: boolean): Promise<BoardFace> => {
      if (!faceUrls.has(u.user_id))
        faceUrls.set(u.user_id, avatarUrlOf(this.minio, u));
      return {
        user_id: u.user_id,
        name: u.name,
        avatar_url: await faceUrls.get(u.user_id)!,
        lead,
      };
    };

    const cards: BoardCard[] = await Promise.all(
      orders.map(async (o) => {
        const sections = o.sections ?? [];
        const stage = stageOf(
          o.status,
          sections.map((s) => s.type),
        );

        const front = sections.find((s) => s.type === SectionType.CHECKIN)
          ?.medias?.[0];
        const photo_url = front
          ? await this.minio
              .getPresignedUrl(front.object_name, PHOTO_URL_SECONDS)
              .catch(() => null)
          : null;

        const lead = o.responsible ?? o.user;
        const crew = helpers
          .filter(
            (h) =>
              h.serviceOrder.service_order_id === o.service_order_id &&
              h.user.user_id !== lead.user_id,
          )
          .map((h) => h.user);

        const lastSection = sections
          .map((s) => new Date(s.created_at).getTime())
          .reduce((a, b) => Math.max(a, b), new Date(o.created_at).getTime());

        return {
          id: o.service_order_id,
          plate: o.car?.plate ?? null,
          brand: o.car?.brand ?? null,
          model: o.car?.model ?? null,
          color: o.car?.color ?? null,
          year: o.car?.year ?? null,
          photo_url,
          stage,
          stage_label: STAGE_LABELS[stage],
          entered_at: o.created_at,
          stage_since:
            stage === 'ready' && o.finished_at
              ? o.finished_at
              : new Date(lastSection),
          team: [
            await face(lead, true),
            ...(await Promise.all(crew.map((u) => face(u, false)))),
          ],
        };
      }),
    );

    cards.sort(compareCards);

    return {
      paired: true as const,
      workshop: { name: screen.tenant.name },
      screen: { name: screen.name },
      generated_at: now,
      refresh_seconds: REFRESH_SECONDS,
      cards: cards.slice(0, MAX_CARDS),
    };
  }
}
