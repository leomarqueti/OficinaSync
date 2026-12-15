/* eslint-disable prettier/prettier */
import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Patch,
  Req,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { UsersService } from './users.service';
import { ChangePasswordDto } from './dto/change-password.dto';
import { plainToInstance } from 'class-transformer';
import { ResponseUserDto } from './dto/response-users.dto';
import { JwtAuthGuard } from '../AuthModule/jwt-auth.guard';
import { SetActiveDto } from './dto/set-active.dto';
import { MinioService } from '../minio/minio.service';
import { avatarUrlOf } from './avatar';

@Controller('users')
export class UsersController {
  constructor(
    private readonly usersService: UsersService,
    private readonly minio: MinioService,
  ) {}

  @Get('me')
  @UseGuards(JwtAuthGuard)
  async me(@Req() req: any): Promise<ResponseUserDto> {
    const user = await this.usersService.findById(req.user.sub);

    const dto = plainToInstance(ResponseUserDto, user);
    dto.avatar_url = await avatarUrlOf(this.minio, user);
    return dto;
  }

  /** Equipe da oficina (só o dono), com celular/e-mail e quem está desativado. */
  @Get('members')
  @UseGuards(JwtAuthGuard)
  async members(@Req() req: any) {
    const members = await this.usersService.listMembers(req.user.sub);
    return Promise.all(
      members.map(async ({ avatar_object_name, ...m }) => ({
        ...m,
        avatar_url: await avatarUrlOf(this.minio, { avatar_object_name }),
      })),
    );
  }

  @Patch(':id/active')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async setActive(@Param('id', ParseIntPipe) id: number, @Body() dto: SetActiveDto, @Req() req: any) {
    const { avatar_object_name, ...member } = await this.usersService.setActive(req.user.sub, id, dto.active);
    return { ...member, avatar_url: await avatarUrlOf(this.minio, { avatar_object_name }) };
  }

  @Patch('me/password')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async changePassword(
    @Body() changePasswordDto: ChangePasswordDto,
    @Req() req: any,
  ): Promise<{ message: string }> {
    const userId = req.user.sub;
    const user = await this.usersService.findHashPasswordById(userId);

    const isValid = await this.usersService.verifyHash(
      changePasswordDto.current_password,
      user.password_hash!, // findHashPasswordById já recusa usuário sem senha
    );

    if (!isValid) {
      throw new UnauthorizedException('Senha atual incorreta.');
    }

    await this.usersService.updatePassword(
      userId,
      changePasswordDto.new_password,
    );

    return { message: 'Senha atualizada com sucesso.' };
  }
}
