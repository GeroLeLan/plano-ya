// Ciclo de vida de la sesión WebXR con un navegador falso: R1.1, R1.2, R1.4.
// La parte que solo se puede probar en un celular real está en la checklist del PR.
import { describe, expect, it, vi } from 'vitest';
import type { CalidadSeguimiento, Punto3 } from '../ArSession';
import { FUNCIONES_REQUERIDAS, WebXrArSession, type Dibujante, type Escena } from './WebXrArSession';
import {
  MundoAnclas,
  SesionFalsa,
  TransformacionFalsa,
  cuadro,
  esperar,
  pose,
  poseVisor,
  rotX,
  sistemaFalso,
} from './fakes-xr.test-utils';

function armar(sesion = new SesionFalsa(), Transformacion: typeof TransformacionFalsa | null = null) {
  const { xr, pedidos } = sistemaFalso(true, sesion);
  const dibujos: CalidadSeguimiento[] = [];
  const escenas: Escena[] = [];
  const dibujante: Dibujante = {
    dibujar: (_p, _v, e) => {
      escenas.push(e);
      if (e.reticula) dibujos.push(e.calidad);
    },
    liberar: vi.fn(),
  };
  const gl = {
    FRAMEBUFFER: 1,
    COLOR_BUFFER_BIT: 2,
    DEPTH_BUFFER_BIT: 4,
    BLEND: 5,
    SRC_ALPHA: 6,
    ONE_MINUS_SRC_ALPHA: 7,
    bindFramebuffer: vi.fn(),
    clearColor: vi.fn(),
    clear: vi.fn(),
    enable: vi.fn(),
    blendFunc: vi.fn(),
    viewport: vi.fn(),
  } as unknown as WebGL2RenderingContext;
  class CapaFalsa {
    framebuffer = null;
    getViewport() {
      return { x: 0, y: 0, width: 100, height: 200 };
    }
  }
  const ar = new WebXrArSession({
    entorno: { isSecureContext: true, xr },
    crearGL: () => gl,
    CapaWebGL: CapaFalsa,
    crearDibujante: () => dibujante,
    Transformacion,
  });
  const overlay = {} as HTMLElement;
  return { ar, sesion, pedidos, dibujos, escenas, dibujante, overlay };
}

describe('WebXrArSession.iniciar (R1.1)', () => {
  it('pide immersive-ar con hit-test obligatorio y dom-overlay sobre el overlay', async () => {
    const { ar, pedidos, sesion, overlay } = armar();
    await ar.iniciar(overlay);
    expect(pedidos).toHaveLength(1);
    expect(pedidos[0].modo).toBe('immersive-ar');
    expect(pedidos[0].opciones).toMatchObject({
      requiredFeatures: FUNCIONES_REQUERIDAS,
      optionalFeatures: expect.arrayContaining(['dom-overlay']),
      domOverlay: { root: overlay },
    });
    expect(sesion.baseLayer).not.toBeNull();
  });

  it("usa 'local' si el equipo no tiene 'local-floor'", async () => {
    const s = new SesionFalsa();
    s.sinLocalFloor = true;
    const { ar, overlay } = armar(s);
    await ar.iniciar(overlay);
    expect(s.espaciosPedidos).toEqual(['local-floor', 'local', 'viewer']);
  });

  it('no deja iniciar dos veces', async () => {
    const { ar, overlay } = armar();
    await ar.iniciar(overlay);
    await expect(ar.iniciar(overlay)).rejects.toThrow('ya está iniciada');
  });

  it('un doble toque no abre dos sesiones', async () => {
    const { ar, pedidos, overlay } = armar();
    const [a, b] = await Promise.allSettled([ar.iniciar(overlay), ar.iniciar(overlay)]);
    expect(a.status).toBe('fulfilled');
    expect(b.status).toBe('rejected');
    expect(pedidos).toHaveLength(1);
  });

  it('si el navegador rechaza la sesión, se puede volver a intentar', async () => {
    const { xr, sesion } = sistemaFalso(true);
    let rechazar = true;
    const original = xr.requestSession.bind(xr);
    xr.requestSession = async (m, o) => {
      if (rechazar) throw new Error('NotAllowedError');
      return original(m, o);
    };
    const ar = new WebXrArSession({ entorno: { isSecureContext: true, xr }, crearGL: () => {
      throw new Error('sin WebGL');
    } });
    await expect(ar.iniciar({} as HTMLElement)).rejects.toThrow('NotAllowedError');
    rechazar = false;
    await expect(ar.iniciar({} as HTMLElement)).rejects.toThrow('sin WebGL');
    expect(sesion.terminada).toBe(true);
  });

  it('si falla el armado, cierra la sesión del navegador y propaga el error', async () => {
    const { xr, sesion } = sistemaFalso(true);
    const ar = new WebXrArSession({
      entorno: { isSecureContext: true, xr },
      crearGL: () => {
        throw new Error('sin WebGL');
      },
    });
    await expect(ar.iniciar({} as HTMLElement)).rejects.toThrow('sin WebGL');
    expect(sesion.terminada).toBe(true);
  });
});

