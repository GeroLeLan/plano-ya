// Lógica de cada cuadro AR, separada del dibujo y del navegador
// para poder testearla con cuadros falsos (CLAUDE.md, regla 6).
import type { CalidadSeguimiento, Punto3 } from '../ArSession';
import { EvaluadorCalidad } from './calidad';
import { EstimadorPiso, esHorizontalHaciaArriba } from './piso';
import type { XrCuadro, XrEspacio, XrFuenteHitTest, XrPoseVisor } from './xr-tipos';

export interface ResultadoCuadro {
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

  constructor(
    private readonly espacio: XrEspacio,
    private readonly fuente: XrFuenteHitTest,
  ) {}

  procesar(tiempoMs: number, cuadro: XrCuadro): ResultadoCuadro {
    const poseVisor = cuadro.getViewerPose(this.espacio) ?? null;
    if (!poseVisor) {
      return { punto: null, calidad: 'mala', poseVisor: null, matrizImpacto: null };
    }

    const impacto = cuadro.getHitTestResults(this.fuente)[0]?.getPose(this.espacio) ?? null;
    let punto: Punto3 | null = null;
    if (impacto) {
      const p = impacto.transform.position;
      punto = { x: p.x, y: p.y, z: p.z };
      if (esHorizontalHaciaArriba(impacto.transform.orientation)) this.piso.agregar(p.y);
    }

    const t = poseVisor.transform;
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
    });

    return { punto, calidad, poseVisor, matrizImpacto: impacto ? impacto.transform.matrix : null };
  }

  alturaPiso(): number | null {
    return this.piso.altura();
  }
}
