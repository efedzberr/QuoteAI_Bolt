import { useEffect, useRef, useState } from 'react';
import { Download, Loader2, Upload } from 'lucide-react';
import { Modal, primaryBtn, secondaryBtn, field, label } from './UsersTab';
import { callAdminUsers, type AdminUserRow, type LinkResult } from '../../lib/adminUsers';
import { fetchPerfiles, fetchRoles, type Perfil, type Rol } from '../../lib/seguridad';
import { leerArchivoUsuarios, descargarPlantillaUsuarios, descargarResultadoUsuarios, conciliarUsuarios, type FilaUsuario } from '../../lib/cargaUsuarios';

interface Props {
  users: AdminUserRow[];
  onToast: (message: string, type: 'success' | 'error') => void;
  onDone: () => Promise<AdminUserRow[] | void>;
  onClose: () => void;
}
const pausa = () => new Promise<void>(resolve => setTimeout(resolve, 1500));
const creado = (fila: FilaUsuario) => fila.estado.startsWith('Creado');
const pendiente = (fila: FilaUsuario) => ['Creado · invitación no enviada', 'Creado · invitación por confirmar'].includes(fila.estado);
function colorEstado(fila: FilaUsuario) {
  if (fila.estado === 'Lista' || fila.estado === 'Creado e invitado') return 'bg-good-soft text-good';
  if (fila.estado.startsWith('Error')) return 'bg-bad-soft text-bad';
  if (pendiente(fila) || fila.estado === 'Sin confirmar') return 'bg-warn-soft text-warn';
  return 'bg-rule-soft text-ink-soft';
}
function errorCreacion(cause: unknown): Pick<FilaUsuario, 'estado' | 'detalle'> {
  const mensaje = cause instanceof Error ? cause.message : '';
  if (mensaje.includes('Ya existe un usuario con ese correo')) return { estado: 'Ya existía', detalle: '' };
  if (!mensaje || cause instanceof TypeError || cause instanceof SyntaxError || /failed to fetch|network|fetch failed|load failed|no se recibió respuesta/i.test(mensaje)) return { estado: 'Sin confirmar', detalle: 'No se recibió respuesta.' };
  return { estado: 'Error', detalle: mensaje };
}

