import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { brtDateString } from '../internal/day-range';
import { isOffice } from '../internal/internal-access';
import { ServiceOrderParts } from '../internal/service-order-part.entity';
import { ServiceOrderServices } from '../internal/service-order-service.entity';
import { orderClient } from '../serviceOrder/order-client';
import { ServiceOrders } from '../serviceOrder/serviceOrder.entity';
import { Status } from '../serviceOrder/status.enum';
import { Tenants } from '../tenants/tenants.entity';
import { Users } from '../users/users.entity';
import { UsersService } from '../users/users.service';
import {
  CreateReminderRuleDto,
  UpdateReminderRuleDto,
} from './dto/reminder-rule.dto';
import { SetReminderStateDto } from './dto/reminder-state.dto';
import {
  DueResult,
  KmReading,
  Urgency,
  cleanTerms,
  computeDue,
  daysBetween,
  matchesTerms,
  urgencyOf,
} from './reminder-logic';
import { ServiceReminderRules } from './reminder-rule.entity';
import { ReminderStatus, ServiceReminderStates } from './reminder-state.entity';

const MAX_RULES = 50;

/** Em que aba da tela o lembrete aparece. */
export type ReminderView = 'to_remind' | 'snoozed' | 'reminded' | 'done';

export type ReminderItem = {
  key: string;
  rule: {
    rule_id: number;
    name: string;
    interval_months: number | null;
    interval_km: number | null;
    message_template: string | null;
  };
  car: {
    car_id: number;
    plate: string;
    brand: string | null;
    model: string | null;
    year: number | null;
  };
  client: { client_id: number; name: string; phone: string | null } | null;
  last_service: {
    service_order_id: number;
    date: string;
    km: number | null;
    description: string;
  };
  due: DueResult;
  urgency: Urgency;
  /** Dias até vencer (negativo = vencido há tantos dias). */
  days_left: number;
  /** OS aberta desse carro agora (o carro está na oficina). */
  in_shop_order_id: number | null;
  state: {
    status: ReminderStatus;
    snoozed_until: string | null;
    note: string | null;
    updated_at: Date;
    updated_by_name: string | null;
  } | null;
  view: ReminderView;
};

type OrderRow = {
  id: number;
  status: Status;
  date: string;
  km: number | null;
  createdAt: Date;
  order: ServiceOrders;
};

@Injectable()
export class RemindersService {
  constructor(
    @InjectRepository(ServiceReminderRules)
    private readonly rules: Repository<ServiceReminderRules>,
    @InjectRepository(ServiceReminderStates)
    private readonly states: Repository<ServiceReminderStates>,
    @InjectRepository(ServiceOrders)
    private readonly orders: Repository<ServiceOrders>,
    @InjectRepository(ServiceOrderServices)
    private readonly services: Repository<ServiceOrderServices>,
    @InjectRepository(ServiceOrderParts)
    private readonly parts: Repository<ServiceOrderParts>,
    private readonly usersService: UsersService,
  ) {}

  /** Só o escritório (dono e recepção) vê e mexe nos lembretes: eles têm o telefone dos clientes. */
  private async office(
    userId: number,
  ): Promise<{ user: Users; tenant: Tenants }> {
    const user = await this.usersService.findById(userId);
    if (!user.tenant) throw new ForbiddenException('Usuário sem oficina.');
    if (!isOffice(user.role)) {
      throw new ForbiddenException(
        'Só o escritório (dono e recepção) cuida dos lembretes de serviço.',
      );
    }
    return { user, tenant: user.tenant };
  }

  private toRuleDto(rule: ServiceReminderRules) {
    return {
      rule_id: rule.rule_id,
      name: rule.name,
      terms: rule.terms,
      interval_months: rule.interval_months,
      interval_km: rule.interval_km,
      message_template: rule.message_template,
      is_active: rule.is_active,
    };
  }

