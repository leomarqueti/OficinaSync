import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  PayloadTooLargeException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Not, Repository } from 'typeorm';
import { MediaService } from '../medias/media.service';
import { exceedsQuota } from '../minio/upload-limits';
import { MinioService } from '../minio/minio.service';
import { Role } from '../users/role.enum';
import { Users } from '../users/users.entity';
import { UsersService } from '../users/users.service';
import {
  ChatConversations,
  ConversationKind,
} from './chat-conversation.entity';
import { ChatEventsService } from './chat-events.service';
import {
  GROUP_KEY,
  MAX_BODY,
  clampLimit,
  cleanBody,
  directKey,
  parseFlag,
  previewOf,
  pushPayloadFor,
} from './chat-logic';
import { ChatMessages } from './chat-message.entity';
import { ChatReads } from './chat-read.entity';
import { PushService } from './push.service';

export const GROUP_TITLE = 'Oficina toda';

type Person = { user_id: number; name: string; role: Role };

export type MessageView = {
  message_id: number;
  conversation_id: number;
  sender: { user_id: number; name: string };
  body: string | null;
  urgent: boolean;
  photo_url: string | null;
  created_at: Date;
};

export type ConversationView = {
  /** null = particular que ainda não teve mensagem (nasce ao abrir). */
  conversation_id: number | null;
  kind: ConversationKind;
  title: string;
  other_user: Person | null;
  members_count: number | null;
  last_message: {
    preview: string;
    at: Date;
    sender_id: number;
    sender_name: string;
    urgent: boolean;
  } | null;
  unread: number;
  urgent_unread: boolean;
};

type Me = Users & { tenant: NonNullable<Users['tenant']> };

const person = (u: Users): Person => ({
  user_id: u.user_id,
  name: u.name,
  role: u.role,
});

/**
 * Chat interno da oficina: "Oficina toda" (todo mundo ativo) + conversas particulares entre duas
 * pessoas. Só gente da MESMA oficina conversa; funcionário desativado perde o acesso na hora
 * (JwtAuthGuard) e some da lista. Nada daqui chega ao cliente da oficina.
 */
@Injectable()
export class ChatService {
  constructor(
    @InjectRepository(ChatConversations)
    private readonly conversations: Repository<ChatConversations>,
    @InjectRepository(ChatMessages)
    private readonly messages: Repository<ChatMessages>,
    @InjectRepository(ChatReads)
    private readonly reads: Repository<ChatReads>,
    @InjectRepository(Users)
    private readonly users: Repository<Users>,
    private readonly usersService: UsersService,
    private readonly minio: MinioService,
    private readonly mediaService: MediaService,
    private readonly events: ChatEventsService,
    private readonly push: PushService,
    private readonly config: ConfigService,
  ) {}

  async me(userId: number): Promise<Me> {
    const me = await this.usersService.findById(userId);
    if (!me.tenant)
      throw new ForbiddenException(
        'Termine o cadastro da oficina para usar as conversas.',
      );
    return me as Me;
  }

  private activeTeam(tenantId: number): Promise<Users[]> {
    return this.users.find({
      where: { tenant: { id: tenantId }, is_active: true },
      order: { name: 'ASC' },
    });
  }

  private async findOrCreate(
    me: Me,
    key: string,
    build: () => Partial<ChatConversations>,
  ) {
    const where = { tenant: { id: me.tenant.id }, member_key: key };
    const found = await this.conversations.findOne({
      where,
      relations: { userA: true, userB: true, tenant: true },
    });
    if (found) return found;
    try {
      await this.conversations.insert({
        tenant: me.tenant,
        member_key: key,
        ...build(),
      });
    } catch {
      // duas pessoas abriram ao mesmo tempo: a chave única segura uma só
    }
    return this.conversations.findOneOrFail({
      where,
      relations: { userA: true, userB: true, tenant: true },
    });
  }

  private ensureGroup(me: Me) {
    return this.findOrCreate(me, GROUP_KEY, () => ({
      kind: ConversationKind.GROUP,
    }));
  }

  /** A conversa, se a pessoa pode ver. Outra oficina ou particular de outros = "não encontrada" (não confirma que existe). */
  private async load(
    conversationId: number,
    me: Me,
  ): Promise<ChatConversations> {
    const conv = await this.conversations.findOne({
      where: { conversation_id: conversationId },
      relations: { userA: true, userB: true, tenant: true },
    });
    const isMine =
      conv &&
      conv.tenant.id === me.tenant.id &&
      (conv.kind === ConversationKind.GROUP ||
        conv.userA?.user_id === me.user_id ||
        conv.userB?.user_id === me.user_id);
    if (!conv || !isMine)
      throw new NotFoundException('Conversa não encontrada.');
    return conv;
  }