export default function CargaMasivaUsuariosModal({ users, onToast, onDone, onClose }: Props) {
  const [paso, setPaso] = useState<1 | 2 | 3>(1);
  const [perfiles, setPerfiles] = useState<Perfil[]>([]);
  const [roles, setRoles] = useState<Rol[]>([]);
  const [catalogosListos, setCatalogosListos] = useState(false);
  const [filas, setFilas] = useState<FilaUsuario[]>([]);
  const [ignoradas, setIgnoradas] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [leyendo, setLeyendo] = useState(false);
  const [ejecutando, setEjecutando] = useState(false);
  const [arrastrando, setArrastrando] = useState(false);
  const [archivo, setArchivo] = useState('');
  const [avance, setAvance] = useState({ actual: 0, total: 0, nombre: '', reenvio: false });
  const detenerRef = useRef(false);
  const ocupadoRef = useRef(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let vigente = true;
    Promise.all([fetchPerfiles(), fetchRoles()]).then(([{ perfiles: lista }, listaRoles]) => {
      if (!vigente) return;
      setPerfiles(lista); setRoles(listaRoles); setCatalogosListos(true);
    }).catch(() => { if (vigente) setError('No se pudieron cargar los perfiles y roles. Cierra y vuelve a abrir la carga masiva.'); });
    return () => { vigente = false; };
  }, []);

  const cerrar = () => {
    if (ocupadoRef.current || leyendo) return;
    if (paso === 3) onToast(`Carga masiva: ${filas.filter(creado).length} usuarios creados.`, 'success');
    onClose();
  };
  useEffect(() => {
    const salida = (evento: BeforeUnloadEvent) => {
      if (!ocupadoRef.current) return;
      evento.preventDefault(); evento.returnValue = '';
    };
    window.addEventListener('beforeunload', salida);
    return () => window.removeEventListener('beforeunload', salida);
  }, []);
  useEffect(() => {
    const tecla = (evento: KeyboardEvent) => {
      if (evento.key !== 'Escape') return;
      evento.preventDefault();
      if (!ocupadoRef.current && !leyendo) cerrar();
    };
    document.addEventListener('keydown', tecla);
    return () => document.removeEventListener('keydown', tecla);
  });

  const elegir = async (file?: File) => {
    if (!file || !catalogosListos || leyendo || ocupadoRef.current) return;
    setLeyendo(true); setError('');
    try {
      const resultado = await leerArchivoUsuarios(file, perfiles, roles, users);
      setFilas(resultado.filas); setIgnoradas(resultado.ignoradas); setArchivo(file.name); setPaso(2);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo leer el archivo.'); }
    finally { setLeyendo(false); if (inputRef.current) inputRef.current.value = ''; }
  };
  const descargar = async (resultado: boolean) => {
    setError('');
    try { if (resultado) await descargarResultadoUsuarios(filas); else await descargarPlantillaUsuarios(perfiles, roles); }
    catch { setError('No se pudo descargar el Excel. Intenta de nuevo.'); }
  };
  const crearUsuarios = async () => {
    if (ocupadoRef.current) return;
    const listas = filas.filter(f => f.estado === 'Lista');
    if (!listas.length) return;
    ocupadoRef.current = true; detenerRef.current = false;
    setEjecutando(true); setPaso(3); setError('');
    let actuales = filas.map(f => f.estado === 'Lista' ? { ...f, estado: 'No procesada' as const } : f);
    setFilas(actuales);
    try {
      for (let i = 0; i < listas.length; i++) {
        if (detenerRef.current) break;
        const fila = listas[i];
        setAvance({ actual: i + 1, total: listas.length, nombre: fila.full_name, reenvio: false });
        let cambio: Partial<FilaUsuario>;
        try {
          const res = await callAdminUsers<LinkResult & { user_id: string; success?: boolean }>('create', {
            email: fila.email, full_name: fila.full_name, phone: fila.phone, salesforce_id: fila.salesforce_id,
            perfil_id: fila.perfil_id, rol_id: fila.rol_id, ver_inventario: fila.ver_inventario, password: null,
          });
          if (res.success === false) cambio = errorCreacion(new Error(res.error || 'No se pudo crear el usuario.'));
          else if (!res.user_id || typeof res.sent_user !== 'boolean') cambio = { estado: 'Sin confirmar', detalle: 'No se recibió respuesta.' };
          else cambio = { user_id: res.user_id, estado: res.sent_user ? 'Creado e invitado' : 'Creado · invitación no enviada', detalle: res.sent_user ? '' : res.error || 'No se pudo enviar la invitación.' };
        } catch (cause) { cambio = errorCreacion(cause); }
        actuales = actuales.map(f => f.fila === fila.fila ? { ...f, ...cambio } : f);
        setFilas(actuales);
        if (i < listas.length - 1 && !detenerRef.current) await pausa();
      }
      const actualizados = await onDone();
      if (actualizados) { actuales = conciliarUsuarios(actuales, actualizados); setFilas(actuales); }
      else setError('No se pudo actualizar la lista. Las filas «Sin confirmar» siguen pendientes de conciliación; no vuelvas a crearlas sin revisar Usuarios.');
    } catch { setError('No se pudo actualizar la lista de usuarios. Revisa las filas «Sin confirmar» antes de volver a crearlas.'); }
    finally { ocupadoRef.current = false; setEjecutando(false); }
  };
  const reenviar = async () => {
    if (ocupadoRef.current) return;
    const pendientes = filas.filter(f => pendiente(f) && f.user_id);
    ocupadoRef.current = true; detenerRef.current = false; setEjecutando(true); setError('');
    let actuales = [...filas];
    try {
      for (let i = 0; i < pendientes.length; i++) {
        if (detenerRef.current) break;
        const fila = pendientes[i];
        setAvance({ actual: i + 1, total: pendientes.length, nombre: fila.full_name, reenvio: true });
        try {
          const res = await callAdminUsers<LinkResult>('send_link', { user_id: fila.user_id });
          actuales = actuales.map(f => f.fila === fila.fila ? { ...f, estado: res.sent_user === true ? 'Creado e invitado' : f.estado, detalle: res.sent_user === true ? '' : res.error || 'No se pudo confirmar el envío de la invitación.' } : f);
        } catch { actuales = actuales.map(f => f.fila === fila.fila ? { ...f, detalle: 'No se pudo confirmar el envío de la invitación.' } : f); }
        setFilas(actuales);
        if (i < pendientes.length - 1 && !detenerRef.current) await pausa();
      }
    } finally { ocupadoRef.current = false; setEjecutando(false); }
  };
  const listas = filas.filter(f => f.estado === 'Lista').length;
  const existentes = filas.filter(f => ['Ya existe', 'Ya existía'].includes(f.estado)).length;
  const errores = filas.filter(f => f.estado.startsWith('Error') || f.estado === 'Sin confirmar').length;
  const pendientes = filas.filter(f => pendiente(f) && f.user_id).length;

  return (
    <Modal title="Carga masiva de usuarios" subtitle={`Paso ${paso} de 3 · ${paso === 1 ? 'Archivo' : paso === 2 ? 'Revisión' : 'Creación y resultado'}`} onClose={cerrar} width="max-w-5xl">
      <div className="max-h-[80vh] overflow-y-auto text-ink" style={{ fontFamily: "'Manrope', sans-serif" }}>
        {error && <div role="alert" className="mb-4 rounded-lg bg-bad-soft p-3 text-sm text-bad">{error}</div>}
        {paso === 1 ? (
          <div className="space-y-4">
            <p className="text-sm text-ink-soft">Una fila por usuario. Columnas obligatorias: Nombre completo, Correo electrónico y Perfil. Máximo 100 usuarios por archivo.</p>
            <label className={label} htmlFor="archivo-usuarios">Archivo Excel o CSV</label>
            <div onDragOver={evento => { evento.preventDefault(); setArrastrando(true); }} onDragLeave={() => setArrastrando(false)} onDrop={evento => { evento.preventDefault(); setArrastrando(false); void elegir(evento.dataTransfer.files[0]); }} className={`rounded-xl border-2 border-dashed p-8 text-center ${arrastrando ? 'border-brand bg-brand-soft' : 'border-rule bg-rule-soft'}`}>
              <Upload className="mx-auto mb-3 h-8 w-8 text-brand" />
              <p className="mb-3 text-sm font-semibold">Arrastra tu archivo aquí o elígelo</p>
              <input id="archivo-usuarios" ref={inputRef} type="file" accept=".xlsx,.xls,.csv" disabled={!catalogosListos || leyendo} onChange={evento => void elegir(evento.target.files?.[0])} className={field} />
              <p className="mt-3 text-xs text-ink-soft">XLSX, XLS o CSV · Máximo 2 MB</p>
              {(!catalogosListos || leyendo) && <p role="status" className="mt-3 text-sm text-brand">{leyendo ? 'Leyendo archivo…' : 'Cargando perfiles y roles…'}</p>}
            </div>
            <button className={secondaryBtn} disabled={!catalogosListos || leyendo} onClick={() => void descargar(false)}><Download className="h-4 w-4" /> Descargar plantilla</button>
          </div>
        ) : (
          <>
            <p className="mb-3 text-xs text-ink-soft break-all">{archivo}</p>
            {paso === 2 ? <div className="mb-4 flex flex-wrap gap-3 text-sm font-semibold"><span className="rounded-lg bg-good-soft px-4 py-2 text-good">Listas: {listas}</span><span className="rounded-lg bg-rule-soft px-4 py-2 text-ink-soft">Ya existen: {existentes}</span><span className="rounded-lg bg-bad-soft px-4 py-2 text-bad">Con error: {errores}</span></div> : (
              ejecutando ? <div className="mb-4" role="status" aria-live="polite"><p className="mb-2 flex items-center gap-2 text-sm font-semibold"><Loader2 className="h-4 w-4 animate-spin" /> {avance.reenvio ? 'Reenviando' : 'Creando'} {avance.actual} de {avance.total}… · {avance.nombre}</p><progress value={avance.actual} max={avance.total || 1} className="h-2 w-full accent-[#0176D3]" /></div> : <p className="mb-4 text-sm font-semibold" role="status">{filas.filter(creado).length} creados · {existentes} ya existían · {errores} con error · {filas.filter(f => f.estado === 'No procesada').length} no procesadas</p>
            )}
            {ignoradas.length > 0 && <p className="mb-3 rounded-lg bg-rule-soft p-3 text-xs text-ink-soft">Columnas ignoradas: {ignoradas.join(', ')}</p>}
            <div className="max-h-[50vh] overflow-auto rounded-lg border border-rule">
              <table className="w-full min-w-[1050px] text-left text-xs">
                <thead className="sticky top-0 bg-rule-soft text-ink-soft"><tr>{['Fila', 'Nombre', 'Correo', 'Perfil', 'Rol', 'Teléfono', 'ID Salesforce', 'Inventario', 'Estatus'].map(t => <th key={t} className="px-3 py-3 font-semibold">{t}</th>)}</tr></thead>
                <tbody>{filas.map(f => <tr key={f.fila} className={`border-t border-rule ${f.estado.startsWith('Error') ? 'bg-bad-soft/40' : ''}`}>
                  <td className="px-3 py-3">{f.fila}</td><td className="px-3 py-3">{f.full_name}</td><td className="px-3 py-3 break-all">{f.email}</td><td className="px-3 py-3">{f.perfil}{f.administrador && <span className="mt-1 block rounded bg-warn-soft px-2 py-1 text-warn">Perfil de administrador</span>}</td><td className="px-3 py-3">{f.rol || '—'}</td><td className="px-3 py-3">{f.phone || '—'}</td><td className="px-3 py-3">{f.salesforce_id || '—'}</td><td className="px-3 py-3">{f.ver_inventario ? 'Sí' : 'No'}</td><td className="min-w-[210px] px-3 py-3"><span className={`inline-block rounded-full px-2 py-1 font-semibold ${colorEstado(f)}`}>{f.estado === 'Ya existe' ? 'Ya existe · se omite' : f.estado}</span>{f.detalle && <p className={`mt-1 ${f.estado.startsWith('Error') ? 'text-bad' : 'text-ink-soft'}`}>{f.detalle}</p>}</td>
                </tr>)}</tbody>
              </table>
            </div>
            {paso === 2 && <div className="mt-4 rounded-lg bg-brand-soft p-4 text-sm text-brand-deep"><p>Cada usuario recibirá de inmediato un correo con el enlace para definir su contraseña y configurar la verificación en dos pasos. El administrador recibe una copia por cada usuario.</p>{existentes + errores > 0 && <p className="mt-2">{existentes + errores} filas no se crearán. Puedes corregir el Excel y cargarlo de nuevo: los usuarios ya creados se omiten.</p>}</div>}
            <div className="mt-4 flex flex-wrap justify-end gap-2">
              {paso === 2 ? <><button className={secondaryBtn} onClick={() => { setPaso(1); setError(''); }}>Elegir otro archivo</button><button className={primaryBtn} disabled={!listas} onClick={() => void crearUsuarios()}>Crear {listas} usuarios</button></> : ejecutando ? <button className={secondaryBtn} onClick={() => { detenerRef.current = true; }}>Detener</button> : <><button className={secondaryBtn} onClick={() => void descargar(true)}><Download className="h-4 w-4" /> Descargar resultado</button>{pendientes > 0 && <button className={secondaryBtn} onClick={() => void reenviar()}>Reenviar invitaciones pendientes ({pendientes})</button>}<button className={primaryBtn} onClick={cerrar}>Cerrar</button></>}
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
