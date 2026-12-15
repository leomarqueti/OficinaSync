/* eslint-disable @typescript-eslint/no-unsafe-enum-comparison */
/* eslint-disable @typescript-eslint/no-unsafe-assignment */
/* eslint-disable @typescript-eslint/no-unsafe-call */
/* eslint-disable @typescript-eslint/no-unsafe-member-access */
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
  ForbiddenException,
} from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { randomBytes } from 'crypto';
import { DataSource, In, Repository } from 'typeorm';
import { Cars } from '../cars/cars.entity';
import { Clients } from '../clients/clients.entity';
import { CompleteDataDto } from './dto/complete-data.dto';
import { ServiceOrders } from './serviceOrder.entity';
import { CreateServiceOrderDto } from './dto/create-serviceOrder-dto';
import { FinishServiceOrderDto } from './dto/finish-serviceOrder-dto';
import { PromoVideoStatus } from './promoVideoStatus.enum';
import { UsersService } from '../users/users.service';
import { CarsService } from '../cars/cars.service';
import { MinioService } from '../minio/minio.service';
import { Status } from './status.enum';
import { orderClient } from './order-client';
import { computeMissingData, isComplete } from './missing-data';
import { SectionType } from '../sections/typeSection.enum';
import { Users } from '../users/users.entity';
import { isOffice } from '../internal/internal-access';
import {
  CompleteOpeningDto,
  PreOpenServiceOrderDto,
} from './dto/pre-open-serviceOrder.dto';
import { isValidPlate, normalizePlate } from './plate';
import {
  canCancel,
  canReopen,
  cleanReason,
  statusAfterReopen,
} from './order-lifecycle';

// Mesmo label usado em OsCreateWizardPage.tsx pra foto fixa de entrada "front".
const FRONT_PHOTO_LABEL = 'Frente do veículo';

// OS que ainda está na oficina (conta pra "esse carro já tem OS aberta").
const ACTIVE_STATUSES = [Status.OPEN, Status.IN_PROGRESS];

/** OS aberta achada pela placa — o que o mecânico e o escritório veem pra juntar as partes. */
export type OpenOrderMatch = {
  service_order_id: number;
  pre_open: boolean;
  status: Status;
  created_at: Date;
  client_complaint: string | null;
  mileage_in: number | null;
  has_checkin: boolean;
  opened_by: { user_id: number; name: string; role: string };
  client: { client_id: number; name: string; phone: string | null } | null;
  car: {
    car_id: number;
    plate: string;
    brand: string | null;
    model: string | null;
    year: number | null;
    fuel_type: string | null;
    color: string | null;
    chassis: string | null;
  };
};

@Injectable()
export class ServiceOrdersService {
  constructor(
    @InjectRepository(ServiceOrders)
    private serviceOrdersRepository: Repository<ServiceOrders>,
    private usersService: UsersService,
    private carsService: CarsService,
    private minioService: MinioService,
    @InjectDataSource()
    private dataSource: DataSource,
  ) {}

  async create(
    createServiceOrdesDto: CreateServiceOrderDto,
    userId: number,
  ): Promise<ServiceOrders> {
    const token = randomBytes(32).toString('hex');
    const user = await this.usersService.findById(userId);
    const car = await this.carsService.findById(createServiceOrdesDto.car_id);
    const serviceOrder = this.serviceOrdersRepository.create();

    if (!user.tenant) {
      throw new UnauthorizedException();
    }

    if (car.tenant.id !== user.tenant.id) {
      throw new ForbiddenException(
        'Esse veículo não pertence ao tenant do usuário.',
      );
    }

    // o escritório já anotou esse carro: a abertura continua NAQUELA OS (nada de OS repetida)
    const waiting = await this.serviceOrdersRepository.findOne({
      where: {
        car: { car_id: car.car_id },
        pre_open: true,
        status: In(ACTIVE_STATUSES),
      },
    });
    if (waiting) {
      throw new ConflictException({
        message: `O escritório já anotou esse carro na OS #${waiting.service_order_id}. Continue por ela.`,
        pre_order_id: waiting.service_order_id,
      });
    }

    serviceOrder.tenant = user.tenant;
    serviceOrder.user = user;
    serviceOrder.public_token = token;
    serviceOrder.car = car;
    serviceOrder.client_complaint = createServiceOrdesDto.client_complaint;
    serviceOrder.mileage_in = createServiceOrdesDto.mileage_in ?? null;

    // Cliente da OS = quem trouxe o carro nessa visita; sem client_id, o dono atual do carro.
    // `!= null`: @IsOptional deixa null passar e null aqui significa "não informado".
    if (createServiceOrdesDto.client_id != null) {
      const client = await this.dataSource.getRepository(Clients).findOne({
        where: { client_id: createServiceOrdesDto.client_id },
        relations: { tenant: true },
      });
      if (!client) {
        throw new NotFoundException('Cliente não encontrado!');
      }
      if (client.tenant.id !== user.tenant.id) {
        throw new ForbiddenException('Esse cliente não pertence ao tenant do usuário.');
      }
      serviceOrder.client = client;
      if (!car.client) {
        car.client = client;
        await this.dataSource.getRepository(Cars).save(car);
      }
    } else {
      serviceOrder.client = car.client ?? null;
    }

    return this.serviceOrdersRepository.save(serviceOrder);
  }

