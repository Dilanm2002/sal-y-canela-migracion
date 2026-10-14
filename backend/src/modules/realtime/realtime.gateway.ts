import { Injectable, Logger, OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import type { IncomingMessage, Server } from 'http';
import type { Duplex } from 'stream';
import { WebSocket, WebSocketServer } from 'ws';
import { AuthUser, SCOPES, tieneScope } from '../../common/auth/scopes';
import { SessionService } from '../../common/auth/session.service';
import { CIERRE_SESION_REVOCADA, RealtimeService } from './realtime.service';

export const WS_PATH = '/api/v1/ws';
const PING_MS = 30_000;
/** Cada cuántos pings se vuelve a validar la sesión contra la base (10 × 30 s = 5 min). */
const REVALIDAR_CADA = 10;

/**
 * WebSocket en `GET /api/v1/ws?token=<jwt>` con la librería `ws` (sin socket.io, para no cambiar
 * el cliente) montado sobre el MISMO servidor HTTP de Nest (evento `upgrade`). El token va en el
 * query porque el WebSocket del navegador no manda cabeceras. Unidireccional: el servidor ignora
 * lo que envíe el cliente. No pasa por el throttler (no es una ruta HTTP de Nest).
 *
 * Cierres (03 §11.4): sin token → 1008 'Falta token'; JWT inválido → 1008 'Token inválido o
 * expirado'; sesión revocada/usuario inactivo → 1008 'Sesión no válida'.
 * Ping cada 30 s: el plan gratis de Render corta los sockets inactivos. En cada ping se cierra
 * (4001) el socket cuyo JWT ya venció, y cada 5 min se revalida la sesión en la base (revocada
 * desde otra instancia o usuario desactivado → 4001). Logout, switch-role y cambio de contraseña
 * cierran además al instante los sockets de esa sesión (RealtimeService.cerrarSesion…).
 */
@Injectable()
export class RealtimeGateway implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger('Realtime');
  private wss?: WebSocketServer;
  private server?: Server;
  private readonly onUpgrade = (req: IncomingMessage, socket: Duplex, head: Buffer) => this.upgrade(req, socket, head);

  constructor(
    private readonly adapterHost: HttpAdapterHost,
    private readonly jwt: JwtService,
    private readonly sessions: SessionService,
    private readonly rt: RealtimeService,
  ) {}

  onApplicationBootstrap() {
    const server = this.adapterHost.httpAdapter?.getHttpServer() as Server | undefined;
    if (!server || typeof server.on !== 'function') return; // contexto sin HTTP (scripts)
    this.server = server;
    this.wss = new WebSocketServer({ noServer: true, maxPayload: 4 * 1024 });
    server.on('upgrade', this.onUpgrade);
  }

  onApplicationShutdown() {
    this.server?.off('upgrade', this.onUpgrade);
    this.rt.cerrarTodo();
    this.wss?.close();
  }

  private upgrade(req: IncomingMessage, socket: Duplex, head: Buffer) {
    const url = new URL(req.url ?? '/', 'http://localhost');
    if (url.pathname !== WS_PATH || !this.wss) {
      socket.write('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }
    this.wss.handleUpgrade(req, socket, head, (ws) => {
      this.conectar(ws, url.searchParams.get('token')).catch((e: Error) => {
        this.logger.warn(`No se pudo abrir el WebSocket: ${e.message}`);
        if (ws.readyState === WebSocket.OPEN) ws.close(1011, 'Error interno');
      });
    });
  }

  private async conectar(ws: WebSocket, token: string | null) {
    ws.on('error', () => undefined);
    if (!token) return ws.close(1008, 'Falta token');
    let payload: AuthUser;
    try {
      payload = await this.jwt.verifyAsync<AuthUser>(token);
    } catch {
      return ws.close(1008, 'Token inválido o expirado');
    }
    const user = await this.sessions.resolver(payload);
    if (!user) return ws.close(1008, 'Sesión no válida');
    if (ws.readyState !== WebSocket.OPEN) return;

    const exp = (payload as AuthUser & { exp?: number }).exp;
    // Solo el personal recibe las difusiones internas del POS; un cliente, lo público y lo suyo
    this.rt.registrar(ws, user.sub, { jti: user.jti, exp, personal: tieneScope(user, SCOPES.PEDIDOS_LEER) });
    ws.send(JSON.stringify({ canal: 'connected', payload: { usuId: user.sub } }));

    let pings = 0;
    const ping = setInterval(() => {
      if (ws.readyState !== WebSocket.OPEN) return;
      if (exp && exp * 1000 <= Date.now()) return ws.close(CIERRE_SESION_REVOCADA, 'Sesión expirada');
      ws.ping();
      if (++pings % REVALIDAR_CADA === 0) {
        this.sessions
          .resolver(payload)
          .then((vigente) => {
            if (!vigente && ws.readyState === WebSocket.OPEN) ws.close(CIERRE_SESION_REVOCADA, 'Sesión revocada');
          })
          .catch(() => undefined); // base caída: se reintenta en la próxima vuelta
      }
    }, PING_MS);
    ping.unref();
    // Cierre exacto al vencer el JWT (setTimeout admite hasta ~24,8 días; el JWT dura 12 h)
    const vence = exp ? setTimeout(() => ws.readyState === WebSocket.OPEN && ws.close(CIERRE_SESION_REVOCADA, 'Sesión expirada'), Math.min(Math.max(exp * 1000 - Date.now(), 0), 2 ** 31 - 1)) : undefined;
    vence?.unref();
    ws.on('close', () => {
      clearInterval(ping);
      if (vence) clearTimeout(vence);
    });
  }
}