describe('WebXrArSession por cuadro (R1.2, R1.4)', () => {
  it('avisa la retícula, marca el punto y dibuja con la calidad', async () => {
    const { ar, sesion, dibujos, overlay } = armar();
    const vistos: Array<[Punto3 | null, CalidadSeguimiento]> = [];
    ar.onReticula((p, c) => vistos.push([p, c]));
    await ar.iniciar(overlay);

    sesion.entregar(0, cuadro(poseVisor(), pose({ x: 1, y: 0, z: -2 })));
    expect(vistos.at(-1)).toEqual([{ x: 1, y: 0, z: -2 }, 'buena']);
    expect(ar.marcarPunto()).toEqual({ x: 1, y: 0, z: -2 });
    expect(dibujos).toEqual(['buena']);

    sesion.entregar(16, cuadro(poseVisor(), null));
    expect(vistos.at(-1)).toEqual([null, 'mala']);
    expect(ar.marcarPunto()).toBeNull();
  });

  it('marcarPunto devuelve una copia', async () => {
    const { ar, sesion, overlay } = armar();
    await ar.iniciar(overlay);
    sesion.entregar(0, cuadro(poseVisor(), pose({ x: 1, y: 0, z: 0 })));
    const p = ar.marcarPunto()!;
    p.x = 99;
    expect(ar.marcarPunto()!.x).toBe(1);
  });

  it('calidad mala si el navegador perdió el seguimiento', async () => {
    const { ar, sesion, overlay } = armar();
    const vistos: CalidadSeguimiento[] = [];
    ar.onReticula((_p, c) => vistos.push(c));
    await ar.iniciar(overlay);
    sesion.entregar(0, cuadro(poseVisor(undefined, true), pose({ x: 0, y: 0, z: -1 })));
    sesion.entregar(16, cuadro(null, null));
    expect(vistos).toEqual(['mala', 'mala']);
  });

  it('detecta la altura del piso con impactos horizontales', async () => {
    const { ar, sesion, overlay } = armar();
    await ar.iniciar(overlay);
    expect(ar.alturaPiso()).toBeNull();
    for (let i = 0; i < 6; i++) sesion.entregar(i * 16, cuadro(poseVisor(), pose({ x: i * 0.1, y: 0.01, z: -1 })));
    expect(ar.alturaPiso()).toBeCloseTo(0.01, 6);
  });

  it('un error en un callback de la UI no corta el loop', async () => {
    const { ar, sesion, overlay } = armar();
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const vistos: number[] = [];
    ar.onReticula(() => {
      throw new Error('UI rota');
    });
    ar.onReticula(() => vistos.push(1));
    await ar.iniciar(overlay);
    sesion.entregar(0, cuadro(poseVisor(), null));
    sesion.entregar(16, cuadro(poseVisor(), null));
    expect(vistos).toHaveLength(2);
    error.mockRestore();
  });
});