  private otherOf(conv: ChatConversations, me: Me): Users | null {
    if (conv.kind !== ConversationKind.DIRECT) return null;
    return conv.userA?.user_id === me.user_id ? conv.userB : conv.userA;
  }

  async header(conversationId: number, userId: number) {
    const me = await this.me(userId);
    const conv = await this.load(conversationId, me);
    const other = this.otherOf(conv, me);
    const members =
      conv.kind === ConversationKind.GROUP
        ? await this.activeTeam(me.tenant.id)
        : null;
    return {
      conversation_id: conv.conversation_id,
      kind: conv.kind,
      title: other ? other.name : GROUP_TITLE,
      other_user: other ? person(other) : null,
      other_active: other ? other.is_active : true,
      members: members ? members.map(person) : null,
    };
  }

  async openDirect(userId: number, otherId: number) {
    const me = await this.me(userId);
    if (otherId === me.user_id)
      throw new BadRequestException('Escolha outra pessoa da equipe.');
    const other = await this.users.findOne({
      where: {
        user_id: otherId,
        tenant: { id: me.tenant.id },
        is_active: true,
      },
    });
    if (!other)
      throw new NotFoundException('Funcionário não encontrado na sua oficina.');

    const [a, b] = me.user_id < other.user_id ? [me, other] : [other, me];
    const conv = await this.findOrCreate(
      me,
      directKey(me.user_id, other.user_id),
      () => ({
        kind: ConversationKind.DIRECT,
        userA: a,
        userB: b,
      }),
    );
    return {
      conversation_id: conv.conversation_id,
      kind: conv.kind,
      title: other.name,
      other_user: person(other),
    };
  }

  private async unreadRows(me: Me) {
    const rows: { conversation_id: number; unread: number; urgent: number }[] =
      await this.messages.query(
        `SELECT m.conversation_id, COUNT(*) AS unread, MAX(CAST(m.urgent AS int)) AS urgent
         FROM chat_messages m
         JOIN chat_conversations c ON c.conversation_id = m.conversation_id
         LEFT JOIN chat_reads r ON r.conversation_id = m.conversation_id AND r.user_id = @0
        WHERE c.tenant_id = @1
          AND m.sender_user_id <> @0
          AND m.message_id > COALESCE(r.last_read_message_id, 0)
          AND (c.kind = 'group' OR c.user_a_id = @0 OR c.user_b_id = @0)
          AND (c.kind = 'direct' OR m.created_at >= @2)
          AND NOT EXISTS (SELECT 1 FROM users ox
                           WHERE c.kind = 'direct' AND ox.user_id IN (c.user_a_id, c.user_b_id) AND ox.is_active = 0)
        GROUP BY m.conversation_id`,
        // quem entrou depois não ganha "não lidas" de tudo que o grupo falou antes dele
        [me.user_id, me.tenant.id, me.created_at],
      );
    return rows.map((r) => ({
      conversation_id: Number(r.conversation_id),
      unread: Number(r.unread),
      urgent: Number(r.urgent) > 0,
    }));
  }

  /** Total para o selinho do menu + por conversa. */
  async unread(userId: number) {
    const me = await this.me(userId);
    const rows = await this.unreadRows(me);
    return {
      total: rows.reduce((sum, r) => sum + r.unread, 0),
      urgent: rows.some((r) => r.urgent),
      conversations: rows,
    };
  }