  async findEntityById(id: number): Promise<ServiceOrders> {
    const serviceOrder = await this.serviceOrdersRepository.findOne({
      where: {
        service_order_id: id,
      },
      relations: {
        tenant: true,
        user: true,
        completedBy: true,
        cancelledBy: true,
        client: true,
        car: {
          client: true,
        },
        sections: {
          medias: true,
          tests: true,
        },
      },
    });

    if (!serviceOrder) {
      throw new NotFoundException('Ordem de serviço não encontrada!');
    }

    return serviceOrder;
  }

  async findById(id: number, userId: number) {
    const serviceOrder = await this.findEntityById(id);
    const user = await this.usersService.findById(userId);

    if (!user.tenant || serviceOrder.tenant.id !== user.tenant.id) {
      throw new ForbiddenException(
        'Essa ordem de serviço não pertence ao tenant do usuário.',
      );
    }

    const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:5173';
    const missing = computeMissingData(
      serviceOrder.car,
      orderClient(serviceOrder),
    );

    return {
      service_order_id: serviceOrder.service_order_id,
      status: serviceOrder.status,
      client_complaint: serviceOrder.client_complaint,
      created_at: serviceOrder.created_at,
      finished_at: serviceOrder.finished_at,
      root_cause: serviceOrder.root_cause,
      conclusion: serviceOrder.conclusion,
      final_verdict: serviceOrder.final_verdict,
      promo_video_status: serviceOrder.promo_video_status,
      public_token: serviceOrder.public_token,
      public_url: `${frontendUrl}/servico/${serviceOrder.public_token}`,
      features: {
        promo_video: process.env.PROMO_VIDEO_ENABLED === 'true',
      },
      // KM da OS (visita atual) — cai pro mileage_in do carro em OS antigas, que não tinham esse campo.
      mileage_in: serviceOrder.mileage_in ?? serviceOrder.car.mileage_in,

      tenant: {
        name: serviceOrder.tenant.name,
      },

      user: {
        user_id: serviceOrder.user.user_id,
        name: serviceOrder.user.name,
        email: serviceOrder.user.email,
      },

      // pré-OS: o escritório anotou e o mecânico ainda não completou a abertura (KM + fotos)
      pre_open: serviceOrder.pre_open,
      opened_by: {
        user_id: serviceOrder.user.user_id,
        name: serviceOrder.user.name,
        role: serviceOrder.user.role,
      },
      completed_by: serviceOrder.completedBy
        ? {
            user_id: serviceOrder.completedBy.user_id,
            name: serviceOrder.completedBy.name,
            role: serviceOrder.completedBy.role,
          }
        : null,
      completed_at: serviceOrder.completed_at,

      // cancelada pelo escritório: o motivo é interno (a página do cliente só sabe que foi cancelada)
      cancelled: serviceOrder.cancelled_at
        ? {
            at: serviceOrder.cancelled_at,
            reason: serviceOrder.cancel_reason,
            by: serviceOrder.cancelledBy
              ? {
                  user_id: serviceOrder.cancelledBy.user_id,
                  name: serviceOrder.cancelledBy.name,
                }
              : null,
          }
        : null,

      car: {
        car_id: serviceOrder.car.car_id,
        brand: serviceOrder.car.brand,
        model: serviceOrder.car.model,
        year: serviceOrder.car.year,
        plate: serviceOrder.car.plate,
        mileage_in: serviceOrder.car.mileage_in,
        color: serviceOrder.car.color,
        fuel_type: serviceOrder.car.fuel_type,
      },

      client: (() => {
        const client = orderClient(serviceOrder);
        return client
          ? {
              client_id: client.client_id,
              name: client.name,
              phone: client.phone,
              email: client.email,
              cpf: client.cpf,
              address: client.address,
            }
          : null;
      })(),
      missing_data: missing,
      is_complete: isComplete(missing),

      sections: await Promise.all(
        (serviceOrder.sections ?? []).map(async (section) => ({
          section_id: section.section_id,
          type: section.type,
          status: section.status,
          notes: section.notes,
          published_at: section.published_at,
          created_at: section.created_at,
          medias: await Promise.all(
            (section.medias ?? []).map(async (media) => ({
              media_id: media.media_id,
              type: media.type,
              bucket: media.bucket,
              object_name: media.object_name,
              mime_type: media.mime_type,
              size: media.size,
              label: media.label,
              created_at: media.created_at,
              url: await this.minioService.getPresignedUrl(media.object_name),
            })),
          ),
          tests: (section.tests ?? []).map((test) => ({
            test_id: test.test_id,
            title: test.title,
            measurements: test.measurements,
            test_type: test.test_type,
            data: test.data,
            verdict: test.verdict,
            notes: test.notes,
            created_at: test.created_at,
          })),
        })),
      ),
    };
  }