  private async findRule(ruleId: number, tenantId: number) {
    const rule = await this.rules.findOne({
      where: { rule_id: ruleId, tenant: { id: tenantId } },
    });
    if (!rule) throw new NotFoundException('Prazo não encontrado.');
    return rule;
  }

  // ---------- Prazos (configuração) ----------

  async listRules(userId: number) {
    const { tenant } = await this.office(userId);
    const rules = await this.rules.find({
      where: { tenant: { id: tenant.id } },
      order: { name: 'ASC' },
    });
    return rules.map((r) => this.toRuleDto(r));
  }

  async createRule(userId: number, dto: CreateReminderRuleDto) {
    const { tenant } = await this.office(userId);
    const count = await this.rules.count({
      where: { tenant: { id: tenant.id } },
    });
    if (count >= MAX_RULES)
      throw new BadRequestException(
        `Limite de ${MAX_RULES} prazos por oficina.`,
      );

    const terms = cleanTerms(dto.terms);
    if (terms.length === 0)
      throw new BadRequestException(
        'Informe pelo menos uma palavra que identifica o serviço.',
      );
    const months = dto.interval_months ?? null;
    const km = dto.interval_km ?? null;
    if (months === null && km === null)
      throw new BadRequestException(
        'Informe o prazo em meses, em KM ou os dois.',
      );

    const rule = this.rules.create({
      tenant,
      name: dto.name.trim(),
      terms,
      interval_months: months,
      interval_km: km,
      message_template: dto.message_template?.trim()
        ? dto.message_template.trim()
        : null,
      is_active: dto.is_active ?? true,
    });
    return this.toRuleDto(await this.rules.save(rule));
  }

  async updateRule(userId: number, ruleId: number, dto: UpdateReminderRuleDto) {
    const { tenant } = await this.office(userId);
    const rule = await this.findRule(ruleId, tenant.id);

    if (dto.name !== undefined) rule.name = dto.name.trim();
    if (dto.terms !== undefined) {
      const terms = cleanTerms(dto.terms);
      if (terms.length === 0)
        throw new BadRequestException(
          'Informe pelo menos uma palavra que identifica o serviço.',
        );
      rule.terms = terms;
    }
    if (dto.interval_months !== undefined)
      rule.interval_months = dto.interval_months ?? null;
    if (dto.interval_km !== undefined)
      rule.interval_km = dto.interval_km ?? null;
    if (rule.interval_months === null && rule.interval_km === null) {
      throw new BadRequestException(
        'Informe o prazo em meses, em KM ou os dois.',
      );
    }
    if (dto.message_template !== undefined) {
      rule.message_template = dto.message_template?.trim()
        ? dto.message_template.trim()
        : null;
    }
    if (dto.is_active !== undefined) rule.is_active = dto.is_active;

    return this.toRuleDto(await this.rules.save(rule));
  }

  async deleteRule(userId: number, ruleId: number) {
    const { tenant } = await this.office(userId);
    const rule = await this.findRule(ruleId, tenant.id);
    await this.states.delete({ rule: { rule_id: rule.rule_id } });
    await this.rules.delete({ rule_id: rule.rule_id });
    return { deleted: true };
  }

  // ---------- Lista de quem lembrar ----------

