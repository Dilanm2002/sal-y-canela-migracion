import { Module } from '@nestjs/common';
import { ConsultasService } from './consultas.service';
import { ExcelService } from './excel.service';
import { ReportesController } from './reportes.controller';
import { ReportesService } from './reportes.service';

/** Reportes, Control de Caja, Consultas y export a Excel (03 §10 + 05 §8–§9). */
@Module({
  controllers: [ReportesController],
  providers: [ReportesService, ConsultasService, ExcelService],
})
export class ReportesModule {}