describe('WebXrArSession: línea en vivo (R1.2, R3.3)', () => {
  it('estira la línea desde la marca hasta la retícula y deja fijas las líneas medidas', async () => {
    const { ar, sesion, escenas, overlay } = armar();
    await ar.iniciar(overlay);
    sesion.entregar(0, cuadro(poseVisor(), pose({ x: 0, y: 0, z: -1 })));
    expect(escenas.at(-1)!.lineaEnVivo.length).toBe(0);

    ar.mostrarLineaEnVivo({ x: 0, y: 0, z: -1 });
    sesion.entregar(16, cuadro(poseVisor(), pose({ x: 0.5, y: 0, z: -1 })));
    const enVivo = escenas.at(-1)!.lineaEnVivo;
    expect(enVivo.length).toBe(18);
    expect(Math.max(...Array.from(enVivo).filter((_, i) => i % 3 === 0))).toBeCloseTo(0.5, 6);

    ar.mostrarLineas([[{ x: 0, y: 0, z: -1 }, { x: 0.5, y: 0, z: -1 }]]);
    ar.mostrarLineaEnVivo(null);
    sesion.entregar(32, cuadro(poseVisor(), null));
    expect(escenas.at(-1)!.lineasFijas.length).toBe(18);
    expect(escenas.at(-1)!.lineaEnVivo.length).toBe(0);
    expect(escenas.at(-1)!.reticula).toBeNull();
  });

  it('al terminar borra las líneas', async () => {
    const { ar, sesion, escenas, overlay } = armar();
    ar.mostrarLineas([[{ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }]]);
    await ar.iniciar(overlay);
    await ar.terminar();
    await ar.iniciar(overlay);
    sesion.entregar(0, cuadro(poseVisor(), null));
    expect(escenas.at(-1)!.lineasFijas.length).toBe(0);
  });
});

describe('WebXrArSession.terminar', () => {
  it('cierra la sesión, libera recursos y deja de avisar', async () => {
    const { ar, sesion, dibujante, overlay } = armar();
    const cb = vi.fn();
    ar.onReticula(cb);
    await ar.iniciar(overlay);
    await ar.terminar();
    expect(sesion.terminada).toBe(true);
    expect(sesion.fuenteCancelada).toBe(true);
    expect(dibujante.liberar).toHaveBeenCalledOnce();
    expect(sesion.callbacks.size).toBe(0);
    expect(ar.marcarPunto()).toBeNull();
    await ar.terminar(); // idempotente
  });

  it('igual que la fake: al terminar borra los onReticula y olvida el piso', async () => {
    const { ar: ar2, sesion: ses2 } = armar();
    const cb = vi.fn();
    ar2.onReticula(cb);
    await ar2.iniciar({} as HTMLElement);
    for (let i = 0; i < 6; i++) ses2.entregar(i * 16, cuadro(poseVisor(), pose({ x: 0, y: 0, z: -1 })));
    expect(ar2.alturaPiso()).not.toBeNull();
    const llamadas = cb.mock.calls.length;
    await ar2.terminar();
    expect(ar2.alturaPiso()).toBeNull();
    await ar2.iniciar({} as HTMLElement);
    ses2.entregar(200, cuadro(poseVisor(), null));
    expect(cb.mock.calls.length).toBe(llamadas);
  });

  it('limpia también si el usuario sale con "atrás" (el navegador termina la sesión)', async () => {
    const { ar, sesion, dibujante, overlay } = armar();
    await ar.iniciar(overlay);
    await sesion.end();
    expect(dibujante.liberar).toHaveBeenCalledOnce();
    await expect(ar.iniciar(overlay)).resolves.toBeUndefined(); // se puede volver a iniciar
  });
});

