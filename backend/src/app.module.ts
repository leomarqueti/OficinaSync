/* eslint-disable @typescript-eslint/no-unsafe-assignment */
import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { globalThrottleLimit } from './common/throttle';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TenantsModule } from './modules/tenants/tenants.module';
import { UsersModule } from './modules/users/users.module';
import { AuthModule } from './modules/AuthModule/authModule.module';
import { Email_verificationsModule } from './modules/email_verifications/email_verifications.module';
import { EmailModule } from './modules/emailResend/emailResend.module';
import { ClientsModule } from './modules/clients/clients.module';
import { CarsModule } from './modules/cars/cars.module';
import { ServiceOrders } from './modules/serviceOrder/serviceOrder.entity';
import { ServiceOrdersModule } from './modules/serviceOrder/serviceOrder.module';
import { Sections } from './modules/sections/section.entity';
import { Media } from './modules/medias/media.entity';
import { SectionsModule } from './modules/sections/section.module';
import { MediaModule } from './modules/medias/media.module';
import { MinioModule } from './modules/minio/minio.module';
import { TestsModule } from './modules/tests/test.module';
import { ReportModule } from './modules/report/report.module';
import { VideoModule } from './modules/video/video.module';
import { InvitesModule } from './modules/invites/invites.module';
import { HealthModule } from './modules/health/health.module';
import { ObdModule } from './modules/obd/obd.module';
import { InternalModule } from './modules/internal/internal.module';
import { RemindersModule } from './modules/reminders/reminders.module';
import { ChatModule } from './modules/chat/chat.module';

export const PASSWORD_PEPPER = 'PASSWORD_PEPPER';

@Module({
  imports: [
    //Aqui fica as Configurações para carregar as variaveis de ambientes para todo o projeto, o isGlobal em true, significa que vamos deixar global para todo o projeto que precisar das variaveis, caso ao contrario, teriamos que importar o ConfigModule em cada modulo que precisasse das variaveis de ambiente. 10/03/2026
    ConfigModule.forRoot({
      isGlobal: true,
    }),
    // Limite global de requisições por IP — protege contra força bruta e abuso básico da API.
    ThrottlerModule.forRoot([
      {
        ttl: 60000,
        limit: globalThrottleLimit(process.env),
      },
    ]),
    //Vamos configuar o typeOrm para conectar com o banco de dados, todos os paramentros que iremos passar como senha do banco e etc, vira das variaveis de ambiente, porque se deixamos aqui escrito senha: 123456, alguem com acesso ao codigo fonte do projeto, poderia ver a senha do banco de dados, e isso não é seguro, por isso usamos as variaveis de ambiente. 10/03/2026
    TypeOrmModule.forRootAsync({
      //Colocamos async no final de root, porque vamos esperar o config carregar o configService para pegar as variaveis de ambiente, e ai sim, passar para o typeOrm as configurações do banco de dados. 10/03/2026
      imports: [ConfigModule], // Aqui pegamos o ConfigModule para usar o ConfigService, para pegar as variaveis de ambiente. 10/03/2026
      inject: [ConfigService], //vamos fazer a injecao de dependecencia para o factory poder usar o configService para pegar as variaveis de ambiente. 10/03/2026
      useFactory: (config: ConfigService) => ({
        type: 'mssql',
        host: config.get('DB_HOST'), //Pega o host do bando dentro da .env
        port: parseInt(config.get('DB_PORT') ?? '1433'), //Pega a porta do bando dentro da .env ou se vir nullo usa a porta 1433
        username: config.get('DB_USER'), //Pega o usuario do bando dentro da .env
        password: config.get('DB_PASSWORD'), //Pega a senha do bando dentro da .env
        database: config.get('DB_NAME'), //Pega o nome do bando dentro da .env
        entities: [__dirname + '/**/*.entity{.ts,.js}'], //Aqui diz para o typeOrm onde estão as entidades do projeto, para ele poder criar as tabelas no banco de dados, e fazer o mapeamento objeto relacional. 10/03/2026
        // O schema agora é versionado por MIGRATIONS (src/migrations), não mais
        // sincronizado automaticamente. synchronize: true era arriscado em
        // produção (podia dropar/recriar coluna e perder dado). migrationsRun
        // roda as migrations pendentes na subida — em banco já existente é
        // preciso rodar o baseline uma vez (scripts/baseline-migration.ts) pra
        // marcar a InitialSchema como aplicada sem recriar as tabelas. 05/07/2026
        synchronize: false,
        migrations: [__dirname + '/migrations/*{.ts,.js}'],
        migrationsRun: true,
        options: {
          encrypt: false, //Aqui diz para o typeOrm não criptografar a conexão com o banco de dados, isso é necessário para o SQL Server, caso contrário, ele não vai conseguir se conectar. 10/03/2026
          // Datas sempre em UTC (GETDATE() do SQL Server é UTC): sem isso, num servidor fora de UTC as datas
          // gravadas pelo Node e as do banco ficavam 3h desencontradas (Seu Zé/Dona Cida, 2026-10-17).
          useUTC: true,
          trustServerCertificate: true, //Aqui diz para o typeOrm confiar no certificado do servidor, isso é necessário para o SQL Server, caso contrário, ele não vai conseguir se conectar. 10/03/2026.
        },
      }),
    }),
    TenantsModule,
    UsersModule,
    Email_verificationsModule,
    AuthModule,
    EmailModule,
    ClientsModule,
    CarsModule,
    ServiceOrdersModule,
    SectionsModule,
    MediaModule,
    MinioModule,
    TestsModule,
    ReportModule,
    VideoModule,
    InvitesModule,
    HealthModule,
    ObdModule,
    InternalModule,
    RemindersModule,
    ChatModule,
  ],
  controllers: [],
  providers: [
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
    {
      provide: PASSWORD_PEPPER,
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const value = config.get<string>('PASSWORD_PEPPER');

        if (!value) {
          throw new Error('PASSWORD_PEPPER não foi definido no .env');
        }

        return Buffer.from(value, 'utf8');
      },
    },
  ],
  exports: [PASSWORD_PEPPER],
})
export class AppModule {}
