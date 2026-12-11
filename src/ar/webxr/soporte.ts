// Detección de soporte de AR (R4.4).
// Separa el "por qué no anda" para que la UI pueda explicarlo bien
// (no es lo mismo un iPhone que una página abierta sin HTTPS).
import type { XrSistema } from './xr-tipos';

export type DiagnosticoSoporte =
  | 'ok'
  /** WebXR exige contexto seguro (HTTPS o localhost). */
  | 'sin-https'
  /** El navegador no tiene WebXR (Safari iOS, Firefox, la mayoría de escritorio). */
  | 'sin-webxr'
  /** Tiene WebXR pero no realidad aumentada (Chrome de escritorio, Android sin ARCore). */
  | 'sin-ar'
  /** El navegador tiró un error al consultar (p. ej. bloqueado por permisos de un iframe). */
  | 'error';

/** Lo mínimo del navegador que hace falta para decidir. Inyectable para tests. */
export interface EntornoSoporte {
  isSecureContext: boolean;
  xr?: XrSistema;
}

/** Lee el entorno real del navegador. Fuera de un navegador devuelve "sin WebXR". */
export function entornoDelNavegador(): EntornoSoporte {
  if (typeof navigator === 'undefined') return { isSecureContext: false };
  return {
    isSecureContext: typeof isSecureContext === 'boolean' ? isSecureContext : false,
    xr: (navigator as Navigator & { xr?: XrSistema }).xr,
  };
}

export async function diagnosticarSoporte(entorno: EntornoSoporte): Promise<DiagnosticoSoporte> {
  if (!entorno.isSecureContext) return 'sin-https';
  if (!entorno.xr) return 'sin-webxr';
  try {
    // Chrome solo devuelve true si el equipo tiene ARCore (Servicios de Google Play para RA),
    // y en ese caso hit-test está disponible. Si igual faltara, iniciar() falla con un error claro.
    return (await entorno.xr.isSessionSupported('immersive-ar')) ? 'ok' : 'sin-ar';
  } catch {
    return 'error';
  }
}

/** Texto para el usuario cuando no hay AR (R4.4, NF5). */
export function mensajeSinSoporte(diagnostico: DiagnosticoSoporte): string {
  const verProyectos = 'Igual podés ver y editar tus proyectos guardados.';
  switch (diagnostico) {
    case 'ok':
      return '';
    case 'sin-https':
      return `Para medir, abrí la página con https://. ${verProyectos}`;
    case 'sin-webxr':
      return `Este navegador no permite medir con la cámara. Usá Chrome en un celular Android. ${verProyectos}`;
    case 'sin-ar':
      return `Este equipo no tiene realidad aumentada. Necesitás un celular Android compatible con ARCore y Chrome. ${verProyectos}`;
    case 'error':
      return `No pudimos verificar si este equipo permite medir con la cámara. ${verProyectos}`;
  }
}
