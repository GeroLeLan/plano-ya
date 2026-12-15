// Lógica pura del plano armable (T1.9, R2.2): mover, rotar, imán, qué figura
// está bajo el dedo y dónde aparece una nueva. La UI (T2.3) solo traduce gestos.
export { aPlano, esquinasEnPlano, centroLocal, centroEnPlano, normalizarAngulo, rotarUbicacion } from './transformar';
export {
  moverFigura,
  rotarFigura,
  engancharRotacion,
  figuraEnPunto,
  puntoEnPoligono,
  distanciaPuntoSegmento,
  ENGANCHE_GIRO,
} from './figura';
export type { Giro } from './figura';
export { imanar, IMAN_POR_DEFECTO } from './iman';
export type { OpcionesIman, Pegado, ResultadoIman } from './iman';
export { ubicacionInicial, SEPARACION_INICIAL } from './inicial';
