// Contrato de la sesión de realidad aumentada (T0.2).
// Es lo único que conoce WebXR; el resto de la app solo ve esta interfaz,
// así se puede testear todo sin celular con src/ar/fake/ (CLAUDE.md, regla 6).

/** Punto en el espacio AR, en metros. */
export interface Punto3 {
  x: number;
  y: number;
  z: number;
}

/** Calidad del seguimiento, para avisar al usuario (R1.4). */
export type CalidadSeguimiento = 'buena' | 'mala';

export interface ArSession {
  /** Si el navegador soporta WebXR immersive-ar con hit-test (R4.4). */
  soportado(): Promise<boolean>;
  /** Abre la cámara en modo AR y usa `overlay` como interfaz encima (R1.1). */
  iniciar(overlay: HTMLElement): Promise<void>;
  /** Se llama en cada cuadro con el punto apuntado (o null si no hay superficie) (R1.2). */
  onReticula(cb: (punto: Punto3 | null, calidad: CalidadSeguimiento) => void): void;
  /** Devuelve el punto apuntado ahora, o null si no hay. */
  marcarPunto(): Punto3 | null;
  /** Altura (y) del piso detectado, o null si todavía no se detectó. */
  alturaPiso(): number | null;
  terminar(): Promise<void>;
}