  async findByPublicToken(token: string) {
    const serviceOrder = await this.serviceOrdersRepository.findOne({
      where: {
        public_token: token,
      },
      relations: {
        tenant: true,
        client: true,
        car: {
          client: true,
        },
        sections: {
          medias: true,
          tests: true,
        },
      },
    });

    if (!serviceOrder) {
      throw new NotFoundException('Ordem de serviço não encontrada!');
    }

    const publishedSections = await Promise.all(
      (serviceOrder.sections ?? [])
        .filter((section) => section.status === 'published')
        .map(async (section) => ({
          type: section.type,
          notes: section.notes,
          published_at: section.published_at,
          medias: await Promise.all(
            (section.medias ?? []).map(async (media) => ({
              media_id: media.media_id,
              type: media.type,
              object_name: media.object_name,
              label: media.label,
              mime_type: media.mime_type,
              url: await this.minioService.getPresignedUrl(media.object_name),
            })),
          ),
          tests: (section.tests ?? []).map((test) => ({
            title: test.title,
            measurements: test.measurements,
            test_type: test.test_type,
            data: test.data,
            verdict: test.verdict,
            notes: test.notes,
          })),
        })),
    );

    return {
      status: serviceOrder.status,
      client_complaint: serviceOrder.client_complaint,
      created_at: serviceOrder.created_at,
      finished_at: serviceOrder.finished_at,
      root_cause: serviceOrder.root_cause,
      conclusion: serviceOrder.conclusion,
      final_verdict: serviceOrder.final_verdict,
      mileage_in: serviceOrder.mileage_in ?? serviceOrder.car.mileage_in,
      tenant: {
        name: serviceOrder.tenant.name,
      },
      car: {
        brand: serviceOrder.car.brand,
        model: serviceOrder.car.model,
        year: serviceOrder.car.year,
        plate: serviceOrder.car.plate,
        mileage_in: serviceOrder.car.mileage_in,
        color: serviceOrder.car.color,
        fuel_type: serviceOrder.car.fuel_type,
      },
      // página pública (link no WhatsApp): só o nome, pra saudação — telefone/CPF nunca saem aqui
      client: (() => {
        const client = orderClient(serviceOrder);
        return client ? { name: client.name } : null;
      })(),
      sections: publishedSections,
    };
  }

