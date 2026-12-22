import { useEffect, useRef, useState } from 'react';
import { Copy, Download, KeyRound, Loader2 } from 'lucide-react';
import type { SheetData } from 'write-excel-file/universal';
import { Modal, field, label, primaryBtn, secondaryBtn } from './UsersTab';
import { callAdminUsers, type AdminUserRow } from '../../lib/adminUsers';
import { supabase } from '../../lib/supabase';

interface Props {
  users: AdminUserRow[];
  onClose: () => void;
  onDone: () => Promise<void>;
  onToast: (message: string, type: 'success' | 'error') => void;
}
interface Resultado {
  id: string;
  nombre: string;
  correo: string;
  estado: 'Asignada' | 'Error' | 'Omitido · inactivo';
  detalle: string;
}
function generarPassword(): string {
  const grupos = ['ABCDEFGHJKLMNPQRSTUVWXYZ', 'abcdefghijkmnpqrstuvwxyz', '23456789'];
  const escoger = (texto: string) => {
    const numero = new Uint32Array(1);
    const limite = Math.floor(4294967296 / texto.length) * texto.length;
    do { crypto.getRandomValues(numero); } while (numero[0] >= limite);
    return texto[numero[0] % texto.length];
  };
  const todos = grupos.join('');
  const caracteres = [...grupos.map(escoger), ...Array.from({ length: 9 }, () => escoger(todos))];
  for (let i = caracteres.length - 1; i > 0; i--) {
    const opciones = Array.from({ length: i + 1 }, (_, n) => String.fromCharCode(n)).join('');
    const j = escoger(opciones).charCodeAt(0);
    [caracteres[i], caracteres[j]] = [caracteres[j], caracteres[i]];
  }
  return caracteres.join('');
}

