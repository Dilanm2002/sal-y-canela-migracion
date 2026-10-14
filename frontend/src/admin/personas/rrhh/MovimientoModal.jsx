import { useState } from 'react';
import { Save } from 'lucide-react';
import { Rrhh } from '../../../api/client';
import { Alert, Field, Modal, RequiredLegend, Spinner } from '../../../components/ui';
import { useToast } from '../../../context/ToastContext';
import { LIMITES, limpiar, mascaraNumero, numero } from '../../../utils/validation';
import { EmpleadoSelect } from '../comunes';

/** Tope de un movimiento de RRHH (adelanto, saldo o descuento). */
export const MOV_MAX = 9999.99;

/** Textos literales del estático (_RRHH_MOV_CFG, vista-admin.js L3268). */
export const MOVIMIENTOS = {
  descuento: {
    titulo: 'Registrar descuento',
    ayuda: 'Se resta del próximo pago de nómina del empleado.',
    motivoLabel: 'Motivo',
    motivoRequerido: true,
    placeholder: 'Ej: Rompió 2 vasos',
    crear: (usuId, d) => Rrhh.crearDescuento(usuId, d),
    ok: 'Descuento registrado',
  },
  adelanto: {
    titulo: 'Registrar adelanto',
    ayuda: 'Dinero que ya se le entregó; se descontará de sus próximos pagos.',
    motivoLabel: 'Motivo (opcional)',
    motivoRequerido: false,
    placeholder: 'Ej: Adelanto de sueldo',
    crear: (usuId, d) => Rrhh.crearAdelanto(usuId, d),
    ok: 'Adelanto registrado',
  },
  saldo: {
    titulo: 'Saldo pendiente a favor',
    ayuda: 'Dinero que se le debe al empleado; se sumará a su próximo pago.',
    motivoLabel: 'Motivo (opcional)',
    motivoRequerido: false,
    placeholder: 'Ej: No alcanzó a completarse el pago de la semana',
    crear: (usuId, d) => Rrhh.crearSaldo(usuId, d),
    ok: 'Saldo pendiente registrado',
  },
};

/** Alta de descuento / adelanto / saldo pendiente para un empleado (usu_id). */
export default function MovimientoModal({ tipo, empleados, usuIdInicial = '', onClose, onSaved }) {
  const cfg = MOVIMIENTOS[tipo];
  const toast = useToast();
  const [f, setF] = useState({ usuId: usuIdInicial, monto: '', motivo: '' });
  const [err, setErr] = useState({});
  const [saving, setSaving] = useState(false);
  const set = (k) => (v) => {
    setF((x) => ({ ...x, [k]: v }));
    if (err[k]) setErr((e) => ({ ...e, [k]: null }));
  };

  const submit = async (e) => {
    e.preventDefault();
    const motivo = f.motivo.trim();
    const errs = limpiar({
      usuId: f.usuId ? null : 'Elige un empleado.',
      monto: numero(f.monto, { min: 0.01, max: MOV_MAX, que: 'El monto' }),
      motivo: cfg.motivoRequerido
        ? (motivo.length < 2 ? 'El motivo es obligatorio (mínimo 2 caracteres).' : null)
        : null,
    });
    setErr(errs);
    if (Object.keys(errs).length) return;
    setSaving(true);
    try {
      await cfg.crear(f.usuId, { monto: Number(f.monto), motivo: motivo || undefined });
      toast(cfg.ok, 'success');
      onSaved(f.usuId);
    } catch (e2) {
      setErr({ ...e2.fieldErrors, api: e2.message });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={cfg.titulo}
      description={cfg.ayuda}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>Cancelar</button>
          <button className="btn btn-primary" form="mov-form" disabled={saving}>
            {saving ? <Spinner /> : <Save size={16} aria-hidden="true" />} Guardar
          </button>
        </>
      }
    >
      <form id="mov-form" onSubmit={submit} className="stack" noValidate>
        <RequiredLegend />
        {err.api && <Alert tone="danger">{err.api}</Alert>}
        <EmpleadoSelect empleados={empleados} value={f.usuId} onChange={set('usuId')} required error={err.usuId} />
        <Field label="Monto (USD)" required error={err.monto}>
          {(p) => <input {...p} className="input" inputMode="decimal" placeholder="0.00" value={f.monto} onChange={(e) => set('monto')(mascaraNumero(e.target.value, { enteros: 4 }))} />}
        </Field>
        <Field label={cfg.motivoLabel} required={cfg.motivoRequerido} error={err.motivo} hint={`Hasta ${LIMITES.motivo} caracteres`}>
          {(p) => <input {...p} className="input" maxLength={LIMITES.motivo} placeholder={cfg.placeholder} value={f.motivo} onChange={(e) => set('motivo')(e.target.value)} />}
        </Field>
      </form>
    </Modal>
  );
}