  async findAll(userId: number, status?: Status) {
    const user = await this.usersService.findById(userId);

    if (!user.tenant) {
      throw new NotFoundException('Oficina não encontrada!');
    }

    const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:5173';

    const qb = this.serviceOrdersRepository
      .createQueryBuilder('so')
      .leftJoinAndSelect('so.tenant', 'tenant')
      .leftJoinAndSelect('so.car', 'car')
      .leftJoinAndSelect('car.client', 'carClient')
      .leftJoinAndSelect('so.client', 'client')
      .leftJoinAndSelect('so.user', 'opener')
      .leftJoinAndSelect(
        'so.sections',
        'section',
        'section.type = :checkinType',
        { checkinType: SectionType.CHECKIN },
      )
      .leftJoinAndSelect(
        'section.medias',
        'media',
        'media.label = :frontLabel',
        { frontLabel: FRONT_PHOTO_LABEL },
      )
      .where('tenant.id = :tenantId', { tenantId: user.tenant.id })
      .orderBy('so.created_at', 'DESC');

    if (status) {
      qb.andWhere('so.status = :status', { status });
    }

    const serviceOrders = await qb.getMany();

    const photoUrls = await Promise.all(
      serviceOrders.map((serviceOrder) => {
        const photoMedia = serviceOrder.sections?.[0]?.medias?.[0];
        return photoMedia
          ? this.minioService.getPresignedUrl(photoMedia.object_name)
          : Promise.resolve(null);
      }),
    );

    return serviceOrders.map((serviceOrder, index) => {
      const missing = computeMissingData(
        serviceOrder.car,
        orderClient(serviceOrder),
      );

      return {
        service_order_id: serviceOrder.service_order_id,
        status: serviceOrder.status,
        client_complaint: serviceOrder.client_complaint,
        created_at: serviceOrder.created_at,
        public_token: serviceOrder.public_token,
        public_url: `${frontendUrl}/servico/${serviceOrder.public_token}`,
        mileage_in: serviceOrder.mileage_in ?? serviceOrder.car.mileage_in,
        photo_url: photoUrls[index],
        pre_open: serviceOrder.pre_open,
        cancelled_at: serviceOrder.cancelled_at,
        cancel_reason: serviceOrder.cancel_reason,
        opened_by: { name: serviceOrder.user.name, role: serviceOrder.user.role },
        tenant: {
          name: serviceOrder.tenant.name,
        },
        car: {
          car_id: serviceOrder.car.car_id,
          brand: serviceOrder.car.brand,
          model: serviceOrder.car.model,
          year: serviceOrder.car.year,
          plate: serviceOrder.car.plate,
          mileage_in: serviceOrder.car.mileage_in,
          color: serviceOrder.car.color,
          fuel_type: serviceOrder.car.fuel_type,
        },
        client: (() => {
          const client = orderClient(serviceOrder);
          return client ? { name: client.name, phone: client.phone } : null;
        })(),
        missing_data: missing,
        is_complete: isComplete(missing),
      };
    });
  }

  async findByCar(carId: number, userId: number) {
    const user = await this.usersService.findById(userId);
    const car = await this.carsService.findById(carId);

    if (!user.tenant || car.tenant.id !== user.tenant.id) {
      throw new ForbiddenException(
        'Esse veículo não pertence ao tenant do usuário.',
      );
    }

    const serviceOrders = await this.serviceOrdersRepository.find({
      where: { car: { car_id: carId } },
      order: { created_at: 'DESC' },
    });

    return serviceOrders.map((serviceOrder) => ({
      service_order_id: serviceOrder.service_order_id,
      status: serviceOrder.status,
      client_complaint: serviceOrder.client_complaint,
      created_at: serviceOrder.created_at,
      finished_at: serviceOrder.finished_at,
      mileage_in: serviceOrder.mileage_in ?? car.mileage_in,
    }));
  }

