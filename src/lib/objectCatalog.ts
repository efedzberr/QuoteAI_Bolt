import type { ObjetoSeguridad } from './seguridad';

export type FieldDataType = 'text' | 'number' | 'currency' | 'date' | 'datetime' | 'picklist' | 'user' | 'boolean';

export interface ObjectFieldDef {
  key: string;
  label: string;
  dataType: FieldDataType;
  sortable?: boolean;      // default true
  editable?: boolean;      // se puede capturar en Nuevo/Editar
  required?: boolean;
  picklist?: string[];
  lookup?: 'grupos';        // el valor se elige de una lista cargada desde la BD
  lookupAllowNew?: boolean; // permite escribir un valor que no está en la lista
  notes?: string;
  align?: 'left' | 'right';
  embed?: string;
  auditUserEmbed?: string;
  suggestions?: 'unidades_catalogo';
}

/** Reporte sugerido de la pestaña Análisis. */
export interface AnalisisPresetDef {
  nombre: string;
  modo: 'fecha' | 'campo';
  campoFecha?: string;
  granularidad?: 'day' | 'week' | 'month' | 'year';
  campoGrupo?: string;
  medida?: { tipo: 'conteo' | 'suma' | 'promedio'; campo?: string };
}

export interface AdminObjectDef {
  id: string;                 // id de la vista de lista (list_views.object)
  label: string;
  singular: string;
  table: string;
  pk: string;
  pkFields?: string[];        // llave compuesta; si falta, es [pk]
  pkIsGenerated: boolean;     // true = la BD genera la llave (no se captura)
  readOnly: boolean;
  allowCreate?: boolean;
  allowDelete?: boolean;      // false = nunca se ofrece eliminar, aunque el perfil lo permita
  permObject: ObjetoSeguridad | null;   // objeto de perfil que controla crear/editar/eliminar
  adminOnly?: boolean;        // visible solo para administradores (además de la RLS de la tabla)
  ownerField?: string;        // habilita "Mis registros"
  select: string;             // columnas para el select (incluye embeds)
  searchFields: string[];     // búsqueda rápida (ilike)
  systemViewId: string;       // vista por default
  note?: string;
  fields: ObjectFieldDef[];
  /** Pestaña Análisis: fecha por defecto y reportes sugeridos. */
  analisis?: { fecha: string; presets: AnalisisPresetDef[] };
}

export const JOB_STATUS_VALUES = [
  'nueva_solicitud', 'extraccion', 'extraccion_completada', 'revision_datos', 'matching', 'matching_completado',
  'validacion', 'generacion', 'completado', 'completada', 'pdf_generado', 'error', 'procesando', 'en_revision', 'enviado_validacion',
];

const AUDIT_FIELDS: ObjectFieldDef[] = [
  { key: 'created_at', label: 'Fecha de creación', dataType: 'datetime' },
  { key: 'created_by', label: 'Creado por', dataType: 'user', sortable: false, embed: 'creador' },
  { key: 'updated_at', label: 'Última modificación', dataType: 'datetime', auditUserEmbed: 'actualizador' },
  { key: 'updated_by', label: 'Actualizado por', dataType: 'user', sortable: false, embed: 'actualizador' },
];

