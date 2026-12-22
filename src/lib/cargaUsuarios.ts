import type { SheetData } from 'write-excel-file/universal';
import type { AdminUserRow } from './adminUsers';
import type { Perfil, Rol } from './seguridad';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
declare const XLSX: any;

export const COLUMNAS_USUARIOS = ['Nombre completo', 'Correo electrónico', 'Perfil', 'Rol', 'Teléfono', 'ID Salesforce', 'Puede ver inventario'];
const ALIAS = [['nombre completo', 'nombre'], ['correo electronico', 'correo', 'email', 'e-mail'], ['perfil'], ['rol', 'jerarquia', 'rol (jerarquia)'], ['telefono', 'tel'], ['id salesforce', 'salesforce id', 'id de salesforce'], ['puede ver inventario', 'ver inventario', 'inventario']];
export type EstadoCarga = 'Lista' | 'Ya existe' | 'Error' | 'No procesada' | 'Creado e invitado' | 'Creado · invitación no enviada' | 'Ya existía' | 'Sin confirmar' | 'Creado · invitación por confirmar' | 'Error · no se creó';
export interface FilaUsuario {
  fila: number;
  full_name: string;
  email: string;
  perfil: string;
  rol: string;
  phone: string | null;
  salesforce_id: string | null;
  ver_inventario: boolean;
  perfil_id: string | null;
  rol_id: string | null;
  administrador: boolean;
  estado: EstadoCarga;
  detalle: string;
  user_id?: string;
}
export function normalizarNombre(valor: string): string {
  return valor.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();
}
export function validarUsuarios(matriz: unknown[][], perfiles: Perfil[], roles: Rol[], users: Pick<AdminUserRow, 'email'>[]): { filas: FilaUsuario[]; ignoradas: string[] } {
  const encabezados = (matriz[0] || []).map(valor => String(valor ?? '').trim());
  const indices = ALIAS.map(opciones => encabezados.findIndex(valor => opciones.some(alias => normalizarNombre(alias) === normalizarNombre(valor.replace(/\*/g, '')))));
  for (let i = 0; i < 3; i++) if (indices[i] < 0) throw new Error(`Al archivo le falta la columna «${COLUMNAS_USUARIOS[i]}».`);
  const ignoradas = encabezados.filter((valor, i) => valor && !indices.includes(i));
  const datos = matriz.slice(1).map((fila, i) => ({ fila, numero: i + 2 })).filter(({ fila }) => fila.some(valor => String(valor ?? '').trim()));
  if (!datos.length) throw new Error('El archivo no contiene usuarios.');
  if (datos.length > 100) throw new Error('El archivo supera las 100 filas con datos.');
  const existentes = new Set(users.map(user => user.email.trim().toLowerCase()));
  const vistos = new Map<string, number>();
  const filas = datos.map(({ fila, numero }): FilaUsuario => {
    const valor = (i: number) => String(fila[indices[i]] ?? '').trim();
    const full_name = valor(0).replace(/\s+/g, ' ');
    const email = valor(1).toLowerCase();
    const perfil = valor(2), rol = valor(3);
    const errores: string[] = [];
    if (!full_name) errores.push('Falta el nombre completo.');
    if (!email) errores.push('Falta el correo.');
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errores.push(`El correo «${email}» no es válido.`);
    if (email && vistos.has(email)) errores.push(`Correo repetido en el archivo (fila ${vistos.get(email)}).`);
    else if (email) vistos.set(email, numero);
    const existe = existentes.has(email);
    const perfilEncontrado = perfiles.find(p => normalizarNombre(p.name) === normalizarNombre(perfil));
    const rolesEncontrados = rol ? roles.filter(r => normalizarNombre(r.name) === normalizarNombre(rol)) : [];
    const inventario = normalizarNombre(valor(6));
    const ver_inventario = ['SI', 'S', 'X', '1', 'TRUE', 'YES'].includes(inventario);
    if (!existe) {
      if (!perfil) errores.push('Falta el perfil.');
      else if (!perfilEncontrado) errores.push(`El perfil «${perfil}» no existe en QuoteAI.`);
      if (rol && !rolesEncontrados.length) errores.push(`El rol «${rol}» no existe en QuoteAI.`);
      if (rolesEncontrados.length > 1) errores.push(`Hay más de un rol llamado «${rol}»; asígnalo a mano.`);
      if (!ver_inventario && !['', 'NO', 'N', '0', 'FALSE'].includes(inventario)) errores.push('En «Puede ver inventario» escribe Sí o No.');
    }
    return { fila: numero, full_name, email, perfil, rol, phone: valor(4) || null, salesforce_id: valor(5) || null, ver_inventario, perfil_id: perfilEncontrado?.id || null, rol_id: rolesEncontrados.length === 1 ? rolesEncontrados[0].id : null, administrador: !!perfilEncontrado?.administrar_usuarios, estado: errores.length ? 'Error' : existe ? 'Ya existe' : 'Lista', detalle: errores.join('; ') };
  });
  return { filas, ignoradas };
}
export async function leerArchivoUsuarios(file: File, perfiles: Perfil[], roles: Rol[], users: AdminUserRow[]) {
  if (!/\.(xlsx|xls|csv)$/i.test(file.name)) throw new Error('Elige un archivo .xlsx, .xls o .csv.');
  if (file.size > 2 * 1024 * 1024) throw new Error('El archivo supera el máximo de 2 MB.');
  if (!(window as unknown as { XLSX?: unknown }).XLSX) throw new Error('No se pudo cargar el lector de Excel. Recarga la página.');
  let matriz: unknown[][];
  try {
    const libro = XLSX.read(await file.arrayBuffer(), { type: 'array' });
    const nombre = libro.SheetNames.includes('Usuarios') ? 'Usuarios' : libro.SheetNames[0];
    matriz = XLSX.utils.sheet_to_json(libro.Sheets[nombre], { header: 1, raw: false, defval: '' });
  } catch { throw new Error('No se pudo leer el archivo. Revisa que sea un Excel o CSV válido.'); }
  return validarUsuarios(matriz, perfiles, roles, users);
}
export function rolesEnOrden(roles: Rol[]): Rol[] {
  const resultado: Rol[] = [];
  const visitados = new Set<string>();
  const recorrer = (padre: string | null) => roles.filter(r => r.parent_id === padre).forEach(r => {
    if (visitados.has(r.id)) return;
    visitados.add(r.id); resultado.push(r); recorrer(r.id);
  });
  recorrer(null);
  return resultado;
}
function hojaTexto(rows: (string | number)[][]): SheetData {
  return rows.map(row => row.map(value => typeof value === 'number' ? { type: Number, value } : { type: String, value }));
}
async function descargarHojas(hojas: SheetData[], nombres: string[], archivo: string) {
  const { default: writeExcelFile } = await import('write-excel-file/universal');
  const blob = await writeExcelFile(hojas.map((data, i) => ({ data, sheet: nombres[i] }))).toBlob();
  const url = URL.createObjectURL(blob);
  const enlace = document.createElement('a');
  enlace.href = url; enlace.download = archivo;
  document.body.appendChild(enlace); enlace.click(); enlace.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
export async function descargarPlantillaUsuarios(perfiles: Perfil[], roles: Rol[]) {
  const ordenados = rolesEnOrden(roles);
  const catalogos = [['Perfiles disponibles', 'Roles disponibles'], ...Array.from({ length: Math.max(perfiles.length, ordenados.length) }, (_, i) => [perfiles[i]?.name || '', ordenados[i]?.name || ''])];
  await descargarHojas([hojaTexto([COLUMNAS_USUARIOS]), hojaTexto(catalogos)], ['Usuarios', 'Catálogos'], 'Plantilla_carga_usuarios_QuoteAI.xlsx');
}
export async function descargarResultadoUsuarios(filas: FilaUsuario[]) {
  const fecha = new Date();
  const dos = (n: number) => String(n).padStart(2, '0');
  const marca = `${fecha.getFullYear()}${dos(fecha.getMonth() + 1)}${dos(fecha.getDate())}-${dos(fecha.getHours())}${dos(fecha.getMinutes())}`;
  const rows = [['Fila', 'Nombre', 'Correo', 'Perfil', 'Rol', 'Teléfono', 'ID Salesforce', 'Inventario', 'Estatus', 'Detalle'], ...filas.map(f => [f.fila, f.full_name, f.email, f.perfil, f.rol, f.phone || '', f.salesforce_id || '', f.ver_inventario ? 'Sí' : 'No', f.estado, f.detalle])];
  await descargarHojas([hojaTexto(rows)], ['Resultado'], `Resultado_carga_usuarios_${marca}.xlsx`);
}
export function conciliarUsuarios(filas: FilaUsuario[], users: Pick<AdminUserRow, 'id' | 'email'>[]): FilaUsuario[] {
  return filas.map(f => {
    if (f.estado !== 'Sin confirmar') return f;
    const user = users.find(u => u.email.trim().toLowerCase() === f.email);
    return user ? { ...f, user_id: user.id, estado: 'Creado · invitación por confirmar', detalle: 'La cuenta existe; confirma el envío de la invitación.' } : { ...f, estado: 'Error · no se creó', detalle: 'El correo no aparece en la lista actualizada.' };
  });
}