  async list(userId: number): Promise<ConversationView[]> {
    const me = await this.me(userId);
    const group = await this.ensureGroup(me);
    const team = await this.activeTeam(me.tenant.id);
    const directs = await this.conversations.find({
      where: [
        {
          tenant: { id: me.tenant.id },
          kind: ConversationKind.DIRECT,
          userA: { user_id: me.user_id },
        },
        {
          tenant: { id: me.tenant.id },
          kind: ConversationKind.DIRECT,
          userB: { user_id: me.user_id },
        },
      ],
      relations: { userA: true, userB: true },
    });

    const ids = [
      group.conversation_id,
      ...directs.map((d) => d.conversation_id),
    ];
    const lastRows: {
      conversation_id: number;
      body: string | null;
      photo_object_name: string | null;
      urgent: boolean;
      created_at: Date;
      sender_user_id: number;
      sender_name: string;
    }[] = await this.messages.query(
      `SELECT c.conversation_id, m.body, m.photo_object_name, m.urgent, m.created_at, m.sender_user_id, u.name AS sender_name
         FROM chat_conversations c
        CROSS APPLY (SELECT TOP 1 mm.* FROM chat_messages mm
                      WHERE mm.conversation_id = c.conversation_id ORDER BY mm.message_id DESC) m
         JOIN users u ON u.user_id = m.sender_user_id
        WHERE c.conversation_id IN (${ids.map((_, i) => `@${i}`).join(',')})`,
      ids,
    );
    const last = new Map(lastRows.map((r) => [Number(r.conversation_id), r]));
    const unread = new Map(
      (await this.unreadRows(me)).map((r) => [r.conversation_id, r]),
    );

    const view = (
      conv: ChatConversations | null,
      title: string,
      other: Users | null,
      membersCount: number | null,
    ): ConversationView => {
      const l = conv ? last.get(conv.conversation_id) : undefined;
      const u = conv ? unread.get(conv.conversation_id) : undefined;
      return {
        conversation_id: conv?.conversation_id ?? null,
        kind: other ? ConversationKind.DIRECT : ConversationKind.GROUP,
        title,
        other_user: other ? person(other) : null,
        members_count: membersCount,
        last_message: l
          ? {
              preview:
                l.urgent && !l.body && !l.photo_object_name
                  ? '🚨 Chamando atenção'
                  : previewOf(l.body, Boolean(l.photo_object_name)),
              at: l.created_at,
              sender_id: Number(l.sender_user_id),
              sender_name: l.sender_name,
              urgent: Boolean(l.urgent),
            }
          : null,
        unread: u?.unread ?? 0,
        urgent_unread: u?.urgent ?? false,
      };
    };

    const byOther = new Map<number, ChatConversations>();
    for (const d of directs) {
      const other = this.otherOf(d, me);
      if (other) byOther.set(other.user_id, d);
    }

    const people = team
      .filter((t) => t.user_id !== me.user_id)
      .map((t) => view(byOther.get(t.user_id) ?? null, t.name, t, null))
      .sort((x, y) => {
        const ax = x.last_message ? new Date(x.last_message.at).getTime() : 0;
        const ay = y.last_message ? new Date(y.last_message.at).getTime() : 0;
        return ay - ax || x.title.localeCompare(y.title, 'pt-BR');
      });

    return [view(group, GROUP_TITLE, null, team.length), ...people];
  }

  private async toView(m: ChatMessages): Promise<MessageView> {
    return {
      message_id: m.message_id,
      conversation_id: m.conversation.conversation_id,
      sender: { user_id: m.sender.user_id, name: m.sender.name },
      body: m.body,
      urgent: Boolean(m.urgent),
      photo_url: m.photo_object_name
        ? await this.minio.getPresignedUrl(m.photo_object_name)
        : null,
      created_at: m.created_at,
    };
  }

  /** Mensagens em ordem de envio. `before` = buscar as anteriores a essa (rolar para cima). */
  async history(
    conversationId: number,
    userId: number,
    before?: string,
    limit?: string,
  ) {
    const me = await this.me(userId);
    const conv = await this.load(conversationId, me);
    const beforeId = Number.parseInt(String(before ?? ''), 10);
    const take = clampLimit(limit);

    const qb = this.messages
      .createQueryBuilder('m')
      .innerJoinAndSelect('m.sender', 's')
      .innerJoinAndSelect('m.conversation', 'c')
      .where('c.conversation_id = :id', { id: conv.conversation_id })
      .orderBy('m.message_id', 'DESC')
      .take(take + 1);
    if (Number.isFinite(beforeId) && beforeId > 0)
      qb.andWhere('m.message_id < :beforeId', { beforeId });

    const rows = await qb.getMany();
    const hasMore = rows.length > take;
    const page = rows.slice(0, take).reverse();
    const read = await this.reads.findOne({
      where: {
        conversation: { conversation_id: conv.conversation_id },
        user: { user_id: me.user_id },
      },
    });
    return {
      messages: await Promise.all(page.map((m) => this.toView(m))),
      has_more: hasMore,
      last_read_message_id: read?.last_read_message_id ?? 0,
    };
  }

  private async quotaBytes(
    tenantId: number,
  ): Promise<{ used: number; quota: number }> {
    const quota =
      Number(this.config.get('TENANT_STORAGE_QUOTA_MB') ?? 2048) * 1024 * 1024;
    return {
      used: await this.mediaService.getTenantUsageBytes(tenantId),
      quota,
    };
  }

