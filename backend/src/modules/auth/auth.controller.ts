import { Body, Controller, Get, HttpCode, HttpStatus, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { CurrentUser, PermiteCambioPendiente } from '../../common/auth/auth.decorators';
import { JwtAuthGuard } from '../../common/auth/jwt-auth.guard';
import { AuthUser } from '../../common/auth/scopes';
import { AuthService } from './auth.service';
import { ChangePasswordDto, GoogleDto, LoginDto, RegisterDto, SwitchRoleDto } from './dto/auth.dto';

const ctxDe = (req: Request) => ({ ip: req.ip, userAgent: req.headers['user-agent'] ?? null });

@ApiTags('Autenticación')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post('register')
  @Throttle({ default: { limit: 5, ttl: 3_600_000 } })
  @ApiOperation({ summary: 'Crear una cuenta de cliente (rol usuario)' })
  register(@Body() dto: RegisterDto, @Req() req: Request) {
    return this.auth.register(dto, ctxDe(req));
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({ summary: 'Iniciar sesión con usuario o correo' })
  login(@Body() dto: LoginDto, @Req() req: Request) {
    return this.auth.login(dto, ctxDe(req));
  }

  @Post('google')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Iniciar sesión con Google (token de Supabase Auth)' })
  google(@Body() dto: GoogleDto, @Req() req: Request) {
    return this.auth.loginGoogle(dto.access_token, ctxDe(req));
  }

  @Post('logout')
  @UseGuards(JwtAuthGuard)
  @PermiteCambioPendiente()
  @ApiBearerAuth()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Cerrar la sesión actual (revoca el token)' })
  async logout(@CurrentUser() u: AuthUser, @Req() req: Request) {
    await this.auth.logout(u, req.ip);
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  @PermiteCambioPendiente()
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Datos del usuario de la sesión' })
  me(@CurrentUser() u: AuthUser) {
    return this.auth.me(u);
  }

  @Post('switch-role')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Cambiar el rol activo (emite un token nuevo)' })
  switchRole(@CurrentUser() u: AuthUser, @Body() dto: SwitchRoleDto, @Req() req: Request) {
    return this.auth.switchRole(u, dto.rol, ctxDe(req));
  }

  @Post('change-password')
  @UseGuards(JwtAuthGuard)
  @PermiteCambioPendiente()
  @ApiBearerAuth()
  @HttpCode(HttpStatus.NO_CONTENT)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({ summary: 'Cambiar la contraseña (cierra las otras sesiones)' })
  async changePassword(@CurrentUser() u: AuthUser, @Body() dto: ChangePasswordDto, @Req() req: Request) {
    await this.auth.changePassword(u, dto, req.ip);
  }
}
