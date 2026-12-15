import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { createHash } from 'crypto';
import { In, Repository } from 'typeorm';
import { Tenants } from '../tenants/tenants.entity';
import { Users } from '../users/users.entity';
import { AppSettings } from './app-setting.entity';
import type { PushPayload } from './chat-logic';
import { PushSubscriptions } from './push-subscription.entity';
import {
  encryptPayload,
  generateVapidKeys,
  isAllowedPushEndpoint,
  vapidAuthorization,
  type VapidKeys,
} from './web-push';

const VAPID_SETTING = 'vapid_keys';

/**
 * Aviso no celular com o app FECHADO (Web Push). As chaves do servidor (VAPID) nascem sozinhas
 * na primeira vez e ficam em `app_settings` — nada para configurar na VPS. Se VAPID_PUBLIC_KEY e
 * VAPID_PRIVATE_KEY estiverem no .env, valem essas.
 */
@Injectable()
export class PushService {
  private readonly logger = new Logger(PushService.name);
  private keys: Promise<VapidKeys> | null = null;

  constructor(
    @InjectRepository(AppSettings)
    private readonly settings: Repository<AppSettings>,
    @InjectRepository(PushSubscriptions)
    private readonly subs: Repository<PushSubscriptions>,
    private readonly config: ConfigService,
  ) {}

  getKeys(): Promise<VapidKeys> {
    if (!this.keys) {
      this.keys = this.loadKeys().catch((err) => {
        this.keys = null;
        throw err;
      });
    }
    return this.keys;
  }

  private async loadKeys(): Promise<VapidKeys> {
    const pub = this.config.get<string>('VAPID_PUBLIC_KEY');
    const priv = this.config.get<string>('VAPID_PRIVATE_KEY');
    if (pub && priv) return { publicKey: pub, privateKey: priv };

    const existing = await this.settings.findOne({
      where: { setting_key: VAPID_SETTING },
    });
    if (existing) return JSON.parse(existing.value) as VapidKeys;

    const fresh = generateVapidKeys();
    try {
      await this.settings.insert({
        setting_key: VAPID_SETTING,
        value: JSON.stringify(fresh),
      });
      return fresh;
    } catch {
      // outra requisição criou ao mesmo tempo: vale a que ficou gravada
      const saved = await this.settings.findOneOrFail({
        where: { setting_key: VAPID_SETTING },
      });
      return JSON.parse(saved.value) as VapidKeys;
    }
  }

  private subject(): string {
    const front = this.config.get<string>('FRONTEND_URL') ?? '';
    return front.startsWith('https://')
      ? new URL(front).origin
      : 'https://oficinasync.com.br';
  }

  async subscribe(
    user: Users,
    tenant: Tenants,
    input: { endpoint: string; p256dh: string; auth: string },
  ): Promise<{ ok: true }> {
    if (!isAllowedPushEndpoint(input.endpoint)) {
      throw new BadRequestException('Esse navegador não é aceito para avisos.');
    }
    const endpoint_hash = createHash('sha256')
      .update(input.endpoint)
      .digest('hex');
    const existing = await this.subs.findOne({ where: { endpoint_hash } });
    // o mesmo aparelho trocando de conta passa a avisar só a conta nova
    const row = existing ?? this.subs.create({ endpoint_hash });
    row.endpoint = input.endpoint;
    row.p256dh = input.p256dh;
    row.auth = input.auth;
    row.user = user;
    row.tenant = tenant;
    await this.subs.save(row);
    return { ok: true };
  }

  async unsubscribe(userId: number, endpoint: string): Promise<{ ok: true }> {
    const endpoint_hash = createHash('sha256').update(endpoint).digest('hex');
    await this.subs.delete({ endpoint_hash, user: { user_id: userId } });
    return { ok: true };
  }

  /** Manda o aviso para todos os aparelhos dessas pessoas. Nunca lança: aviso falhar não pode travar o chat. */
  async notify(
    tenantId: number,
    userIds: number[],
    payload: PushPayload,
  ): Promise<number> {
    if (userIds.length === 0) return 0;
    let keys: VapidKeys;
    try {
      keys = await this.getKeys();
    } catch (err) {
      this.logger.warn(`sem chaves de aviso: ${String(err)}`);
      return 0;
    }

    const targets = await this.subs.find({
      where: { user: { user_id: In(userIds) }, tenant: { id: tenantId } },
    });
    const body = Buffer.from(JSON.stringify(payload));
    let delivered = 0;

    await Promise.all(
      targets.map(async (t) => {
        try {
          const res = await fetch(t.endpoint, {
            method: 'POST',
            headers: {
              Authorization: vapidAuthorization(
                t.endpoint,
                keys,
                this.subject(),
              ),
              'Content-Encoding': 'aes128gcm',
              'Content-Type': 'application/octet-stream',
              TTL: payload.urgent ? '3600' : '86400',
              Urgency: 'high',
              Topic: payload.tag.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32),
            },
            body: new Uint8Array(encryptPayload(body, t)),
            signal: AbortSignal.timeout(10_000),
          });
          if (res.status === 404 || res.status === 410) {
            // o aparelho desinstalou ou tirou a permissão: para de tentar
            await this.subs.delete({ subscription_id: t.subscription_id });
          } else if (res.ok) {
            delivered += 1;
          } else {
            this.logger.warn(
              `aviso recusado (${res.status}) por ${new URL(t.endpoint).hostname}`,
            );
          }
        } catch (err) {
          this.logger.warn(`aviso não enviado: ${String(err)}`);
        }
      }),
    );
    return delivered;
  }
}