export default function PasswordTemporalLoteModal({ users, onClose, onDone, onToast }: Props) {
  const [destinatarios] = useState(() => [...users]);
  const procesables = destinatarios.filter(u => u.is_active);
  const activos = procesables.filter(u => !!u.last_sign_in_at).length;
  const omitidos = destinatarios.length - procesables.length;
  const [password, setPassword] = useState('');
  const [entendido, setEntendido] = useState(false);
  const [ejecutando, setEjecutando] = useState(false);
  const [terminado, setTerminado] = useState(false);
  const [avance, setAvance] = useState(0);
  const [resultados, setResultados] = useState<Resultado[]>([]);
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const ocupadoRef = useRef(false);
  const valida = password.length >= 8 && !/\s/.test(password);
  const cerrar = () => {
    if (ocupadoRef.current) return;
    setPassword(''); onClose();
  };
  useEffect(() => {
    const tecla = (evento: KeyboardEvent) => {
      if (evento.key !== 'Escape') return;
      evento.preventDefault();
      if (!ocupadoRef.current) { setPassword(''); onClose(); }
    };
    document.addEventListener('keydown', tecla);
    return () => document.removeEventListener('keydown', tecla);
  }, [onClose]);

  const asignar = async () => {
    if (ocupadoRef.current || !procesables.length || !valida || (activos > 0 && !entendido)) return;
    ocupadoRef.current = true; setEjecutando(true); setError(''); setAviso('');
    const filas: Resultado[] = destinatarios.filter(u => !u.is_active).map(u => ({ id: u.id, nombre: u.full_name || '', correo: u.email, estado: 'Omitido · inactivo', detalle: '' }));
    const idsAsignados: string[] = [];
    try {
      for (let i = 0; i < procesables.length; i++) {
        const u = procesables[i]; setAvance(i + 1);
        let estado: Resultado['estado'] = 'Asignada', detalle = '';
        try {
          const res = await callAdminUsers<{ success: boolean; email: string; temp_password: string; error?: string }>('reset_password', { user_id: u.id, password });
          if (res.success !== true) throw new Error(res.error || 'No se pudo confirmar la asignación.');
          idsAsignados.push(u.id);
        } catch (cause) { estado = 'Error'; detalle = cause instanceof Error ? cause.message : 'No se pudo asignar la contraseña.'; }
        filas.push({ id: u.id, nombre: u.full_name || '', correo: u.email, estado, detalle });
        setResultados([...filas]);
        if (i < procesables.length - 1) await new Promise<void>(resolve => setTimeout(resolve, 300));
      }
      if (idsAsignados.length) {
        try {
          const { error: errorMarca } = await supabase.rpc('marcar_password_temporal', { p_user_ids: idsAsignados });
          if (errorMarca) throw errorMarca;
        } catch (cause) {
          const detalle = cause instanceof Error ? cause.message : typeof cause === 'object' && cause !== null && 'message' in cause ? String(cause.message) : 'No se recibió respuesta.';
          setAviso(`Las contraseñas se asignaron, pero no se pudo activar el cambio obligatorio en el primer ingreso. Detalle: ${detalle}`);
        }
      }
      try { await onDone(); } catch { setError('No se pudo recargar la lista de usuarios. Las asignaciones realizadas se conservan.'); }
    } finally { setResultados(filas); setTerminado(true); ocupadoRef.current = false; setEjecutando(false); }
  };
  const copiar = async (mensaje: boolean) => {
    const texto = mensaje ? `Acceso a QuoteAI\nDirección: ${window.location.origin}\nUsuario: tu correo de trabajo\nContraseña temporal: ${password}\n\nAl entrar:\n1. Configura la verificación en dos pasos con tu app autenticadora.\n2. Define tu propia contraseña (la temporal deja de funcionar).` : password;
    try { await navigator.clipboard.writeText(texto); onToast(mensaje ? 'Mensaje copiado.' : 'Contraseña copiada.', 'success'); }
    catch { setError('No se pudo copiar. Selecciona el texto y cópialo manualmente.'); }
  };
  const descargar = async () => {
    try {
      const { default: writeExcelFile } = await import('write-excel-file/universal');
      const datos: SheetData = [['Nombre', 'Correo', 'Estatus', 'Detalle'], ...resultados.map(r => [r.nombre, r.correo, r.estado, r.detalle])].map(row => row.map(value => ({ type: String, value })));
      const blob = await writeExcelFile(datos, { sheet: 'Contraseñas temporales' }).toBlob();
      const fecha = new Date(), dos = (n: number) => String(n).padStart(2, '0');
      const marca = `${fecha.getFullYear()}${dos(fecha.getMonth() + 1)}${dos(fecha.getDate())}-${dos(fecha.getHours())}${dos(fecha.getMinutes())}`;
      const url = URL.createObjectURL(blob), enlace = document.createElement('a');
      enlace.href = url; enlace.download = `Password_temporal_${marca}.xlsx`;
      document.body.appendChild(enlace); enlace.click(); enlace.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch { setError('No se pudo descargar la lista. Intenta de nuevo.'); }
  };

  return (
    <Modal title="Asignar contraseña temporal" width="max-w-2xl" onClose={cerrar}>
      <div className="max-h-[75vh] overflow-y-auto">
        {error && <div role="alert" className="mb-4 rounded-lg bg-bad-soft p-3 text-sm text-bad">{error}</div>}
        {aviso && <div role="alert" className="mb-4 rounded-lg bg-warn-soft p-3 text-sm text-warn">{aviso}</div>}
        {terminado ? <>
          <p className="mb-4 text-sm font-semibold text-ink">{resultados.filter(r => r.estado === 'Asignada').length} asignadas · {resultados.filter(r => r.estado === 'Error').length} con error · {omitidos} omitidas (inactivos)</p>
          <div className="mb-4 flex flex-wrap items-center gap-3 rounded-lg bg-rule-soft p-4"><span className="break-all font-mono text-2xl font-semibold text-ink">{password}</span><button className={secondaryBtn} onClick={() => void copiar(false)}><Copy className="h-4 w-4" /> Copiar</button></div>
          <button className={`${secondaryBtn} mb-4`} onClick={() => void copiar(true)}><Copy className="h-4 w-4" /> Copiar mensaje para los usuarios</button>
          <div className="overflow-x-auto rounded-lg border border-rule"><table className="w-full text-left text-sm"><thead className="bg-rule-soft text-ink-soft"><tr>{['Nombre', 'Correo', 'Estatus'].map(t => <th key={t} className="px-3 py-2">{t}</th>)}</tr></thead><tbody>{resultados.map(r => <tr key={r.id} className="border-t border-rule"><td className="px-3 py-3">{r.nombre}</td><td className="px-3 py-3 break-all">{r.correo}</td><td className="px-3 py-3"><span className={r.estado === 'Asignada' ? 'text-good' : r.estado === 'Error' ? 'text-bad' : 'text-ink-soft'}>{r.estado}</span>{r.detalle && <p className="mt-1 text-xs text-bad">{r.detalle}</p>}</td></tr>)}</tbody></table></div>
          <div className="mt-5 flex flex-wrap justify-end gap-2"><button className={secondaryBtn} onClick={() => void descargar()}><Download className="h-4 w-4" /> Descargar lista</button><button className={primaryBtn} onClick={cerrar}>Cerrar</button></div>
        </> : <>
          <p className="mb-3 text-sm text-ink-soft">Se asignará a <strong>{procesables.length}</strong> usuarios: {procesables.length - activos} pendientes, {activos} activos.</p>
          {omitidos > 0 && <p className="mb-4 rounded-lg bg-rule-soft p-3 text-sm text-ink-soft">{omitidos} usuarios inactivos se omiten.</p>}
          {activos > 0 && <div className="mb-4 rounded-lg bg-warn-soft p-4 text-sm text-warn"><p><strong>{activos} usuarios activos ya tienen contraseña.</strong> Al continuar, su contraseña actual dejará de funcionar y deberán entrar con la temporal.</p><label className="mt-3 flex gap-2"><input type="checkbox" checked={entendido} disabled={ejecutando} onChange={evento => setEntendido(evento.target.checked)} className="accent-[#0176D3]" /><span>Entiendo que se reemplazará la contraseña de esos {activos} usuarios.</span></label></div>}
          <label htmlFor="password-lote" className={label}>Contraseña temporal</label>
          <div className="mb-2 flex gap-2"><input id="password-lote" type="text" autoComplete="off" value={password} disabled={ejecutando} onChange={evento => setPassword(evento.target.value)} className={`${field} font-mono`} /><button className={secondaryBtn} disabled={ejecutando} onClick={() => setPassword(generarPassword())}>Generar</button></div>
          <p className={`mb-4 text-xs ${password && !valida ? 'text-bad' : 'text-ink-soft'}`}>La contraseña debe tener al menos 8 caracteres y no llevar espacios.</p>
          <p className="mb-4 rounded-lg bg-rule-soft p-3 text-sm text-ink-soft">Todos deberán definir una contraseña propia en su primer ingreso. La verificación en dos pasos se sigue pidiendo como siempre.</p>
          {ejecutando && <div className="mb-4" role="status" aria-live="polite"><p className="mb-2 flex items-center gap-2 text-sm text-brand"><Loader2 className="h-4 w-4 animate-spin" /> Asignando {avance} de {procesables.length}…</p><progress value={avance} max={procesables.length} className="h-2 w-full accent-[#0176D3]" /></div>}
          <div className="flex justify-end gap-2"><button className={secondaryBtn} disabled={ejecutando} onClick={cerrar}>Cancelar</button><button className={primaryBtn} disabled={ejecutando || !valida || !procesables.length || (activos > 0 && !entendido)} onClick={() => void asignar()}><KeyRound className="h-4 w-4" /> Asignar a {procesables.length} usuarios</button></div>
        </>}
      </div>
    </Modal>
  );
}
