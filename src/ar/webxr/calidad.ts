// Calidad del seguimiento para avisar al usuario (R1.4).
// WebXR no informa la luz ni la cobertura directamente; lo que sí vemos es:
// si hay superficie apuntada, si la posición es estimada (seguimiento perdido),
// qué tan rápido se mueve el celular y desde qué distancia y ángulo se apunta. Con eso decidimos 'buena' o 'mala'.
import type { CalidadSeguimiento, Punto3 } from '../ArSession';

/** Más rápido que esto (m/s) el seguimiento de ARCore empieza a derivar. */
export const VELOCIDAD_MAXIMA = 0.8;
/** Giro máximo (rad/s), unos 115°/s. */
export const GIRO_MAXIMO = 2;
/** Más lejos que esto (m) el hit-test pierde precisión. */
export const DISTANCIA_MAXIMA = 4;
/**
 * Coseno mínimo entre el rayo y la normal de la superficie (unos 70°).
 * Apuntar muy de costado (rasante) hace que un error chico de ángulo se vuelva
 * un error grande de posición sobre el piso.
 */
export const INCIDENCIA_MINIMA = Math.cos((70 * Math.PI) / 180);

export interface Cuaternion {
  x: number;
  y: number;
  z: number;
  w: number;
}

export interface MuestraSeguimiento {
  /** Hay una superficie bajo la retícula. */
  hayImpacto: boolean;
  /** El navegador perdió el seguimiento y estima la posición. */
  posicionEmulada: boolean;
  /** Posición y orientación del celular. */
  posicion: Punto3;
  orientacion: Cuaternion;
  /** Tiempo del cuadro en milisegundos. */
  tiempoMs: number;
  /** Distancia del celu a la superficie apuntada (m), si hay impacto. */
  distanciaImpacto?: number;
  /** |coseno| entre el rayo y la normal de la superficie (1 = de frente), si hay impacto. */
  incidencia?: number;
}

/** Ángulo (rad) entre dos orientaciones. */
export function anguloEntre(a: Cuaternion, b: Cuaternion): number {
  const punto = Math.abs(a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w);
  return 2 * Math.acos(Math.min(1, punto));
}

export class EvaluadorCalidad {
  private anterior: MuestraSeguimiento | null = null;
  // Velocidades suavizadas para que un cuadro con ruido no haga parpadear el aviso.
  private velocidad = 0;
  private giro = 0;

  constructor(private readonly suavizado = 0.3) {}

  evaluar(m: MuestraSeguimiento): CalidadSeguimiento {
    const prev = this.anterior;
    this.anterior = m;
    if (prev) {
      const dt = (m.tiempoMs - prev.tiempoMs) / 1000;
      if (dt > 0) {
        const dx = m.posicion.x - prev.posicion.x;
        const dy = m.posicion.y - prev.posicion.y;
        const dz = m.posicion.z - prev.posicion.z;
        const v = Math.hypot(dx, dy, dz) / dt;
        const w = anguloEntre(m.orientacion, prev.orientacion) / dt;
        this.velocidad += this.suavizado * (v - this.velocidad);
        this.giro += this.suavizado * (w - this.giro);
      }
    }
    if (!m.hayImpacto || m.posicionEmulada) return 'mala';
    if (m.distanciaImpacto !== undefined && m.distanciaImpacto > DISTANCIA_MAXIMA) return 'mala';
    if (m.incidencia !== undefined && m.incidencia < INCIDENCIA_MINIMA) return 'mala';
    if (this.velocidad > VELOCIDAD_MAXIMA || this.giro > GIRO_MAXIMO) return 'mala';
    return 'buena';
  }

  reiniciar(): void {
    this.anterior = null;
    this.velocidad = 0;
    this.giro = 0;
  }
}
