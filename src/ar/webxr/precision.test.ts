// Tests de las mejoras de precisión (NF1) y del feedback de medición (R1.2, R3.3).
import { describe, expect, it } from 'vitest';
import { EvaluadorCalidad, type MuestraSeguimiento } from './calidad';
import { Estabilizador } from './estabilizador';
import { segmentosDe, verticesSegmentos } from './lineas';
import { normalDe } from './piso';
import { ProcesadorCuadros } from './procesador';
import { cuadro, pose, poseVisor, rotX } from './fakes-xr.test-utils';

describe('Estabilizador (NF1)', () => {
  it('con el celu quieto devuelve la mediana y descarta el temblor', () => {
    const e = new Estabilizador();
    const ruido = [0.004, -0.003, 0.002, -0.004, 0.001, 0.003, -0.002];
    ruido.forEach((r, i) => e.agregar({ x: 1 + r, y: 0, z: -2 - r }, i * 16));
    const p = e.punto()!;
    expect(Math.abs(p.x - 1)).toBeLessThan(0.0015);
    expect(Math.abs(p.z + 2)).toBeLessThan(0.0015);
  });

  it('si el celu se mueve sigue al último punto, sin retraso', () => {
    const e = new Estabilizador();
    for (let i = 0; i < 10; i++) e.agregar({ x: i * 0.02, y: 0, z: 0 }, i * 16);
    expect(e.punto()!.x).toBeCloseTo(0.18, 6);
  });

  it('olvida los impactos viejos y se corta si no hay superficie', () => {
    const e = new Estabilizador();
    for (let i = 0; i < 10; i++) e.agregar({ x: 0, y: 0, z: 0 }, i * 16);
    e.agregar({ x: 1, y: 0, z: 0 }, 2000);
    expect(e.punto()).toEqual({ x: 1, y: 0, z: 0 });
    e.agregar(null, 2016);
    expect(e.punto()).toBeNull();
  });
});

function muestra(extra: Partial<MuestraSeguimiento>): MuestraSeguimiento {
  return {
    hayImpacto: true,
    posicionEmulada: false,
    posicion: { x: 0, y: 1.5, z: 0 },
    orientacion: { x: 0, y: 0, z: 0, w: 1 },
    tiempoMs: 0,
    ...extra,
  };
}

describe('Calidad por distancia y ángulo (R1.4, NF1)', () => {
  it('buena apuntando cerca y de frente', () => {
    expect(new EvaluadorCalidad().evaluar(muestra({ distanciaImpacto: 1.8, incidencia: 0.8 }))).toBe('buena');
  });
  it('mala si la superficie está muy lejos', () => {
    expect(new EvaluadorCalidad().evaluar(muestra({ distanciaImpacto: 5, incidencia: 0.8 }))).toBe('mala');
  });
  it('mala si se apunta muy de costado (rasante)', () => {
    expect(new EvaluadorCalidad().evaluar(muestra({ distanciaImpacto: 2, incidencia: 0.2 }))).toBe('mala');
  });
});

describe('normalDe', () => {
  it('sin rotación la normal es +Y; rotada 90° en X apunta a +Z', () => {
    const n0 = normalDe(rotX(0));
    expect([n0.x, n0.y, n0.z]).toEqual([0, 1, 0]);
    const n = normalDe(rotX(Math.PI / 2));
    expect(n.y).toBeCloseTo(0, 6);
    expect(n.z).toBeCloseTo(1, 6);
  });
});

describe('ProcesadorCuadros: pegar al piso (NF1)', () => {
  it('una vez detectado el piso, los puntos del piso quedan a la misma altura', () => {
    const fuente = { cancel: () => undefined };
    const proc = new ProcesadorCuadros({}, fuente);
    for (let i = 0; i < 6; i++) proc.procesar(i * 16, cuadro(poseVisor(), pose({ x: 0, y: 0, z: -1 })));
    // Se mueve a otro punto del piso con 1,5 cm de error vertical.
    let r = proc.procesar(1000, cuadro(poseVisor(), pose({ x: 1, y: 0.015, z: -1 })));
    expect(r.punto!.y).toBeCloseTo(proc.alturaPiso()!, 6);
    // Una mesa (40 cm más arriba) no se pega al piso.
    r = proc.procesar(3000, cuadro(poseVisor(), pose({ x: 1, y: 0.4, z: -1 })));
    expect(r.punto!.y).toBeCloseTo(0.4, 6);
  });

  it('avisa calidad mala si el punto está muy lejos', () => {
    const proc = new ProcesadorCuadros({}, { cancel: () => undefined });
    const r = proc.procesar(0, cuadro(poseVisor(), pose({ x: 0, y: 0, z: -6 })));
    expect(r.calidad).toBe('mala');
  });
});

describe('Líneas de medición (R1.2, R3.3)', () => {
  it('una cinta de 2 triángulos por segmento, del ancho pedido, entre los dos puntos', () => {
    const v = verticesSegmentos([[{ x: 0, y: 0, z: 0 }, { x: 2, y: 0, z: 0 }]], 0.01);
    expect(v.length).toBe(18);
    const zs = new Set<number>();
    const xs = new Set<number>();
    for (let i = 0; i < 6; i++) {
      xs.add(v[i * 3]);
      expect(v[i * 3 + 1]).toBe(0);
      zs.add(Number(v[i * 3 + 2].toFixed(6)));
    }
    expect([...xs].sort()).toEqual([0, 2]);
    expect([...zs].sort()).toEqual([-0.005, 0.005]);
  });

  it('un segmento vertical también se dibuja', () => {
    const v = verticesSegmentos([[{ x: 0, y: 0, z: 0 }, { x: 0, y: 2.5, z: 0 }]]);
    expect(v.every(Number.isFinite)).toBe(true);
  });

  it('segmentosDe arma los tramos de una polilínea', () => {
    const a = { x: 0, y: 0, z: 0 };
    const b = { x: 1, y: 0, z: 0 };
    const c = { x: 1, y: 0, z: 1 };
    expect(segmentosDe([a, b, c])).toEqual([[a, b], [b, c]]);
    expect(segmentosDe([a])).toEqual([]);
  });
});