  /** Descrições de serviços e peças usadas por OS finalizada da oficina. */
  private async doneOrderDescriptions(
    tenantId: number,
  ): Promise<Map<number, string[]>> {
    const byOrder = new Map<number, string[]>();
    const add = (orderId: number, description: string) => {
      const list = byOrder.get(orderId) ?? [];
      list.push(description);
      byOrder.set(orderId, list);
    };

    const serviceRows = await this.services
      .createQueryBuilder('s')
      .innerJoin('s.serviceOrder', 'o')
      .select('s.description', 'description')
      .addSelect('o.service_order_id', 'order_id')
      .where('s.tenant_id = :tenantId', { tenantId })
      .andWhere('o.status = :done', { done: Status.DONE })
      .getRawMany<{ description: string; order_id: number }>();
    serviceRows.forEach((r) => add(Number(r.order_id), r.description));

    // Peça retirada e não usada (acerto = 0) não conta.
    const partRows = await this.parts
      .createQueryBuilder('p')
      .innerJoin('p.serviceOrder', 'o')
      .select('p.description', 'description')
      .addSelect('o.service_order_id', 'order_id')
      .where('p.tenant_id = :tenantId', { tenantId })
      .andWhere('o.status = :done', { done: Status.DONE })
      .andWhere('(p.used_quantity IS NULL OR p.used_quantity > 0)')
      .getRawMany<{ description: string; order_id: number }>();
    partRows.forEach((r) => add(Number(r.order_id), r.description));

    return byOrder;
  }

  async list(userId: number, today: string = brtDateString(new Date())) {
    const { tenant } = await this.office(userId);
    const rules = await this.rules.find({
      where: { tenant: { id: tenant.id }, is_active: true },
    });
    const rulesCount = await this.rules.count({
      where: { tenant: { id: tenant.id } },
    });
    if (rules.length === 0)
      return { today, rules_count: rulesCount, items: [] as ReminderItem[] };

    const descriptions = await this.doneOrderDescriptions(tenant.id);
    const allOrders = await this.orders.find({
      where: { tenant: { id: tenant.id } },
      relations: { car: { client: true }, client: true },
    });

    // Visitas por carro, da mais antiga pra mais nova.
    const byCar = new Map<number, OrderRow[]>();
    for (const order of allOrders) {
      if (order.status === Status.CANCELLED) continue;
      const doneAt =
        order.status === Status.DONE
          ? (order.finished_at ?? order.created_at)
          : order.created_at;
      const row: OrderRow = {
        id: order.service_order_id,
        status: order.status,
        date: brtDateString(doneAt),
        km: order.mileage_in,
        createdAt: order.created_at,
        order,
      };
      const list = byCar.get(order.car.car_id) ?? [];
      list.push(row);
      byCar.set(order.car.car_id, list);
    }

    const stateRows = await this.states.find({
      where: { tenant: { id: tenant.id } },
      relations: { rule: true, serviceOrder: true, updatedBy: true },
    });
    const stateByKey = new Map(
      stateRows.map((s) => [
        `${s.rule.rule_id}-${s.serviceOrder.service_order_id}`,
        s,
      ]),
    );

    const items: ReminderItem[] = [];
    for (const rows of byCar.values()) {
      rows.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
      const car = rows[0].order.car;

      const readings: KmReading[] = rows
        .filter((r) => r.km !== null)
        .map((r) => ({ date: brtDateString(r.createdAt), km: r.km as number }));
      if (car.mileage_in !== null)
        readings.push({
          date: brtDateString(car.created_at),
          km: car.mileage_in,
        });

      const newest = rows[rows.length - 1];
      const contact = orderClient(newest.order) ?? car.client ?? null;
      const inShop = [...rows]
        .reverse()
        .find(
          (r) => r.status === Status.OPEN || r.status === Status.IN_PROGRESS,
        );

      for (const rule of rules) {
        const done = rows
          .filter((r) => r.status === Status.DONE)
          .map((r) => ({
            row: r,
            match: (descriptions.get(r.id) ?? []).find((d) =>
              matchesTerms(d, rule.terms),
            ),
          }))
          .filter((x) => x.match !== undefined)
          .sort(
            (a, b) =>
              daysBetween(a.row.date, b.row.date) || b.row.id - a.row.id,
          );
        if (done.length === 0) continue;

        const last = done[0];
        // KM do serviço: o anotado na visita; OS antiga sem KM próprio cai pro KM do carro só se for a primeira visita.
        const serviceKm =
          last.row.km ?? (rows[0].id === last.row.id ? car.mileage_in : null);
        const due = computeDue({
          serviceDate: last.row.date,
          serviceKm,
          intervalMonths: rule.interval_months,
          intervalKm: rule.interval_km,
          readings,
          today,
        });
        if (!due.due_date) continue;

        const urgency = urgencyOf(due.due_date, today);
        const key = `${rule.rule_id}-${last.row.id}`;
        const state = stateByKey.get(key) ?? null;
        const view = this.viewOf(state, urgency, today);
        if (view === null) continue;

        items.push({
          key,
          rule: {
            rule_id: rule.rule_id,
            name: rule.name,
            interval_months: rule.interval_months,
            interval_km: rule.interval_km,
            message_template: rule.message_template,
          },
          car: {
            car_id: car.car_id,
            plate: car.plate,
            brand: car.brand,
            model: car.model,
            year: car.year,
          },
          client: contact
            ? {
                client_id: contact.client_id,
                name: contact.name,
                phone: contact.phone,
              }
            : null,
          last_service: {
            service_order_id: last.row.id,
            date: last.row.date,
            km: serviceKm,
            description: last.match as string,
          },
          due,
          urgency,
          days_left: daysBetween(today, due.due_date),
          in_shop_order_id: inShop?.id ?? null,
          state: state
            ? {
                status: state.status,
                snoozed_until: state.snoozed_until,
                note: state.note,
                updated_at: state.updated_at,
                updated_by_name: state.updatedBy?.name ?? null,
              }
            : null,
          view,
        });
      }
    }

    items.sort(
      (a, b) =>
        a.days_left - b.days_left || a.car.plate.localeCompare(b.car.plate),
    );
    return { today, rules_count: rulesCount, items };
  }