describe('WebXrArSession: anclas y superficie (T1.7, R1.5, R1.6)', () => {
  const visor = poseVisor({ x: 0, y: 1.5, z: 0 });

  it("pide 'anchors' como opcional y un hit-test de puntos sueltos de respaldo", async () => {
    const { ar, pedidos, sesion, overlay } = armar();
    await ar.iniciar(overlay);
    expect(pedidos[0].opciones).toMatchObject({ optionalFeatures: expect.arrayContaining(['anchors']) });
    expect(sesion.fuentesPedidas).toEqual([['plane'], ['point']]);
    await ar.terminar();
    expect(sesion.fuentesCanceladas).toBe(2);
  });

  it('sin hit-test de puntos sueltos igual arranca', async () => {
    const sesion = new SesionFalsa();
    sesion.sinPuntos = true;
    const { ar, overlay } = armar(sesion);
    await ar.iniciar(overlay);
    expect(sesion.fuentesPedidas).toEqual([['plane']]);
  });

  it('si no hay plano usa el punto suelto, sin normal', async () => {
    const { ar, sesion, overlay } = armar();
    await ar.iniciar(overlay);
    sesion.entregar(1, cuadro(visor, null, { puntos: pose({ x: 0.5, y: 0.8, z: -1 }) }));
    expect(ar.marcarPunto()).toEqual({ x: 0.5, y: 0.8, z: -1 });
    expect(ar.superficieActual()).toBe('punto');
    sesion.entregar(2, cuadro(visor, pose({ x: 0, y: 0, z: -1 }), { puntos: pose({ x: 9, y: 9, z: 9 }) }));
    expect(ar.superficieActual()).toBe('horizontal'); // el plano gana
    sesion.entregar(3, cuadro(visor, pose({ x: 0, y: 1, z: -2 }, rotX(Math.PI / 2))));
    expect(ar.superficieActual()).toBe('vertical');
  });

  it('la marca anclada sigue al ancla y se dibuja como anillo', async () => {
    const mundo = new MundoAnclas();
    const { ar, sesion, overlay, escenas } = armar(new SesionFalsa(), TransformacionFalsa);
    await ar.iniciar(overlay);
    expect(ar.marcarAnclado()).toBeNull(); // todavía no hay punto
    sesion.entregar(1, cuadro(visor, pose({ x: 1, y: 0, z: -1 }), { anclas: mundo }));
    const m = ar.marcarAnclado()!;
    expect(m.normal()).toEqual({ x: 0, y: 1, z: 0 });
    sesion.entregar(2, cuadro(visor, pose({ x: 1, y: 0, z: -1 }), { anclas: mundo }));
    await esperar();
    expect(m.estado()).toBe('anclada');
    mundo.mover(0, { x: 1.02, y: 0, z: -1.01 });
    sesion.entregar(3, cuadro(visor, null, { anclas: mundo }));
    expect(m.posicion()).toEqual({ x: 1.02, y: 0, z: -1.01 });
    const marcas = escenas.at(-1)!.marcas;
    expect(marcas).toHaveLength(1);
    expect(Array.from(marcas[0].matriz.slice(12, 15))).toEqual([
      Math.fround(1.02),
      0,
      Math.fround(-1.01),
    ]);
    await ar.terminar();
    expect(mundo.borradas).toEqual([0]);
  });

  it('un reinicio de referencia avisa, olvida el piso y deja dudosas las marcas sin ancla', async () => {
    const { ar, sesion, overlay, escenas } = armar(); // sin anclas
    await ar.iniciar(overlay);
    const aviso = vi.fn();
    ar.onReinicio(aviso);
    for (let i = 0; i < 6; i++) sesion.entregar(i, cuadro(visor, pose({ x: 0, y: 0, z: -1 })));
    expect(ar.alturaPiso()).not.toBeNull();
    ar.marcarAnclado();
    sesion.reiniciarReferencia();
    expect(aviso).toHaveBeenCalledTimes(1);
    expect(ar.alturaPiso()).toBeNull();
    sesion.entregar(10, cuadro(visor, null));
    expect(ar.alturaPiso()).toBeNull();
    expect(escenas.at(-1)!.marcas[0].dudosa).toBe(true);
  });
});