  /**
   * Completa, de uma vez e em transação, o que faltou na abertura rápida: usa um cliente
   * já cadastrado (`client_id`), completa o cliente atual ou cria um novo (`client`), e
   * completa o carro (`car`). Mapeia campo a campo — nada de Object.assign com o corpo.
   */
  async completeData(orderId: number, dto: CompleteDataDto, userId: number) {
    const user = await this.usersService.findById(userId);
    const order = await this.findEntityById(orderId);

    if (!user.tenant || order.tenant.id !== user.tenant.id) {
      throw new ForbiddenException(
        'Essa ordem de serviço não pertence ao tenant do usuário.',
      );
    }

    // null chega aqui como "não enviado" (@IsOptional deixa null passar)
    if (dto.client_id != null && dto.client) {
      throw new BadRequestException(
        'Envie client_id (usar cliente já cadastrado) OU client (dados do cliente), não os dois.',
      );
    }

    const tenant = user.tenant;

    await this.dataSource.transaction(async (manager) => {
      const carRepo = manager.getRepository(Cars);
      const clientRepo = manager.getRepository(Clients);

      const car = await carRepo.findOneOrFail({
        where: { car_id: order.car.car_id },
        relations: { client: true },
      });
      // cliente da OS (quem trouxe nessa visita); OS antigas sem cliente próprio usam o dono do carro
      let client: Clients | null = orderClient(order);

      if (dto.client_id != null) {
        const existing = await clientRepo.findOne({
          where: { client_id: dto.client_id },
          relations: { tenant: true },
        });

        if (!existing) {
          throw new NotFoundException('Cliente não encontrado!');
        }
        if (existing.tenant.id !== tenant.id) {
          throw new ForbiddenException(
            'Esse cliente não pertence ao tenant do usuário.',
          );
        }

        client = existing;
      } else if (dto.client) {
        const input = dto.client;

        if (input.cpf) {
          const clash = await clientRepo.findOne({
            where: { cpf: input.cpf, tenant: { id: tenant.id } },
          });

          if (clash && clash.client_id !== client?.client_id) {
            throw new ConflictException({
              message: 'Já existe um cliente com esse CPF.',
              existing_client: { client_id: clash.client_id, name: clash.name },
            });
          }
        }

        if (!client) {
          if (!input.name?.trim()) {
            throw new BadRequestException(
              'Informe pelo menos o nome do cliente.',
            );
          }
          client = clientRepo.create({ name: input.name.trim(), tenant });
        }

        if (input.name != null) client.name = input.name.trim();
        if (input.phone != null) client.phone = input.phone;
        if (input.cpf != null) client.cpf = input.cpf;
        if (input.address != null) client.address = input.address.trim();
        if (input.email != null) client.email = input.email;

        client = await clientRepo.save(client);
      }

      if (dto.car) {
        const input = dto.car;

        if (input.brand != null) car.brand = input.brand.trim();
        if (input.model != null) car.model = input.model.trim();
        if (input.year != null) car.year = input.year;
        if (input.fuel_type != null) car.fuel_type = input.fuel_type;
        if (input.color != null) car.color = input.color.trim();
        if (input.chassis != null) {
          car.chassis = input.chassis.trim().toUpperCase();
        }
        if (input.mileage_in != null) car.mileage_in = input.mileage_in;
      }

      // o carro só ganha esse dono se ainda não tiver um (não reescreve o histórico de quem já é dono)
      if (!car.client && client) car.client = client;
      await carRepo.save(car);

      const changes: Partial<ServiceOrders> = {};
      if (client) changes.client = { client_id: client.client_id } as Clients;

      // pedido feito no escritório depois que o mecânico abriu: soma no fim do relato
      const extra = dto.client_request?.trim();
      if (extra) {
        changes.client_complaint = order.client_complaint?.trim()
          ? `${order.client_complaint.trim()}\n\nPedido no escritório: ${extra}`
          : extra;
      }

      // quem completou a OS que outra pessoa abriu (fica registrado uma vez só)
      if (
        (client || extra) &&
        !order.completedBy &&
        order.user.user_id !== user.user_id
      ) {
        changes.completedBy = { user_id: user.user_id } as Users;
        changes.completed_at = new Date();
      }

      if (Object.keys(changes).length > 0) {
        await manager
          .getRepository(ServiceOrders)
          .update({ service_order_id: order.service_order_id }, changes);
      }
    });

    const fresh = await this.findEntityById(orderId);
    const missing = computeMissingData(fresh.car, orderClient(fresh));

    return {
      client_id: orderClient(fresh)?.client_id ?? null,
      missing_data: missing,
      is_complete: isComplete(missing),
    };
  }