  async send(
    conversationId: number,
    userId: number,
    input: { body?: unknown; urgent?: unknown },
    file?: Express.Multer.File,
  ): Promise<MessageView> {
    const me = await this.me(userId);
    const conv = await this.load(conversationId, me);
    const body = cleanBody(input.body);
    const urgent = parseFlag(input.urgent);

    if (!body && !file && !urgent)
      throw new BadRequestException('Escreva alguma coisa ou mande uma foto.');
    if (body && body.length > MAX_BODY) {
      throw new BadRequestException(
        `Mensagem muito grande (máximo ${MAX_BODY} letras).`,
      );
    }

    const other = this.otherOf(conv, me);
    if (conv.kind === ConversationKind.DIRECT) {
      const stillHere =
        other &&
        (await this.users.exist({
          where: {
            user_id: other.user_id,
            tenant: { id: me.tenant.id },
            is_active: true,
          },
        }));
      if (!stillHere)
        throw new BadRequestException(
          'Essa pessoa foi desativada e não recebe mais mensagens.',
        );
    }

    let photo: { object_name: string; mime_type: string; size: number } | null =
      null;
    if (file) {
      const { used, quota } = await this.quotaBytes(me.tenant.id);
      if (exceedsQuota(used, file.size, quota)) {
        throw new PayloadTooLargeException(
          'Limite de armazenamento da oficina atingido. Fale com o suporte para ampliar.',
        );
      }
      photo = await this.minio.upload(file, { onlyImages: true });
    }

    const saved = await this.messages.save(
      this.messages.create({
        conversation: conv,
        tenant: me.tenant,
        sender: me,
        body,
        urgent,
        photo_object_name: photo?.object_name ?? null,
        photo_mime: photo?.mime_type ?? null,
        photo_size: photo?.size ?? null,
      }),
    );
    await this.conversations.update(
      { conversation_id: conv.conversation_id },
      { last_message_at: saved.created_at },
    );
    await this.setRead(conv, me, saved.message_id);

    const view = await this.toView(
      Object.assign(saved, { conversation: conv, sender: me }),
    );

    if (conv.kind === ConversationKind.GROUP) {
      this.events.send(me.tenant.id, null, 'message', view);
    } else {
      this.events.send(
        me.tenant.id,
        [conv.userA!.user_id, conv.userB!.user_id],
        'message',
        view,
      );
    }

    const recipients =
      conv.kind === ConversationKind.GROUP
        ? (
            await this.users.find({
              where: {
                tenant: { id: me.tenant.id },
                is_active: true,
                user_id: Not(me.user_id),
              },
              select: { user_id: true },
            })
          ).map((u) => u.user_id)
        : [other!.user_id];
    void this.push.notify(
      me.tenant.id,
      recipients,
      pushPayloadFor({
        conversationId: conv.conversation_id,
        isGroup: conv.kind === ConversationKind.GROUP,
        senderName: me.name,
        body,
        hasPhoto: Boolean(photo),
        urgent,
      }),
    );

    return view;
  }

  private async setRead(
    conv: ChatConversations,
    me: Me,
    messageId: number,
  ): Promise<number> {
    const where = {
      conversation: { conversation_id: conv.conversation_id },
      user: { user_id: me.user_id },
    };
    let row = await this.reads.findOne({ where });
    if (!row) {
      try {
        await this.reads.insert({
          conversation: conv,
          user: me,
          last_read_message_id: messageId,
        });
        return messageId;
      } catch {
        row = await this.reads.findOneOrFail({ where });
      }
    }
    if (messageId > row.last_read_message_id) {
      await this.reads.update(
        { read_id: row.read_id },
        { last_read_message_id: messageId },
      );
      return messageId;
    }
    return row.last_read_message_id;
  }

  async markRead(conversationId: number, userId: number, messageId: number) {
    const me = await this.me(userId);
    const conv = await this.load(conversationId, me);
    const max: { max_id: number | null }[] = await this.messages.query(
      'SELECT MAX(message_id) AS max_id FROM chat_messages WHERE conversation_id = @0',
      [conv.conversation_id],
    );
    const target = Math.min(messageId, Number(max[0]?.max_id ?? 0));
    const lastRead = target > 0 ? await this.setRead(conv, me, target) : 0;
    // os outros aparelhos da mesma pessoa apagam o selinho também
    this.events.send(me.tenant.id, [me.user_id], 'read', {
      conversation_id: conv.conversation_id,
      last_read_message_id: lastRead,
    });
    return {
      conversation_id: conv.conversation_id,
      last_read_message_id: lastRead,
    };
  }
}