describe('WebXrArSession: retícula de referencia e imán de esquinas (T1.11, R1.7, R1.8)', () => {
  /** Normal de la pared hacia +x (pared x = cte): rotación de -90° alrededor de Z. */
  const haciaX = { x: 0, y: 0, z: -Math.SQRT1_2, w: Math.SQRT1_2 };
  /** Normal hacia +z (pared z = cte). */
  const haciaZ = rotX(Math.PI / 2);

  /** Pasa la retícula por dos paredes que forman un rincón en (0, -2). */
  function verRincon(sesion: SesionFalsa, t0 = 0) {
    let t = t0;
    for (let s = 0.3; s <= 1; s += 0.1) sesion.entregar(t++, cuadro(poseVisor(), pose({ x: 0, y: 1, z: -2 + s }, haciaX)));
    for (let s = 0.3; s <= 1; s += 0.1) sesion.entregar(t++, cuadro(poseVisor(), pose({ x: s, y: 1, z: -2 }, haciaZ)));
    return t;
  }

  it('apuntando al piso cerca del rincón, marca la esquina y la retícula se pinta como pegada', async () => {
    const { ar, sesion, escenas, overlay } = armar();
    await ar.iniciar(overlay);
    let t = verRincon(sesion);
    for (let i = 0; i < 3; i++) sesion.entregar(t++ * 100, cuadro(poseVisor(), pose({ x: 0.06, y: 0, z: -1.95 })));
    const p = ar.marcarPunto()!;
    expect(p.x).toBeCloseTo(0, 6);
    expect(p.z).toBeCloseTo(-2, 6);
    expect(escenas.at(-1)!.esquina).toBe(true);
    // El anillo se dibuja donde se marca, no en el impacto crudo.
    const m = escenas.at(-1)!.reticula!;
    expect([m[12], m[13], m[14]].map((v) => +v.toFixed(5))).toEqual([0, 0, -2]);
    expect(ar.estadoReticula()).toMatchObject({ esquina: true, diametro: expect.closeTo(0.18, 9), paredes: 2 });
    // marcarAnclado usa el mismo punto.
    expect(ar.marcarAnclado()!.posicion().z).toBeCloseTo(-2, 6);
  });

  it('con el imán apagado el punto no cambia', async () => {
    const { ar, sesion, escenas, overlay } = armar();
    ar.imanEsquinas(false);
    await ar.iniciar(overlay);
    let t = verRincon(sesion);
    sesion.entregar(t++ * 100, cuadro(poseVisor(), pose({ x: 0.06, y: 0, z: -1.95 })));
    expect(ar.marcarPunto()!.x).toBeCloseTo(0.06, 6);
    expect(escenas.at(-1)!.esquina).toBe(false);
    expect(ar.imanEsquinasActivo()).toBe(false);
  });

  it('un reinicio de referencia olvida las paredes', async () => {
    const { ar, sesion, overlay } = armar();
    await ar.iniciar(overlay);
    let t = verRincon(sesion);
    sesion.reiniciarReferencia();
    sesion.entregar(t++ * 100, cuadro(poseVisor(), pose({ x: 0.06, y: 0, z: -1.95 })));
    expect(ar.marcarPunto()!.x).toBeCloseTo(0.06, 6);
    expect(ar.estadoReticula()!.paredes).toBe(0);
  });

  it('la etiqueta trae la distancia al punto y su lugar en pantalla', async () => {
    const { ar, sesion, overlay } = armar();
    await ar.iniciar(overlay);
    expect(ar.estadoReticula()).toBeNull();
    sesion.entregar(0, cuadro(poseVisor({ x: 0, y: 1.5, z: 0 }), pose({ x: 0, y: 0, z: -2 })));
    const e = ar.estadoReticula()!;
    expect(e.distancia).toBeCloseTo(2.5, 9);
    expect(e.esquina).toBe(false);
    await ar.terminar();
    expect(ar.estadoReticula()).toBeNull();
  });
});

describe('WebXrArSession: piso, techo o pared (T1.12, R1.9)', () => {
  it('la superficie y el alto elegidos antes de iniciar se aplican al empezar', async () => {
    const { ar, sesion, overlay } = armar();
    ar.superficieTrabajo('techo');
    ar.altoTecho(2.5);
    expect(ar.estadoTrabajo()).toBeNull(); // sin sesión
    await ar.iniciar(overlay);
    // Mirando al piso (sin rotar, el fake apunta a −Z: le damos impactos de piso).
    for (let i = 0; i < 6; i++) sesion.entregar(i * 16, cuadro(poseVisor(), pose({ x: 0, y: 0, z: -1 })));
    expect(ar.estadoTrabajo()).toMatchObject({ superficie: 'techo', techo: 2.5, origenTecho: 'escrito', listo: true });
    ar.superficieTrabajo('auto');
    expect(ar.estadoTrabajo()).toMatchObject({ superficie: 'auto', listo: true });
  });
});
