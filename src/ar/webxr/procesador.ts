// Lógica de cada cuadro AR, separada del dibujo y del navegador
// para poder testearla con cuadros falsos (CLAUDE.md, regla 6).
import type { CalidadSeguimiento, Punto3 } from '../ArSession';
import { EvaluadorCalidad } from './calidad';
import { Estabilizador } from './estabilizador';
import { EstimadorPiso, TOLERANCIA_PISO, esHorizontalHaciaArriba, normalDe } from './piso';
import type { XrCuadro, XrEspacio, XrFuenteHitTest, XrPoseVisor } from './xr-tipos';

export interface ResultadoCuadro {
  /** Punto apuntado, estabilizado y pegado al piso si corresponde. */
  punto: Punto3 | null;
  calidad: CalidadSeguimiento;
  /** Pose del celular (para dibujar), o null si el navegador no la dio. */
  poseVisor: XrPoseVisor | null;
  /** Matriz de la superficie apuntada (para dibujar la retícula), o null. */
  matrizImpacto: Float32Array | null;
}

export class ProcesadorCuadros {
  private readonly calidad = new EvaluadorCalidad();
  private readonly piso = new EstimadorPiso();
  private readonly estabilizador = new Estabilizador();

  constructor(
    private readonly espacio: XrEspacio,
    private readonly fuente: XrFuenteHitTest,
  ) {}

  procesar(tiempoMs: number, cuadro: XrCuadro): ResultadoCuadro {
    const poseVisor = cuadro.getViewerPose(this.espacio) ?? null;
    if (!poseVisor) {
      this.estabilizador.agregar(null, tiempoMs);
      return { punto: null, calidad: 'mala', poseVisor: null, matrizImpacto: null };
    }
    const t = poseVisor.transform;

    const impacto = cuadro.getHitTestResults(this.fuente)[0]?.getPose(this.espacio) ?? null;
    let crudo: Punto3 | null = null;
    let horizontal = false;
    let distanciaImpacto: number | undefined;
    let incidencia: number | undefined;
    if (impacto) {
      const p = impacto.transform.position;
      crudo = { x: p.x, y: p.y, z: p.z };
      horizontal = esHorizontalHaciaArriba(impacto.transform.orientation);
      if (horizontal) this.piso.agregar(p.y);

      const dx = p.x - t.position.x;
      const dy = p.y - t.position.y;
      const dz = p.z - t.position.z;
      distanciaImpacto = Math.hypot(dx, dy, dz);
      if (distanciaImpacto > 0) {
        const n = normalDe(impacto.transform.orientation);
        incidencia = Math.abs(n.x * dx + n.y * dy + n.z * dz) / distanciaImpacto;
      }
    }
    this.estabilizador.agregar(crudo, tiempoMs);

    let punto = this.estabilizador.punto();
    // Pegar al piso: los puntos del piso quedan todos a la misma altura,
    // así un tramo medido en el piso no suma error vertical.
    const piso = this.piso.altura();
    if (punto && horizontal && piso !== null && Math.abs(punto.y - piso) < TOLERANCIA_PISO) {
      punto = { ...punto, y: piso };
    }

    const calidad = this.calidad.evaluar({
      hayImpacto: punto !== null,
      posicionEmulada: poseVisor.emulatedPosition,
      posicion: { x: t.position.x, y: t.position.y, z: t.position.z },
      orientacion: {
        x: t.orientation.x,
        y: t.orientation.y,
        z: t.orientation.z,
        w: t.orientation.w,
      },
      tiempoMs,
      distanciaImpacto,
      incidencia,
    });

    return { punto, calidad, poseVisor, matrizImpacto: impacto ? impacto.transform.matrix : null };
  }

  alturaPiso(): number | null {
    return this.piso.altura();
  }
}