  /** null = não aparece em lugar nenhum (ainda falta muito pra vencer e ninguém mexeu). */
  private viewOf(
    state: ServiceReminderStates | null,
    urgency: Urgency,
    today: string,
  ): ReminderView | null {
    if (state?.status === ReminderStatus.DONE) return 'done';
    if (state?.status === ReminderStatus.REMINDED) return 'reminded';
    if (
      state?.status === ReminderStatus.SNOOZED &&
      state.snoozed_until &&
      daysBetween(today, state.snoozed_until) > 0
    ) {
      return 'snoozed';
    }
    return urgency === 'later' ? null : 'to_remind';
  }

  async setState(
    userId: number,
    dto: SetReminderStateDto,
    today: string = brtDateString(new Date()),
  ) {
    const { user, tenant } = await this.office(userId);
    const rule = await this.findRule(dto.rule_id, tenant.id);
    const order = await this.orders.findOne({
      where: {
        service_order_id: dto.service_order_id,
        tenant: { id: tenant.id },
      },
    });
    if (!order) throw new NotFoundException('Ordem de serviço não encontrada.');

    const existing = await this.states.findOne({
      where: {
        rule: { rule_id: rule.rule_id },
        serviceOrder: { service_order_id: order.service_order_id },
      },
    });

    if (dto.status === 'open') {
      if (existing) await this.states.delete({ state_id: existing.state_id });
      return { status: 'open' as const };
    }

    if (
      dto.status === 'snoozed' &&
      daysBetween(today, dto.snoozed_until as string) <= 0
    ) {
      throw new BadRequestException(
        'Escolha uma data depois de hoje para adiar.',
      );
    }

    const state =
      existing ?? this.states.create({ tenant, rule, serviceOrder: order });
    state.status = dto.status as ReminderStatus;
    state.snoozed_until =
      dto.status === 'snoozed' ? (dto.snoozed_until as string) : null;
    if (dto.note !== undefined)
      state.note = dto.note?.trim() ? dto.note.trim() : null;
    state.updatedBy = user;
    const saved = await this.states.save(state);
    return {
      status: saved.status,
      snoozed_until: saved.snoozed_until,
      note: saved.note,
    };
  }
}