  /**
   * OS ainda na oficina com essa placa (mesma oficina): a pré-OS do escritório pro mecânico
   * juntar, ou a OS que o mecânico abriu pro escritório completar. Placa inválida → [].
   */
  async findOpenByPlate(
    rawPlate: string,
    userId: number,
  ): Promise<OpenOrderMatch[]> {
    const user = await this.usersService.findById(userId);
    if (!user.tenant) {
      throw new UnauthorizedException();
    }

    const plate = normalizePlate(rawPlate);
    if (!isValidPlate(plate)) return [];

    const orders = await this.serviceOrdersRepository
      .createQueryBuilder('so')
      .innerJoinAndSelect('so.car', 'car')
      .leftJoinAndSelect('car.client', 'carClient')
      .leftJoinAndSelect('so.client', 'client')
      .innerJoinAndSelect('so.user', 'opener')
      .leftJoinAndSelect(
        'so.sections',
        'section',
        'section.type = :checkinType',
        { checkinType: SectionType.CHECKIN },
      )
      .where('so.tenant_id = :tenantId', { tenantId: user.tenant.id })
      .andWhere('so.status IN (:...statuses)', { statuses: ACTIVE_STATUSES })
      .andWhere("UPPER(REPLACE(car.plate, '-', '')) = :plate", { plate })
      .orderBy('so.pre_open', 'DESC')
      .addOrderBy('so.created_at', 'DESC')
      .getMany();

    return orders.map((order) => {
      const client = orderClient(order);
      return {
        service_order_id: order.service_order_id,
        pre_open: order.pre_open,
        status: order.status,
        created_at: order.created_at,
        client_complaint: order.client_complaint,
        mileage_in: order.mileage_in,
        has_checkin: (order.sections ?? []).length > 0,
        opened_by: {
          user_id: order.user.user_id,
          name: order.user.name,
          role: order.user.role,
        },
        client: client
          ? { client_id: client.client_id, name: client.name, phone: client.phone }
          : null,
        car: {
          car_id: order.car.car_id,
          plate: order.car.plate,
          brand: order.car.brand,
          model: order.car.model,
          year: order.car.year,
          fuel_type: order.car.fuel_type,
          color: order.car.color,
          chassis: order.car.chassis,
        },
      };
    });
  }

  /**
   * Escritório anota o carro: placa (obrigatória) + cliente + o que ele pediu. Cria o carro pela
   * placa se ainda não existir. Recusa (409 com a OS) se o carro já tem OS na oficina — aí a tela
   * oferece juntar com ela.
   */
  async preOpen(dto: PreOpenServiceOrderDto, userId: number) {
    const user = await this.usersService.findById(userId);
    if (!user.tenant) {
      throw new UnauthorizedException();
    }
    if (!isOffice(user.role)) {
      throw new ForbiddenException(
        'Só o escritório anota carro. O mecânico abre a OS pela placa.',
      );
    }

    const plate = normalizePlate(dto.plate);
    if (!isValidPlate(plate)) {
      throw new BadRequestException('Placa inválida.');
    }
    if (dto.client_id != null && dto.client_name) {
      throw new BadRequestException(
        'Envie client_id (cliente já cadastrado) OU client_name (cliente novo), não os dois.',
      );
    }

    const tenant = user.tenant;

    const orderId = await this.dataSource.transaction(async (manager) => {
      const carRepo = manager.getRepository(Cars);
      const clientRepo = manager.getRepository(Clients);
      const orderRepo = manager.getRepository(ServiceOrders);

      let car: Cars | null;
      if (dto.car_id != null) {
        car = await carRepo.findOne({
          where: { car_id: dto.car_id },
          relations: { tenant: true, client: true },
        });
        if (!car) throw new NotFoundException('Carro não encontrado!');
        if (car.tenant.id !== tenant.id) {
          throw new ForbiddenException(
            'Esse veículo não pertence ao tenant do usuário.',
          );
        }
        if (normalizePlate(car.plate) !== plate) {
          throw new BadRequestException('A placa não é a desse carro.');
        }
      } else {
        const found = await carRepo
          .createQueryBuilder('car')
          .leftJoinAndSelect('car.client', 'client')
          .leftJoinAndSelect('car.tenant', 'tenant')
          .where('car.tenant_id = :tenantId', { tenantId: tenant.id })
          .andWhere("UPPER(REPLACE(car.plate, '-', '')) = :plate", { plate })
          .getMany();
        if (found.length > 1) {
          throw new ConflictException({
            message: 'Essa placa aparece em mais de um carro. Escolha qual.',
            cars: found.map((c) => c.car_id),
          });
        }
        car = found[0] ?? null;
      }

      if (!car) {
        car = carRepo.create({ plate, tenant, client: null });
      }
      if (!car.model && dto.model?.trim()) car.model = dto.model.trim();

      if (car.car_id) {
        const active = await orderRepo.findOne({
          where: { car: { car_id: car.car_id }, status: In(ACTIVE_STATUSES) },
          order: { created_at: 'DESC' },
        });
        if (active) {
          throw new ConflictException({
            message: active.pre_open
              ? `Esse carro já foi anotado na OS #${active.service_order_id}.`
              : `O mecânico já abriu a OS #${active.service_order_id} desse carro. Junte o cliente nela.`,
            open_order: {
              service_order_id: active.service_order_id,
              pre_open: active.pre_open,
            },
          });
        }
      }

      let client: Clients | null = null;
      if (dto.client_id != null) {
        client = await clientRepo.findOne({
          where: { client_id: dto.client_id },
          relations: { tenant: true },
        });
        if (!client) throw new NotFoundException('Cliente não encontrado!');
        if (client.tenant.id !== tenant.id) {
          throw new ForbiddenException(
            'Esse cliente não pertence ao tenant do usuário.',
          );
        }
      } else if (dto.client_name?.trim()) {
        client = await clientRepo.save(
          clientRepo.create({
            name: dto.client_name.trim(),
            phone: dto.client_phone ?? null,
            tenant,
          }),
        );
      } else {
        client = car.client ?? null;
      }

      // carro sem dono ganha esse cliente (não reescreve o dono de quem já tem)
      if (!car.client && client) car.client = client;
      car = await carRepo.save(car);

      const order = orderRepo.create({
        tenant,
        user,
        car,
        client,
        public_token: randomBytes(32).toString('hex'),
        client_complaint: dto.client_request?.trim() || null,
        mileage_in: null,
        pre_open: true,
      });
      const saved = await orderRepo.save(order);
      return saved.service_order_id;
    });

    return { service_order_id: orderId, pre_open: true };
  }

