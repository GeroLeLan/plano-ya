// Qué necesita la pantalla de medición de la sesión AR (T2.1).
//
// El contrato `ArSession` alcanza para medir. Los extras de WebXrArSession
// (anclas, líneas, etiqueta de la retícula, imán) son opcionales: con la
// sesión real se usan, con la simulada no. Así no hace falta cambiar el
// contrato ni la FakeArSession (design.md: "decidir en T2.1 si suben al
// contrato"; por ahora no hace falta).
import type { ArSession, Punto3 } from '../../ar/ArSession';
import { cuadrosDeEsquinas, FakeArSession } from '../../ar/fake';
import type { PuntoAnclado } from '../../ar/webxr/anclas';
import type { EstadoTrabajo, SuperficieTrabajo } from '../../ar/webxr/plano-virtual';
import type { Vector3 } from '../../ar/webxr/superficie';

export interface EstadoEtiqueta {
  centro: { x: number; y: number } | null;
  radio: number;
  diametro: number;
  distancia: number;
  esquina: boolean;
}

export interface SesionMedicion extends ArSession {
  marcarAnclado?(): PuntoAnclado | null;
  mostrarLineas?(lineas: ReadonlyArray<readonly Punto3[]>): void;
  mostrarLineaEnVivo?(desde: Punto3 | null): void;
  estadoReticula?(): EstadoEtiqueta | null;
  onReinicio?(cb: () => void): void;
  imanEsquinas?(si: boolean): void;
  imanEsquinasActivo?(): boolean;
  /** Piso, techo o pared con plano virtual (T1.12, R1.9). */
  superficieTrabajo?(s: SuperficieTrabajo): void;
  altoTecho?(m: number | null): void;
  estadoTrabajo?(): EstadoTrabajo | null;
}

/** Una marca tomada: dónde está ahora y la normal de su superficie. */
export interface Marca {
  posicion(): Punto3;
  normal(): Vector3 | null;
  /** Borra el ancla, si había. */
  liberar(): void;
}

/** Marca con ancla si la sesión puede (R1.6); si no, un punto fijo. */
export function tomarMarca(sesion: SesionMedicion): Marca | null {
  if (sesion.marcarAnclado) return sesion.marcarAnclado();
  const p = sesion.marcarPunto();
  if (!p) return null;
  return { posicion: () => p, normal: () => ({ x: 0, y: 1, z: 0 }), liberar: () => undefined };
}

/** Contornos de la medición simulada (metros, en el piso). */
export const FORMAS_SIMULADAS: ReadonlyArray<ReadonlyArray<readonly [number, number]>> = [
  [
    [0, 0],
    [4.02, 0.03],
    [4, 3.01],
    [-0.02, 2.98],
  ],
  [
    [0, 0],
    [3, 0],
    [3, 2],
    [1.5, 2],
    [1.5, 3.5],
    [0, 3.5],
  ],
  [
    [0, 0],
    [1.2, 0],
    [1.2, 0.7],
    [0, 0.7],
  ],
];

/**
 * Sesión simulada para probar el recorrido en la compu (`?simulado` en la URL):
 * cada "Marcar" devuelve la próxima esquina de una forma fija y la última vuelve
 * a la primera, así el contorno se cierra solo. Usa la FakeArSession de T1.3.
 */
export function sesionSimulada(forma: ReadonlyArray<readonly [number, number]>): SesionMedicion {
  const cuadros = cuadrosDeEsquinas([...forma, forma[0]]);
  let fake = new FakeArSession({ cuadros });
  return {
    soportado: () => fake.soportado(),
    async iniciar(overlay) {
      fake = new FakeArSession({ cuadros });
      await fake.iniciar(overlay);
      fake.avanzar();
    },
    onReticula: (cb) => fake.onReticula(cb),
    marcarPunto() {
      const p = fake.marcarPunto();
      fake.avanzar();
      return p;
    },
    alturaPiso: () => fake.alturaPiso(),
    terminar: () => fake.terminar(),
  };
}
