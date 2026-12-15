import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import type { Response } from 'express';
import { DataSource } from 'typeorm';

type Stream = {
  userId: number;
  tenantId: number;
  /** Fim do token (segundos). Passou disso, a conexão fecha e o app pede login de novo. */
  exp: number | null;
  res: Response;
};

/** Máximo de aparelhos/abas ao vivo por pessoa — o mais antigo cai se passar. */
const MAX_STREAMS_PER_USER = 6;
const HEARTBEAT_MS = 25_000;

/**
 * Entrega ao vivo do chat (Server-Sent Events): cada aparelho com o app aberto mantém uma
 * conexão; mensagem nova é escrita nas conexões de quem deve receber.
 * Guarda as conexões na memória do processo — vale porque a API roda num container só
 * (docker-compose.prod.yml). Se um dia rodar em mais de um, precisa de um canal compartilhado.
 */
@Injectable()
export class ChatEventsService implements OnModuleDestroy {
  private readonly logger = new Logger(ChatEventsService.name);
  private readonly streams = new Set<Stream>();
  private readonly timer: NodeJS.Timeout;

  constructor(private readonly dataSource: DataSource) {
    this.timer = setInterval(() => void this.heartbeat(), HEARTBEAT_MS);
    this.timer.unref();
  }

  onModuleDestroy() {
    clearInterval(this.timer);
    for (const s of this.streams) s.res.end();
    this.streams.clear();
  }

  attach(
    userId: number,
    tenantId: number,
    exp: number | null,
    res: Response,
  ): void {
    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();
    // o navegador tenta de novo sozinho em 3s se cair; o comentário inicial abre o fluxo
    res.write('retry: 3000\n: conectado\n\n');

    const stream: Stream = { userId, tenantId, exp, res };
    const mine = [...this.streams].filter((s) => s.userId === userId);
    if (mine.length >= MAX_STREAMS_PER_USER) this.close(mine[0]);
    this.streams.add(stream);

    res.on('close', () => this.streams.delete(stream));
  }

  /** Quantas conexões abertas (usado nos testes). */
  count(userId?: number): number {
    return [...this.streams].filter(
      (s) => userId === undefined || s.userId === userId,
    ).length;
  }

  /** Manda o evento a todo mundo da oficina (`userIds` null) ou só a essas pessoas. */
  send(
    tenantId: number,
    userIds: number[] | null,
    event: string,
    data: unknown,
  ): void {
    const frame = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const s of this.streams) {
      if (s.tenantId !== tenantId) continue;
      if (userIds && !userIds.includes(s.userId)) continue;
      this.write(s, frame);
    }
  }

  private write(s: Stream, frame: string) {
    try {
      s.res.write(frame);
    } catch {
      this.streams.delete(s);
    }
  }

  private close(s: Stream, event?: string) {
    if (event) this.write(s, `event: ${event}\ndata: {}\n\n`);
    this.streams.delete(s);
    s.res.end();
  }

  /** A cada 25s: mantém a conexão viva e derruba quem foi desativado ou teve o login vencido. */
  async heartbeat(): Promise<void> {
    if (this.streams.size === 0) return;
    const now = Math.floor(Date.now() / 1000);
    for (const s of [...this.streams]) {
      if (s.exp !== null && s.exp <= now) this.close(s, 'logout');
    }

    const ids = [...new Set([...this.streams].map((s) => s.userId))];
    if (ids.length > 0) {
      try {
        const rows: { user_id: number; is_active: boolean }[] =
          await this.dataSource.query(
            `SELECT user_id, is_active FROM users WHERE user_id IN (${ids.map((_, i) => `@${i}`).join(',')})`,
            ids,
          );
        const active = new Set(
          rows.filter((r) => r.is_active).map((r) => r.user_id),
        );
        for (const s of [...this.streams]) {
          if (!active.has(s.userId)) this.close(s, 'logout');
        }
      } catch (err) {
        this.logger.warn(
          `não consegui conferir quem está ativo: ${String(err)}`,
        );
      }
    }

    for (const s of this.streams) this.write(s, ': ping\n\n');
  }
}
