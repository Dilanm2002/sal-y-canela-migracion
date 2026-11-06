import { Module } from '@nestjs/common';
import { CatalogoController } from './catalogo.controller';
import { CatalogoService } from './catalogo.service';
import { ImagenesService } from './imagenes.service';
import { MenuDiaController } from './menu-dia.controller';
import { MenuDiaService } from './menu-dia.service';
import { MultasMenuService } from './multas-menu.service';

/**
 * Catálogo: categorías, ingredientes, mesas, platos y menú del día (03 §7 + §17.4–17.6).
 * DbService (CommonModule) y RealtimeService (RealtimeModule) son globales: no se importan.
 */
@Module({
  controllers: [CatalogoController, MenuDiaController],
  providers: [CatalogoService, MenuDiaService, ImagenesService, MultasMenuService],
  exports: [CatalogoService, MultasMenuService],
})
export class CatalogoModule {}