export const ADMIN_OBJECTS: AdminObjectDef[] = [
  {
    id: 'propuestas', label: 'Propuestas', singular: 'propuesta', table: 'jobs', pk: 'id', pkIsGenerated: true,
    readOnly: true, permObject: 'cotizaciones', ownerField: 'owner_id',
    select: '*, owner:user_profiles!jobs_owner_id_fkey(id, full_name, email), creador:user_profiles!jobs_created_by_fkey(full_name, email), actualizador:user_profiles!jobs_updated_by_fkey(full_name, email)',
    searchFields: ['referencia', 'cliente', 'nombre_proyecto', 'no_cliente', 'grupo'],
    systemViewId: 'b0000000-0000-0000-0000-000000000001',
    analisis: {
      fecha: 'created_at',
      presets: [
        { nombre: 'Propuestas por mes', modo: 'fecha', campoFecha: 'created_at', granularidad: 'month' },
        { nombre: 'Propuestas por semana', modo: 'fecha', campoFecha: 'created_at', granularidad: 'week' },
        { nombre: 'Por estatus', modo: 'campo', campoGrupo: 'status' },
        { nombre: 'Por ejecutivo', modo: 'campo', campoGrupo: 'owner_id' },
        { nombre: 'Por grupo de precios', modo: 'campo', campoGrupo: 'grupo' },
        { nombre: 'Por origen de solicitud', modo: 'campo', campoGrupo: 'origen_solicitud' },
        { nombre: 'Líneas cotizadas por mes', modo: 'fecha', campoFecha: 'created_at', granularidad: 'month', medida: { tipo: 'suma', campo: 'total_lineas' } },
      ],
    },
    note: 'Las propuestas se administran desde el Dashboard; aquí solo se consultan.',
    fields: [
      { key: 'referencia', label: 'Referencia', dataType: 'text', required: true },
      { key: 'cliente', label: 'Cliente', dataType: 'text' },
      { key: 'nombre_proyecto', label: 'Proyecto', dataType: 'text', notes: 'Obra / fraccionamiento / orden a la que pertenece la propuesta' },
      { key: 'orden_compra', label: 'Orden de compra', dataType: 'text', notes: 'Orden de compra del cliente; la captura el ejecutivo y sale en el PDF' },
      { key: 'transporte', label: 'Transporte', dataType: 'text', notes: 'Lo captura el ejecutivo y sale en el PDF' },
      { key: 'origen_solicitud', label: 'Origen de solicitud', dataType: 'picklist', picklist: ['archivo', 'texto_pegado', 'imagen_pegada'] },
      { key: 'texto_original', label: 'Texto original', dataType: 'text' },
      { key: 'no_cliente', label: 'No. cliente', dataType: 'text', notes: 'Viene de Salesforce (noCliente)' },
      { key: 'grupo', label: 'Grupo', dataType: 'text', notes: 'Grupo de precios resuelto en el matching' },
      { key: 'status', label: 'Estatus', dataType: 'picklist', picklist: JOB_STATUS_VALUES, required: true },
      { key: 'total_lineas', label: 'Líneas', dataType: 'number', align: 'right' },
      { key: 'progreso', label: 'Progreso', dataType: 'number', align: 'right' },
      { key: 'precio_seleccionado', label: 'Precio seleccionado', dataType: 'picklist', picklist: ['grupo', 'lista'] },
      { key: 'owner_id', label: 'Propietario', dataType: 'user', sortable: false },
      { key: 'sf_opportunity_id', label: 'Oportunidad SF', dataType: 'text' },
      { key: 'sf_quote_id', label: 'Cotización SF', dataType: 'text' },
      { key: 'sf_sent_at', label: 'Enviada a SF', dataType: 'datetime' },
      { key: 'pdf_generado_at', label: 'PDF generado', dataType: 'datetime', notes: 'Primera vez que se generó el PDF. Con fecha, el cliente ya no se puede cambiar' },
      { key: 'jde_order_number', label: 'SQ JDE', dataType: 'text', notes: 'Número de la orden de venta creada en JD Edwards' },
      { key: 'jde_order_status', label: 'Estatus SQ JDE', dataType: 'picklist', picklist: ['enviando', 'enviado', 'error', 'incierto'] },
      { key: 'jde_order_sent_at', label: 'SQ creada', dataType: 'datetime' },
      ...AUDIT_FIELDS,
    ],
  },
  {
    id: 'grupos', label: 'Grupos', singular: 'grupo', table: 'grupo', pk: 'group_name', pkFields: ['group_name', 'no_cliente'], pkIsGenerated: false,
    readOnly: false, permObject: 'grupos',
    select: '*, creador:user_profiles!grupo_created_by_fkey(full_name, email), actualizador:user_profiles!grupo_updated_by_fkey(full_name, email)',
    searchFields: ['group_name', 'no_cliente'],
    systemViewId: 'b0000000-0000-0000-0000-000000000003',
    analisis: {
      fecha: 'updated_at',
      presets: [
        { nombre: 'Clientes por grupo', modo: 'campo', campoGrupo: 'group_name' },
        { nombre: 'Modificaciones por día', modo: 'fecha', campoFecha: 'updated_at', granularidad: 'day' },
        { nombre: 'Cargas por día', modo: 'fecha', campoFecha: 'loaded_at', granularidad: 'day' },
      ],
    },
    note: 'Relación cliente → grupo de precios. La carga externa escribe loaded_at; los cambios manuales pueden ser sobrescritos por una recarga.',
    fields: [
      { key: 'group_name', label: 'Grupo', dataType: 'text', required: true, editable: true, lookup: 'grupos', lookupAllowNew: true, notes: 'Elige un grupo existente; solo escribe uno nuevo si realmente no existe. Referenciado por precio_grupo.group_name' },
      { key: 'no_cliente', label: 'No. cliente', dataType: 'text', required: true, editable: true, notes: 'Junto con Grupo forma la llave del registro' },
      { key: 'loaded_at', label: 'Cargado', dataType: 'datetime', notes: 'Fecha de carga externa' },
      ...AUDIT_FIELDS,
    ],
  },
  {
    id: 'productos', label: 'Productos', singular: 'producto', table: 'products', pk: 'CodigoArt', pkIsGenerated: false,
    readOnly: true, permObject: null,
    select: 'CodigoArt,DescCortaArt,DescLargaArt,Marca,UMP,DeptoArt,CategoriaArt,SubCategoriaArt,CodBarras,GarantiaArt,PesoArt,Precio,created_at,updated_at,created_by,updated_by,creador:user_profiles!products_created_by_fkey(full_name, email),actualizador:user_profiles!products_updated_by_fkey(full_name, email)',
    searchFields: ['CodigoArt', 'DescCortaArt', 'DescLargaArt', 'Marca', 'CodBarras'],
    systemViewId: 'b0000000-0000-0000-0000-000000000004',
    analisis: {
      fecha: 'updated_at',
      presets: [
        { nombre: 'Por departamento', modo: 'campo', campoGrupo: 'DeptoArt' },
        { nombre: 'Por categoría', modo: 'campo', campoGrupo: 'CategoriaArt' },
        { nombre: 'Por marca', modo: 'campo', campoGrupo: 'Marca' },
        { nombre: 'Por unidad (UMP)', modo: 'campo', campoGrupo: 'UMP' },
        { nombre: 'Modificaciones por día', modo: 'fecha', campoFecha: 'updated_at', granularidad: 'day' },
        { nombre: 'Precio promedio por departamento', modo: 'campo', campoGrupo: 'DeptoArt', medida: { tipo: 'promedio', campo: 'Precio' } },
      ],
    },
    note: 'Catálogo maestro (solo lectura). Se carga por importación; no se edita desde la app.',
    fields: [
      { key: 'CodigoArt', label: 'Código', dataType: 'text', required: true },
      { key: 'DescCortaArt', label: 'Descripción corta', dataType: 'text' },
      { key: 'DescLargaArt', label: 'Descripción larga', dataType: 'text' },
      { key: 'Marca', label: 'Marca', dataType: 'text' },
      { key: 'UMP', label: 'UMP', dataType: 'text', suggestions: 'unidades_catalogo' },
      { key: 'DeptoArt', label: 'Departamento', dataType: 'text' },
      { key: 'CategoriaArt', label: 'Categoría', dataType: 'text' },
      { key: 'SubCategoriaArt', label: 'Subcategoría', dataType: 'text' },
      { key: 'CodBarras', label: 'Código de barras', dataType: 'text' },
      { key: 'GarantiaArt', label: 'Garantía', dataType: 'text' },
      { key: 'PesoArt', label: 'Peso', dataType: 'number', align: 'right' },
      { key: 'Precio', label: 'Precio lista', dataType: 'currency', align: 'right' },
      ...AUDIT_FIELDS,
    ],
  },
  {
    id: 'precio_grupo', label: 'Precio grupo', singular: 'precio', table: 'precio_grupo', pk: 'id', pkIsGenerated: true,
    readOnly: false, permObject: 'precio_grupo',
    select: '*, creador:user_profiles!precio_grupo_created_by_fkey(full_name, email), actualizador:user_profiles!precio_grupo_updated_by_fkey(full_name, email)',
    searchFields: ['group_name', 'codigo_art'],
    systemViewId: 'b0000000-0000-0000-0000-000000000005',
    analisis: {
      fecha: 'updated_at',
      presets: [
        { nombre: 'Activos e inactivos', modo: 'campo', campoGrupo: 'activo' },
        { nombre: 'Vistos en carga por día', modo: 'fecha', campoFecha: 'visto_at', granularidad: 'day' },
        { nombre: 'Modificaciones por día', modo: 'fecha', campoFecha: 'updated_at', granularidad: 'day' },
        { nombre: 'Modificaciones por mes', modo: 'fecha', campoFecha: 'updated_at', granularidad: 'month' },
        { nombre: 'Cargas por día', modo: 'fecha', campoFecha: 'loaded_at', granularidad: 'day' },
        { nombre: 'Precios por grupo', modo: 'campo', campoGrupo: 'group_name' },
        { nombre: 'Precio promedio por grupo', modo: 'campo', campoGrupo: 'group_name', medida: { tipo: 'promedio', campo: 'precio_art' } },
      ],
    },
    note: 'Precio por grupo y artículo. La carga externa escribe loaded_at; los cambios manuales pueden ser sobrescritos por una recarga.',
    fields: [
      { key: 'id', label: 'ID', dataType: 'number', align: 'right' },
      { key: 'group_name', label: 'Grupo', dataType: 'text', required: true, editable: true, lookup: 'grupos', lookupAllowNew: false, notes: 'Debe existir en Grupos' },
      { key: 'codigo_art', label: 'Código', dataType: 'text', required: true, editable: true, notes: 'Código del catálogo (products.CodigoArt)' },
      { key: 'no_corto_art', label: 'No. corto', dataType: 'number', editable: true, align: 'right' },
      { key: 'art_principal', label: 'Art. principal', dataType: 'number', editable: true, align: 'right' },
      { key: 'precio_art', label: 'Precio', dataType: 'currency', editable: true, align: 'right' },
      { key: 'precio_promo_art', label: 'Precio promo', dataType: 'currency', editable: true, align: 'right', notes: 'Si es > 0 tiene prioridad en el matching' },
      { key: 'loaded_at', label: 'Cargado', dataType: 'datetime', notes: 'Fecha de carga externa' },
      { key: 'activo', label: 'Activo', dataType: 'boolean', notes: 'Lo marca la carga. Sí = el precio llegó en la carga más reciente. No = dejó de llegar (al cotizar lleva el badge ESP)' },
      { key: 'visto_at', label: 'Visto en carga', dataType: 'datetime', notes: 'Última carga en la que llegó este precio' },
      ...AUDIT_FIELDS,
    ],
  },
  {
    id: 'lineas_no_cotizadas', label: 'L\u00edneas no cotizadas', singular: 'l\u00ednea', table: 'v_lineas_no_cotizadas',
    pk: 'id', pkIsGenerated: true, readOnly: true, permObject: 'cotizaciones', ownerField: 'owner_id',
    select: '*',
    searchFields: ['referencia', 'cliente', 'descripcion_original', 'codigo_original', 'candidato_codigo', 'motivo'],
    systemViewId: 'b0000000-0000-0000-0000-000000000007',
    analisis: {
      fecha: 'fecha_cotizacion',
      presets: [
        { nombre: 'Importe no cotizado por mes', modo: 'fecha', campoFecha: 'fecha_cotizacion', granularidad: 'month', medida: { tipo: 'suma', campo: 'importe_estimado' } },
        { nombre: 'Por motivo', modo: 'campo', campoGrupo: 'motivo' },
        { nombre: 'Por tipo', modo: 'campo', campoGrupo: 'tipo' },
        { nombre: 'Importe por cliente', modo: 'campo', campoGrupo: 'cliente', medida: { tipo: 'suma', campo: 'importe_estimado' } },
        { nombre: 'Por ejecutivo', modo: 'campo', campoGrupo: 'ejecutivo' },
      ],
    },
    note: 'L\u00edneas eliminadas por el ejecutivo y l\u00edneas sin coincidencia. Incluye el producto que sugiri\u00f3 la IA y el importe estimado.',
    fields: [
      { key: 'referencia', label: 'Referencia', dataType: 'text' },
      { key: 'cliente', label: 'Cliente', dataType: 'text' },
      { key: 'no_cliente', label: 'No. cliente', dataType: 'text' },
      { key: 'nombre_proyecto', label: 'Proyecto', dataType: 'text' },
      { key: 'ejecutivo', label: 'Ejecutivo', dataType: 'text' },
      { key: 'tipo', label: 'Tipo', dataType: 'picklist', picklist: ['Eliminada por el usuario', 'Sin coincidencia'] },
      { key: 'renglon', label: 'Rengl\u00f3n', dataType: 'number', align: 'right' },
      { key: 'codigo_original', label: 'C\u00f3digo cliente', dataType: 'text' },
      { key: 'descripcion_original', label: 'Solicitud original', dataType: 'text' },
      { key: 'cantidad', label: 'Cantidad', dataType: 'number', align: 'right' },
      { key: 'unidad_original', label: 'Unidad', dataType: 'text' },
      { key: 'candidato_codigo', label: 'Candidato IA', dataType: 'text' },
      { key: 'candidato_descripcion', label: 'Descripci\u00f3n candidato', dataType: 'text' },
      { key: 'candidato_confianza', label: 'Confianza IA', dataType: 'number', align: 'right' },
      { key: 'candidato_precio', label: 'Precio candidato', dataType: 'currency', align: 'right' },
      { key: 'motivo', label: 'Motivo', dataType: 'text' },
      { key: 'comentario_eliminacion', label: 'Comentario', dataType: 'text' },
      { key: 'pendiente_clasificar', label: 'Sin clasificar', dataType: 'boolean' },
      { key: 'eliminada_por', label: 'Eliminada por', dataType: 'text' },
      { key: 'eliminada_at', label: 'Eliminada', dataType: 'datetime' },
      { key: 'importe_estimado', label: 'Importe estimado', dataType: 'currency', align: 'right' },
      { key: 'estatus_cotizacion', label: 'Estatus cotizaci\u00f3n', dataType: 'picklist', picklist: JOB_STATUS_VALUES },
      { key: 'fecha_cotizacion', label: 'Fecha', dataType: 'datetime' },
    ],
  },
  {
    id: 'aprendizaje', label: 'Aprendizaje', singular: 'correcci\u00f3n', table: 'match_correcciones',
    pk: 'id', pkIsGenerated: true, readOnly: false, permObject: 'aprendizaje', allowCreate: false,
    select: '*, usuario:user_profiles!match_correcciones_usuario_id_fkey(full_name, email), revisor:user_profiles!match_correcciones_revisado_por_fkey(full_name, email), creador:user_profiles!match_correcciones_created_by_fkey(full_name, email), actualizador:user_profiles!match_correcciones_updated_by_fkey(full_name, email)',
    searchFields: ['texto_original', 'codigo_cliente', 'ia_producto_codigo', 'producto_elegido_codigo', 'cliente', 'referencia'],
    systemViewId: 'b0000000-0000-0000-0000-000000000009',
    analisis: {
      fecha: 'created_at',
      presets: [
        { nombre: 'Correcciones por semana', modo: 'fecha', campoFecha: 'created_at', granularidad: 'week' },
        { nombre: 'Por resultado', modo: 'campo', campoGrupo: 'resultado' },
        { nombre: 'Por ejecutivo', modo: 'campo', campoGrupo: 'usuario_id' },
        { nombre: 'Activas vs. revocadas', modo: 'campo', campoGrupo: 'activo' },
      ],
    },
    note: 'Lo que el ejecutivo confirm\u00f3, sustituy\u00f3 o rechaz\u00f3 frente a la IA. Se captura solo; aqu\u00ed \u00fanicamente se revoca (Activo = No) o se anota. Despu\u00e9s de revocar, el matching lo toma en m\u00e1ximo 10 minutos.',
    fields: [
      { key: 'texto_original', label: 'Texto del cliente', dataType: 'text' },
      { key: 'codigo_cliente', label: 'C\u00f3digo cliente', dataType: 'text' },
      { key: 'ia_producto_codigo', label: 'Sugerido IA', dataType: 'text' },
      { key: 'ia_producto_descripcion', label: 'Descripci\u00f3n sugerida', dataType: 'text' },
      { key: 'ia_confianza', label: 'Confianza IA', dataType: 'number', align: 'right' },
      { key: 'ia_metodo', label: 'M\u00e9todo IA', dataType: 'text' },
      { key: 'producto_elegido_codigo', label: 'Elegido', dataType: 'text' },
      { key: 'producto_elegido_descripcion', label: 'Descripci\u00f3n elegida', dataType: 'text' },
      { key: 'resultado', label: 'Resultado', dataType: 'picklist', picklist: ['confirmado', 'sustituido', 'rechazado'] },
      { key: 'cliente', label: 'Cliente', dataType: 'text' },
      { key: 'no_cliente', label: 'No. cliente', dataType: 'text' },
      { key: 'referencia', label: 'Referencia', dataType: 'text' },
      { key: 'usuario_id', label: 'Ejecutivo', dataType: 'user', sortable: false, embed: 'usuario' },
      { key: 'activo', label: 'Activo', dataType: 'boolean', editable: true, notes: 'No = el matching deja de usar esta correcci\u00f3n' },
      { key: 'nota_revision', label: 'Nota de revisi\u00f3n', dataType: 'text', editable: true },
      { key: 'revisado_por', label: 'Revisado por', dataType: 'user', sortable: false, embed: 'revisor' },
      { key: 'revisado_at', label: 'Revisado', dataType: 'datetime' },
      ...AUDIT_FIELDS,
    ],
  },
  {
    id: 'unidades_equivalentes', label: 'Unidades equivalentes', singular: 'equivalencia', table: 'unidades_equivalentes',
    pk: 'id', pkIsGenerated: true, readOnly: false, permObject: 'unidades',
    select: '*, creador:user_profiles!unidades_equivalentes_created_by_fkey(full_name, email), actualizador:user_profiles!unidades_equivalentes_updated_by_fkey(full_name, email)',
    searchFields: ['unidad_cliente', 'unidad_catalogo', 'notas'],
    systemViewId: 'b0000000-0000-0000-0000-000000000012',
    analisis: {
      fecha: 'created_at',
      presets: [
        { nombre: 'Por unidad del catálogo', modo: 'campo', campoGrupo: 'unidad_catalogo' },
        { nombre: 'Altas por mes', modo: 'fecha', campoFecha: 'created_at', granularidad: 'month' },
      ],
    },
    note: 'Cómo escriben los clientes una unidad y a qué unidad reconocida equivale. Se llena sola con lo que eligen los ejecutivos al revisar una solicitud y con lo que interpreta la IA cuando la cotización se valida. Los cambios hechos aquí los toma el matching en máximo 10 minutos.',
    fields: [
      { key: 'unidad_cliente', label: 'Unidad del cliente', dataType: 'text', required: true, editable: true, notes: 'Tal como la escribe el cliente (se guarda en may\u00fasculas)' },
      { key: 'unidad_catalogo', label: 'Unidad reconocida', dataType: 'text', required: true, editable: true, suggestions: 'unidades_catalogo', notes: 'Código de Unidades de medida (clase unidad o familia)' },
      { key: 'activo', label: 'Activo', dataType: 'boolean', editable: true },
      { key: 'notas', label: 'Notas', dataType: 'text', editable: true },
      ...AUDIT_FIELDS,
    ],
  },
  {
    id: 'unidades_sin_traduccion', label: 'Unidades sin traducci\u00f3n', singular: 'unidad', table: 'v_unidades_sin_traduccion',
    pk: 'unidad_cliente', pkIsGenerated: false, readOnly: true, permObject: 'cotizaciones',
    select: '*',
    searchFields: ['unidad_cliente', 'unidades_catalogo', 'ejemplo'],
    systemViewId: 'b0000000-0000-0000-0000-000000000013',
    analisis: {
      fecha: 'ultima_vez',
      presets: [
        { nombre: 'Líneas por unidad del catálogo', modo: 'campo', campoGrupo: 'unidades_catalogo', medida: { tipo: 'suma', campo: 'lineas' } },
        { nombre: 'Por semana (última vez)', modo: 'fecha', campoFecha: 'ultima_vez', granularidad: 'week' },
      ],
    },
    note: 'Unidades que escribieron los clientes y no se pudieron traducir a la del producto. Si una es equivalente, agr\u00e9gala en Unidades equivalentes.',
    fields: [
      { key: 'unidad_cliente', label: 'Unidad del cliente', dataType: 'text' },
      { key: 'unidades_catalogo', label: 'Unidad del cat\u00e1logo', dataType: 'text' },
      { key: 'lineas', label: 'L\u00edneas', dataType: 'number', align: 'right' },
      { key: 'cotizaciones', label: 'Cotizaciones', dataType: 'number', align: 'right' },
      { key: 'ejemplo', label: 'Ejemplo', dataType: 'text' },
      { key: 'ya_tiene_traduccion', label: 'Ya tiene traducci\u00f3n', dataType: 'boolean' },
      { key: 'ultima_vez', label: '\u00daltima vez', dataType: 'datetime' },
    ],
  },
  {
    id: 'clientes', label: 'Clientes', singular: 'cliente', table: 'clientes', pk: 'sf_id', pkIsGenerated: false,
    readOnly: true, permObject: null,
    select: 'sf_id, nombre, no_cliente, rfc, telefono, calle, ciudad, estado, codigo_postal, pais, contacto_nombre, contacto_correo, sf_owner_id, created_at, updated_at, consultado_at',
    searchFields: ['nombre', 'no_cliente', 'rfc', 'ciudad', 'contacto_nombre'],
    systemViewId: 'b0000000-0000-0000-0000-0000000c1101',
    analisis: {
      fecha: 'created_at',
      presets: [
        { nombre: 'Clientes por estado', modo: 'campo', campoGrupo: 'estado' },
        { nombre: 'Clientes por ciudad', modo: 'campo', campoGrupo: 'ciudad' },
        { nombre: 'Clientes nuevos por mes', modo: 'fecha', campoFecha: 'created_at', granularidad: 'month' },
      ],
    },
    note: 'Cuentas de Salesforce que han llegado por la búsqueda de clientes. Cada usuario ve las que Salesforce le ha regresado a él. Se actualizan solas en cada búsqueda.',
    fields: [
      { key: 'nombre', label: 'Cliente', dataType: 'text' },
      { key: 'no_cliente', label: 'No. cliente', dataType: 'text' },
      { key: 'rfc', label: 'RFC', dataType: 'text' },
      { key: 'telefono', label: 'Teléfono', dataType: 'text' },
      { key: 'calle', label: 'Calle', dataType: 'text' },
      { key: 'ciudad', label: 'Ciudad', dataType: 'text' },
      { key: 'estado', label: 'Estado', dataType: 'text' },
      { key: 'codigo_postal', label: 'Código postal', dataType: 'text' },
      { key: 'pais', label: 'País', dataType: 'text' },
      { key: 'contacto_nombre', label: 'Contacto', dataType: 'text' },
      { key: 'contacto_correo', label: 'Correo del contacto', dataType: 'text' },
      { key: 'sf_id', label: 'Id de Salesforce', dataType: 'text' },
      { key: 'sf_owner_id', label: 'Propietario en Salesforce (Id)', dataType: 'text' },
      { key: 'created_at', label: 'Fecha de alta', dataType: 'datetime', notes: 'Primera vez que llegó de Salesforce' },
      { key: 'updated_at', label: 'Última modificación', dataType: 'datetime', notes: 'Última vez que cambió algún dato' },
      { key: 'consultado_at', label: 'Última consulta', dataType: 'datetime', notes: 'Última vez que Salesforce la regresó' },
    ],
  },
  {
    id: 'sf_envios', label: 'Monitor Salesforce', singular: 'envío', table: 'sf_envios_log', pk: 'id', pkIsGenerated: true,
    readOnly: true, permObject: null, adminOnly: true,
    select: '*, usuario:user_profiles!sf_envios_log_usuario_id_fkey(full_name, email), usuario_real:user_profiles!sf_envios_log_usuario_real_id_fkey(full_name, email)',
    searchFields: ['referencia', 'cliente', 'no_cliente', 'nombre_proyecto', 'usuario_email', 'sf_opportunity_id', 'sf_quote_id', 'mensaje'],
    systemViewId: 'b0000000-0000-0000-0000-000000005f01',
    analisis: {
      fecha: 'created_at',
      presets: [
        { nombre: 'Envíos por día', modo: 'fecha', campoFecha: 'created_at', granularidad: 'day' },
        { nombre: 'Envíos por semana', modo: 'fecha', campoFecha: 'created_at', granularidad: 'week' },
        { nombre: 'Por resultado', modo: 'campo', campoGrupo: 'resultado' },
        { nombre: 'Errores por fase', modo: 'campo', campoGrupo: 'fase' },
        { nombre: 'Por origen (automático / manual)', modo: 'campo', campoGrupo: 'origen' },
        { nombre: 'Por usuario', modo: 'campo', campoGrupo: 'usuario_id' },
        { nombre: 'Monto enviado por mes', modo: 'fecha', campoFecha: 'created_at', granularidad: 'month', medida: { tipo: 'suma', campo: 'total' } },
        { nombre: 'Duración promedio (ms) por día', modo: 'fecha', campoFecha: 'created_at', granularidad: 'day', medida: { tipo: 'promedio', campo: 'duracion_ms' } },
      ],
    },
    note: 'Cada intento de envío de QuoteAI a Salesforce (automático al validar o manual). Se registra solo; aquí únicamente se consulta.',
    fields: [
      { key: 'created_at', label: 'Fecha y hora', dataType: 'datetime' },
      { key: 'resultado', label: 'Resultado', dataType: 'picklist', picklist: ['exito', 'exito_con_aviso', 'error'], notes: 'exito_con_aviso = la oportunidad se creó pero el PDF no se adjuntó' },
      { key: 'origen', label: 'Origen', dataType: 'picklist', picklist: ['automatico', 'manual'], notes: 'automatico = al dar "Validado por el usuario"; manual = botón' },
      { key: 'operacion', label: 'Operación', dataType: 'picklist', picklist: ['crear', 'actualizar'] },
      { key: 'fase', label: 'Fase', dataType: 'picklist', picklist: ['productos', 'oportunidad', 'pdf'], notes: 'Paso donde terminó o falló la cadena' },
      { key: 'referencia', label: 'Referencia', dataType: 'text' },
      { key: 'nombre_proyecto', label: 'Proyecto', dataType: 'text' },
      { key: 'cliente', label: 'Cliente', dataType: 'text' },
      { key: 'no_cliente', label: 'No. cliente', dataType: 'text' },
      { key: 'sf_account_id', label: 'Id de cuenta SF', dataType: 'text' },
      { key: 'usuario_id', label: 'Usuario', dataType: 'user', sortable: false, embed: 'usuario' },
      { key: 'usuario_email', label: 'Correo del usuario', dataType: 'text' },
      { key: 'usuario_real_id', label: 'Operó realmente (Vista como)', dataType: 'user', sortable: false, embed: 'usuario_real', notes: 'Solo cuando un administrador usó "Vista como"' },
      { key: 'lineas', label: 'Artículos', dataType: 'number', align: 'right' },
      { key: 'total', label: 'Total', dataType: 'currency', align: 'right' },
      { key: 'productos_nuevos', label: 'Productos nuevos creados', dataType: 'number', align: 'right' },
      { key: 'intentos', label: 'Intentos', dataType: 'number', align: 'right' },
      { key: 'http_status', label: 'HTTP', dataType: 'number', align: 'right' },
      { key: 'mensaje', label: 'Respuesta de Salesforce', dataType: 'text' },
      { key: 'sf_opportunity_id', label: 'Opportunity ID', dataType: 'text' },
      { key: 'sf_quote_id', label: 'Quote ID', dataType: 'text' },
      { key: 'pdf_adjuntado', label: 'PDF adjuntado', dataType: 'boolean' },
      { key: 'duracion_ms', label: 'Duración (ms)', dataType: 'number', align: 'right' },
      { key: 'respuesta_texto', label: 'Respuesta completa (JSON)', dataType: 'text', notes: 'Lo que regresó Railway/Salesforce, recortado a 4,000 caracteres' },
    ],
  },
  {
    id: 'jde_envios', label: 'Monitor JD Edwards', singular: 'envío', table: 'jde_envios_log', pk: 'id', pkIsGenerated: true,
    readOnly: true, permObject: null, adminOnly: true,
    select: '*, usuario:user_profiles!jde_envios_log_usuario_id_fkey(full_name, email)',
    searchFields: ['referencia', 'cliente', 'no_cliente', 'nombre_proyecto', 'usuario_email', 'jde_order_number', 'estado', 'mensaje'],
    systemViewId: 'b0000000-0000-0000-0000-000000005f11',
    analisis: {
      fecha: 'created_at',
      presets: [
        { nombre: 'Envíos por día', modo: 'fecha', campoFecha: 'created_at', granularidad: 'day' },
        { nombre: 'Envíos por semana', modo: 'fecha', campoFecha: 'created_at', granularidad: 'week' },
        { nombre: 'Por resultado', modo: 'campo', campoGrupo: 'resultado' },
        { nombre: 'Por acción', modo: 'campo', campoGrupo: 'accion' },
        { nombre: 'Rechazos y errores por estado', modo: 'campo', campoGrupo: 'estado' },
        { nombre: 'Por usuario', modo: 'campo', campoGrupo: 'usuario_id' },
        { nombre: 'Monto enviado por mes', modo: 'fecha', campoFecha: 'created_at', granularidad: 'month', medida: { tipo: 'suma', campo: 'total' } },
      ],
    },
    note: 'Cada llamada de QuoteAI a JD Edwards: SQ creadas, revisiones rechazadas y correos a Compras. Lo registra Railway; aquí únicamente se consulta.',
    fields: [
      { key: 'created_at', label: 'Fecha y hora', dataType: 'datetime' },
      { key: 'accion', label: 'Acción', dataType: 'picklist', picklist: ['crear_sq', 'revision', 'correo_compras'], notes: 'revision = revisión previa a la SQ que fue rechazada' },
      { key: 'resultado', label: 'Resultado', dataType: 'picklist', picklist: ['exito', 'rechazo', 'error', 'incierto'], notes: 'rechazo = QuoteAI no envió nada; error = JD Edwards (o el correo) lo rechazó; incierto = no se sabe si la SQ se creó' },
      { key: 'estado', label: 'Estado del servicio', dataType: 'text', notes: 'enviado, validacion, requisitos, productos_pendientes, salesforce, configuracion…' },
      { key: 'ambiente', label: 'Ambiente', dataType: 'picklist', picklist: ['mock', 'pruebas', 'produccion'] },
      { key: 'referencia', label: 'Referencia', dataType: 'text' },
      { key: 'nombre_proyecto', label: 'Proyecto', dataType: 'text' },
      { key: 'cliente', label: 'Cliente', dataType: 'text' },
      { key: 'no_cliente', label: 'No. cliente', dataType: 'text' },
      { key: 'usuario_id', label: 'Usuario', dataType: 'user', sortable: false, embed: 'usuario' },
      { key: 'usuario_email', label: 'Correo del usuario', dataType: 'text' },
      { key: 'jde_order_number', label: 'SQ JDE', dataType: 'text' },
      { key: 'jde_order_type', label: 'Tipo de orden', dataType: 'text' },
      { key: 'orden_anterior', label: 'SQ anterior', dataType: 'text' },
      { key: 'partidas', label: 'Partidas', dataType: 'number', align: 'right' },
      { key: 'total', label: 'Total', dataType: 'currency', align: 'right' },
      { key: 'http_status', label: 'HTTP', dataType: 'number', align: 'right' },
      { key: 'duracion_ms', label: 'Duración (ms)', dataType: 'number', align: 'right' },
      { key: 'mensaje', label: 'Respuesta', dataType: 'text' },
      { key: 'respuesta_texto', label: 'Respuesta completa (JSON)', dataType: 'text', notes: 'Recortado a 4,000 caracteres. El JSON completo se ve en la pestaña Bitácora de la cotización.' },
    ],
  },
  {
    id: 'conversion_um', label: 'Conversiones UM', singular: 'conversión', table: 'conversion_um',
    pk: 'no_corto_art', pkFields: ['no_corto_art', 'um1', 'um2'], pkIsGenerated: false,
    readOnly: true, permObject: null, adminOnly: true,
    select: '*',
    searchFields: ['um1', 'desc1', 'um2', 'desc2'],
    systemViewId: 'b0000000-0000-0000-0000-00000000c001',
    analisis: {
      fecha: 'updated_at',
      presets: [
        { nombre: 'Por unidad 1', modo: 'campo', campoGrupo: 'um1' },
        { nombre: 'Por unidad 2', modo: 'campo', campoGrupo: 'um2' },
        { nombre: 'Actualizaciones por día', modo: 'fecha', campoFecha: 'updated_at', granularidad: 'day' },
      ],
    },
    note: 'Conversiones de unidad de medida por artículo; llegan de JDE con la carga externa. Se lee: 1 Unidad 1 = Factor × Unidad 2. Cuando el cliente pide un producto en una unidad distinta a la del catálogo y existe la conversión, la cotización se convierte sola (siempre hacia arriba) y la línea queda por revisar.',
    fields: [
      { key: 'no_corto_art', label: 'No. corto', dataType: 'number', align: 'right', notes: 'Número corto del artículo en JDE (se liga al código por Precio grupo)' },
      { key: 'um1', label: 'Unidad 1', dataType: 'text' },
      { key: 'desc1', label: 'Descripción 1', dataType: 'text' },
      { key: 'conv', label: 'Factor', dataType: 'number', align: 'right', notes: '1 Unidad 1 = Factor × Unidad 2' },
      { key: 'um2', label: 'Unidad 2', dataType: 'text' },
      { key: 'desc2', label: 'Descripción 2', dataType: 'text' },
      { key: 'created_at', label: 'Creado', dataType: 'datetime' },
      { key: 'updated_at', label: 'Actualizado', dataType: 'datetime' },
    ],
  },
  {
    id: 'unidades_medida', label: 'Unidades de medida', singular: 'unidad', table: 'unidades_medida',
    pk: 'codigo', pkIsGenerated: false, readOnly: false, allowCreate: false, allowDelete: false, permObject: 'unidades', adminOnly: true,
    select: '*, creador:user_profiles!unidades_medida_created_by_fkey(full_name, email), actualizador:user_profiles!unidades_medida_updated_by_fkey(full_name, email)',
    searchFields: ['codigo', 'descripcion', 'familia', 'notas'],
    systemViewId: 'b0000000-0000-0000-0000-00000000c002',
    analisis: {
      fecha: 'created_at',
      presets: [
        { nombre: 'Por clase', modo: 'campo', campoGrupo: 'clase' },
        { nombre: 'Por familia', modo: 'campo', campoGrupo: 'familia' },
        { nombre: 'Activas e inactivas', modo: 'campo', campoGrupo: 'activo' },
      ],
    },
    note: 'Unidades que QuoteAI reconoce en las solicitudes. La lista proviene de JD Edwards (catálogo de productos y conversiones): aquí no se crean ni se eliminan unidades; solo se activan o desactivan y se edita su descripción. Clase "unidad" y "familia" aparecen en la lista de selección del ejecutivo y son las únicas que la IA puede elegir. Clase "empaque" son códigos exactos de JDE (R1, K1…): los resuelve la conversión según el producto.',
    fields: [
      { key: 'codigo', label: 'Código', dataType: 'text', notes: 'Código de JD Edwards; no se puede cambiar' },
      { key: 'descripcion', label: 'Descripción', dataType: 'text', required: true, editable: true, notes: 'Es lo que ve el ejecutivo en la lista de selección' },
      { key: 'clase', label: 'Clase', dataType: 'picklist', picklist: ['unidad', 'familia', 'empaque'], notes: 'No se puede cambiar desde la aplicación' },
      { key: 'familia', label: 'Familia', dataType: 'text', notes: 'Familia de empaque a la que pertenece el código; no se puede cambiar desde la aplicación' },
      { key: 'activo', label: 'Activo', dataType: 'boolean', editable: true, notes: 'No = deja de reconocerse y de aparecer en la lista. Solo se puede activar una unidad que exista en JD Edwards' },
      { key: 'orden', label: 'Orden', dataType: 'number', editable: true, align: 'right', notes: 'Orden en la lista de selección (menor primero)' },
      { key: 'notas', label: 'Notas', dataType: 'text', editable: true },
      ...AUDIT_FIELDS,
    ],
  },
];