  /**
   * O mecânico junta a pré-OS: grava o relato final e o KM de hoje e tira a marca de pré-OS.
   * Fotos e etapas seguem pelas rotas de sempre. Repetir (internet caiu na resposta) não quebra.
   */
  async completeOpening(
    orderId: number,
    dto: CompleteOpeningDto,
    userId: number,
  ) {
    const user = await this.usersService.findById(userId);
    const order = await this.findEntityById(orderId);

    if (!user.tenant || order.tenant.id !== user.tenant.id) {
      throw new ForbiddenException(
        'Essa ordem de serviço não pertence ao tenant do usuário.',
      );
    }

    if (!order.pre_open) {
      if (order.completedBy?.user_id === user.user_id) {
        return { service_order_id: order.service_order_id, pre_open: false };
      }
      throw new ConflictException(
        'Essa OS já foi aberta por completo. Abra ela pela lista.',
      );
    }

    let client: Clients | null = null;
    if (dto.client_id != null) {
      client = await this.dataSource.getRepository(Clients).findOne({
        where: { client_id: dto.client_id },
        relations: { tenant: true },
      });
      if (!client) throw new NotFoundException('Cliente não encontrado!');
      if (client.tenant.id !== user.tenant.id) {
        throw new ForbiddenException(
          'Esse cliente não pertence ao tenant do usuário.',
        );
      }
    }

    await this.dataSource.transaction(async (manager) => {
      await manager.getRepository(ServiceOrders).update(
        { service_order_id: order.service_order_id },
        {
          client_complaint: dto.client_complaint.trim(),
          mileage_in: dto.mileage_in,
          pre_open: false,
          completedBy: { user_id: user.user_id } as Users,
          completed_at: new Date(),
          ...(client ? { client: { client_id: client.client_id } as Clients } : {}),
        },
      );
      if (client && !order.car.client) {
        await manager
          .getRepository(Cars)
          .update(
            { car_id: order.car.car_id },
            { client: { client_id: client.client_id } as Clients },
          );
      }
    });

    return { service_order_id: order.service_order_id, pre_open: false };
  }

