// Contratos del modelo (T0.2). Todos los módulos dependen de esto:
// no se cambia sin pasar por el orquestador y Rori (CLAUDE.md, regla 3).
// Unidades: metros y radianes.

/** Punto en el plano del piso, en metros. */
export interface Punto2 {
  x: number;
  y: number;
}

/**
 * Corrección manual de un lado medido con cinta métrica (R3.2).
 * `lado` es el índice del lado que va de esquinas[lado] a esquinas[(lado + 1) % n].
 */
export interface Correccion {
  lado: number;
  largoMedido: number;
  largoCorregido: number;
}

/** Posición del ambiente dentro del plano general del proyecto (R2.2). */
export interface Ubicacion {
  x: number;
  y: number;
  rotacion: number;
}

/** Un ambiente medido: un polígono en el piso más su alto (R1.3, R3.1). */
export interface Ambiente {
  id: string;
  nombre: string;
  /** Esquinas en orden, en coordenadas locales del ambiente. Polígono cerrado implícito. */
  esquinas: Punto2[];
  alto: number;
  correcciones: Correccion[];
  ubicacion: Ubicacion;
}

/** Un departamento o proyecto con varios ambientes (R2.1). Se guarda como JSON versionado (R4.1). */
export interface Proyecto {
  id: string;
  nombre: string;
  version: 1;
  ambientes: Ambiente[];
}