export function adminObjectFor(id: string): AdminObjectDef | undefined {
  return ADMIN_OBJECTS.find(o => o.id === id);
}

export function fieldMap(def: AdminObjectDef): Map<string, ObjectFieldDef> {
  return new Map(def.fields.map(f => [f.key, f]));
}

export function pkFieldsOf(def: AdminObjectDef): string[] {
  return def.pkFields && def.pkFields.length > 0 ? def.pkFields : [def.pk];
}

export function rowKey(def: AdminObjectDef, row: Record<string, unknown>): string {
  return pkFieldsOf(def).map(k => String(row[k] ?? '')).join('||');
}

export function pkMatch(def: AdminObjectDef, row: Record<string, unknown>): Record<string, string | number> {
  const out: Record<string, string | number> = {};
  for (const k of pkFieldsOf(def)) out[k] = row[k] as string | number;
  return out;
}

export function isPkField(def: AdminObjectDef, key: string): boolean {
  return pkFieldsOf(def).includes(key);
}

export function formatCell(field: ObjectFieldDef, value: unknown, row?: Record<string, unknown>): string {
  if (field.dataType === 'user') {
    const key = field.embed || 'owner';
    const u = row?.[key] as { full_name?: string | null; email?: string } | null | undefined;
    return u?.full_name || u?.email || (value ? String(value) : '—');
  }
  if (value === null || value === undefined || value === '') return '—';
  switch (field.dataType) {
    case 'currency': {
      const n = typeof value === 'number' ? value : parseFloat(String(value));
      return isNaN(n) ? String(value) : n.toLocaleString('es-MX', { style: 'currency', currency: 'MXN' });
    }
    case 'number': {
      const n = typeof value === 'number' ? value : parseFloat(String(value));
      return isNaN(n) ? String(value) : n.toLocaleString('es-MX');
    }
    case 'date':
      return new Date(String(value)).toLocaleDateString('es-MX', { day: '2-digit', month: 'short', year: 'numeric' });
    case 'datetime':
      return new Date(String(value)).toLocaleString('es-MX', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    case 'boolean':
      return value ? 'Sí' : 'No';
    default:
      return String(value);
  }
}