  async finish(
    orderId: number,
    finishServiceOrderDto: FinishServiceOrderDto,
    userId: number,
  ) {
    const order = await this.findEntityById(orderId);
    const user = await this.usersService.findById(userId);

    if (order.tenant.id !== user.tenant?.id) {
      throw new ForbiddenException(
        'Essa ordem de serviço não pertence ao tenant do usuário.',
      );
    }

    if (order.status === Status.CANCELLED) {
      throw new ConflictException({
        message:
          'Essa OS foi cancelada. O escritório precisa reabrir antes de finalizar.',
        cancelled: true,
      });
    }

    if (order.pre_open) {
      throw new ConflictException({
        message:
          'Essa OS ainda é só a anotação do escritório. Falta o mecânico completar a abertura (KM e fotos).',
        pre_open: true,
      });
    }

    const missing = computeMissingData(order.car, orderClient(order));

    if (!isComplete(missing)) {
      throw new ConflictException({
        message: 'Faltam dados do cliente ou do veículo para finalizar a OS.',
        missing_data: missing,
      });
    }

    order.status = Status.DONE;
    order.finished_at = new Date();

    if (finishServiceOrderDto.root_cause !== undefined) {
      order.root_cause = finishServiceOrderDto.root_cause;
    }

    if (finishServiceOrderDto.conclusion !== undefined) {
      order.conclusion = finishServiceOrderDto.conclusion;
    }

    if (finishServiceOrderDto.final_verdict !== undefined) {
      order.final_verdict = finishServiceOrderDto.final_verdict;
    }

    const saved = await this.serviceOrdersRepository.save(order);

    return saved;
  }

  /** Escritório cancela a OS que ainda está na oficina (aberta por engano, cliente desistiu...). */
  async cancel(orderId: number, rawReason: string, userId: number) {
    const { order, user } = await this.loadForOffice(orderId, userId);

    if (!canCancel(order.status)) {
      throw new ConflictException(
        order.status === Status.CANCELLED
          ? 'Essa OS já está cancelada.'
          : 'Essa OS já foi finalizada. Reabra antes de cancelar.',
      );
    }
    const reason = cleanReason(rawReason);
    if (!reason) {
      throw new BadRequestException(
        'Escreva o motivo do cancelamento (pelo menos 3 letras).',
      );
    }

    order.status = Status.CANCELLED;
    order.cancelled_at = new Date();
    order.cancel_reason = reason;
    order.cancelledBy = user;
    await this.serviceOrdersRepository.save(order);

    return {
      service_order_id: order.service_order_id,
      status: order.status,
      cancelled_at: order.cancelled_at,
      cancel_reason: order.cancel_reason,
    };
  }

  /**
   * Escritório reabre a OS finalizada (faltou algo) ou cancelada (cancelou por engano).
   * Finalizada perde a data de fim, então sai das comissões e dos lembretes até finalizar de novo.
   */
  async reopen(orderId: number, userId: number) {
    const { order } = await this.loadForOffice(orderId, userId);

    if (!canReopen(order.status)) {
      throw new ConflictException('Essa OS já está aberta.');
    }

    const hasWork = (order.sections ?? []).some(
      (section) =>
        section.type !== SectionType.INTAKE &&
        section.type !== SectionType.CHECKIN,
    );
    order.status = statusAfterReopen(hasWork);
    order.finished_at = null;
    order.cancelled_at = null;
    order.cancel_reason = null;
    order.cancelledBy = null;
    await this.serviceOrdersRepository.save(order);

    return { service_order_id: order.service_order_id, status: order.status };
  }

  private async loadForOffice(orderId: number, userId: number) {
    const order = await this.findEntityById(orderId);
    const user = await this.usersService.findById(userId);

    if (!user.tenant || order.tenant.id !== user.tenant.id) {
      throw new ForbiddenException(
        'Essa ordem de serviço não pertence ao tenant do usuário.',
      );
    }
    if (!isOffice(user.role)) {
      throw new ForbiddenException(
        'Só o escritório (dono ou recepção) pode cancelar ou reabrir uma OS.',
      );
    }
    return { order, user };
  }

  async setPromoVideoStatus(
    orderId: number,
    status: PromoVideoStatus,
  ): Promise<void> {
    await this.serviceOrdersRepository.update(orderId, {
      promo_video_status: status,
    });
  }
}
