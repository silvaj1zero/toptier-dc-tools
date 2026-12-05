import { describe, expect, it } from 'vitest';
import {
  INSTALACAO_DEFAULT,
  SALA_DEFAULT,
  calcularInstalacao,
  calcularSala,
  type SalaInput,
} from './density';

/**
 * Valores-alvo lidos do Excel, com precisão total, nas planilhas v6
 * ("Density spec room pt v6 m2" e "Density spec facility pt v6 m2"): as v5 com a
 * área das unidades de TI ligada ao nº de unidades em todos os níveis e, na de
 * instalação, o cenário da Figura 3 do White Paper #155.
 * toBeCloseTo com 9+ dígitos: o engine é uma transpilação, não uma aproximação.
 */
describe('calcularSala — planilha "Density spec room pt v6 m2" (cenário default)', () => {
  const r = calcularSala(SALA_DEFAULT);

  it('reproduz as áreas por linha (G13..G21)', () => {
    expect(r.areas.unidades).toBeCloseTo(18, 9); // G13
    expect(r.areas.staging).toBeCloseTo(3, 9); // G14
    expect(r.areas.incerteza).toBeCloseTo(3, 9); // G16
    expect(r.areas.energia).toBeCloseTo(3, 9); // G17
    expect(r.areas.climatizacao).toBeCloseTo(3, 9); // G18
    expect(r.areas.auxiliares).toBeCloseTo(3, 9); // G19
    expect(r.areas.storage).toBeCloseTo(3, 9); // G20
    expect(r.areas.circulacao).toBeCloseTo(3.7, 9); // G21
  });

  it('reproduz o tamanho da sala (G22 = 39.7 m²)', () => {
    expect(r.areaTotalM2).toBeCloseTo(39.700000000000003, 9);
  });

  it('reproduz a sugestão de espaço para incerteza (G15 = 4.5 m²)', () => {
    // =E24*E11/E6*(E8/(1-E8)) = 48*1.5/4*(0.2/0.8)
    expect(r.sugestaoIncertezaM2).toBeCloseTo(4.5, 9);
  });

  it('reproduz o resumo de desempenho (E24..E31)', () => {
    expect(r.potenciaNominalKw).toBeCloseTo(48, 9); // E24
    expect(r.potenciaOperacionalKw).toBeCloseTo(33.599999999999994, 9); // E25
    expect(r.potenciaPicoUnidadeKw).toBe(8); // E26
    expect(r.potenciaMediaUnidadeKw).toBeCloseTo(4, 9); // E27
    expect(r.potenciaMediaEsperadaUnidadeKw).toBeCloseTo(2.8, 9); // E28
    expect(r.espacoNaoUtilizado).toBeCloseTo(0.15113350125944583, 12); // E30
    expect(r.densidadeWm2).toBeCloseTo(1209.0680100755667, 9); // E31
  });
});

describe('calcularInstalacao — planilha "Density spec facility pt v6 m2" (Figura 3 do WP #155)', () => {
  const { pod, sala, instalacao } = calcularInstalacao(INSTALACAO_DEFAULT);

  it('reproduz o pod (colunas L/N)', () => {
    expect(pod.areas.unidades).toBeCloseTo(13.006, 9); // N15
    expect(pod.areaTotalM2).toBeCloseTo(26.012200000000004, 9); // N24
    expect(pod.sugestaoIncertezaM2).toBeCloseTo(4.107157894736842, 12); // N17
    expect(pod.potenciaNominalKw).toBeCloseTo(50, 9); // L26
    expect(pod.potenciaOperacionalKw).toBeCloseTo(40, 9); // L29
    expect(pod.potenciaMediaEsperadaUnidadeKw).toBeCloseTo(4, 9); // L32
    expect(pod.gabinetesEsperados).toBe(10); // L27
    expect(pod.gabinetesMax).toBe(12); // L28
    expect(pod.espacoNaoUtilizado).toBeCloseTo(0.0999992311300082, 12); // L34
    expect(pod.densidadeWm2).toBeCloseTo(1922.1749794327275, 9); // L35
  });

  it('reproduz a sala (colunas H/J)', () => {
    expect(sala.areaPorUnidadeM2).toBeCloseTo(26.012200000000004, 9); // H13
    expect(sala.areas.unidades).toBeCloseTo(260.122, 9); // J15 = H7 × H13
    expect(sala.areaTotalM2).toBeCloseTo(416.19760000000014, 9); // J24
    expect(sala.sugestaoIncertezaM2).toBeCloseTo(30.11938947368421, 9); // J17
    expect(sala.potenciaNominalKw).toBeCloseTo(500, 9); // H26
    expect(sala.potenciaOperacionalKw).toBeCloseTo(400, 9); // H29
    expect(sala.gabinetesEsperados).toBe(100); // H27
    expect(sala.gabinetesMax).toBe(144); // H28
    expect(sala.espacoNaoUtilizado).toBeCloseTo(0.12499927918853927, 12); // H34
    expect(sala.densidadeWm2).toBeCloseTo(1201.3524345166811, 9); // H35
  });

  it('reproduz a instalação (colunas D/F) — os números impressos na Figura 3', () => {
    expect(instalacao.areaPorUnidadeM2).toBeCloseTo(416.19760000000014, 9); // D13
    expect(instalacao.areas.unidades).toBeCloseTo(1664.7904000000005, 9); // F15
    expect(instalacao.areaTotalM2).toBeCloseTo(2352.2729000000004, 9); // F24 → 2.352 m²
    expect(instalacao.sugestaoIncertezaM2).toBeCloseTo(26.286164210526287, 9); // F17
    expect(instalacao.potenciaNominalKw).toBeCloseTo(2000, 9); // D26 → 2 MW
    expect(instalacao.potenciaOperacionalKw).toBeCloseTo(1600, 9); // D29
    expect(instalacao.gabinetesEsperados).toBe(400); // D27
    expect(instalacao.gabinetesMax).toBe(576); // D28
    expect(instalacao.espacoNaoUtilizado).toBeCloseTo(0.019747496134483372, 12); // D34
    expect(instalacao.densidadeWm2).toBeCloseTo(850.2414834605286, 9); // D35
  });
});

describe('hierarquia: o conjunto de unidades define o nível', () => {
  it('mudar só o nº de pods por sala muda a área da sala e a da instalação', () => {
    const base = calcularInstalacao(INSTALACAO_DEFAULT);
    const maior = calcularInstalacao({
      ...INSTALACAO_DEFAULT,
      sala: { ...INSTALACAO_DEFAULT.sala, numUnidades: 12 },
    });
    // 2 pods a mais = 2 × área do pod a mais na sala, e isso se propaga às 4 salas.
    expect(maior.sala.areaTotalM2 - base.sala.areaTotalM2).toBeCloseTo(2 * base.pod.areaTotalM2, 9);
    expect(maior.instalacao.areaTotalM2 - base.instalacao.areaTotalM2).toBeCloseTo(
      4 * 2 * base.pod.areaTotalM2,
      9,
    );
    expect(maior.sala.gabinetesEsperados).toBe(120);
    expect(maior.instalacao.potenciaNominalKw).toBeCloseTo(2400, 9);
  });

  it('mudar só o nº de gabinetes por pod muda área e potência do pod juntas', () => {
    const base = calcularInstalacao(INSTALACAO_DEFAULT);
    const maior = calcularInstalacao({
      ...INSTALACAO_DEFAULT,
      pod: { ...INSTALACAO_DEFAULT.pod, numUnidades: 13 },
    });
    expect(maior.pod.areas.unidades).toBeCloseTo(13 * 1.3006, 9);
    expect(maior.pod.potenciaNominalKw).toBeCloseTo(65, 9);
    expect(maior.pod.gabinetesEsperados).toBe(13);
    expect(maior.instalacao.areaTotalM2).toBeGreaterThan(base.instalacao.areaTotalM2);
  });

  it('gabinetes esperados = produto dos nºs de unidades da cascata', () => {
    const r = calcularInstalacao(INSTALACAO_DEFAULT);
    expect(r.instalacao.gabinetesEsperados).toBe(4 * 10 * 10);
  });
});

describe('propriedades do modelo', () => {
  it('densidade nunca é input: dobrar a área por gabinete derruba o W/m²', () => {
    const denso = calcularSala(SALA_DEFAULT);
    const esparso = calcularSala({
      ...SALA_DEFAULT,
      gabinete: { ...SALA_DEFAULT.gabinete, areaM2: 3 },
    } satisfies SalaInput);
    expect(esparso.densidadeWm2).toBeLessThan(denso.densidadeWm2);
    expect(esparso.potenciaNominalKw).toBeCloseTo(denso.potenciaNominalKw, 9);
  });

  it('a sugestão de incerteza cresce com a incerteza e zera quando u = 0', () => {
    const semIncerteza = calcularSala({
      ...SALA_DEFAULT,
      gabinete: { ...SALA_DEFAULT.gabinete, incerteza: 0 },
    });
    expect(semIncerteza.sugestaoIncertezaM2).toBe(0);
    const maisIncerto = calcularSala({
      ...SALA_DEFAULT,
      gabinete: { ...SALA_DEFAULT.gabinete, incerteza: 0.4 },
    });
    expect(maisIncerto.sugestaoIncertezaM2).toBeGreaterThan(4.5);
  });

  it('valida entradas fora de faixa', () => {
    expect(() =>
      calcularSala({ ...SALA_DEFAULT, gabinete: { ...SALA_DEFAULT.gabinete, incerteza: 1 } }),
    ).toThrow(RangeError);
    expect(() =>
      calcularSala({
        ...SALA_DEFAULT,
        gabinete: { ...SALA_DEFAULT.gabinete, potenciaMediaKw: 0 },
      }),
    ).toThrow(RangeError);
    expect(() =>
      calcularSala({ ...SALA_DEFAULT, sala: { ...SALA_DEFAULT.sala, numUnidades: 0 } }),
    ).toThrow(RangeError);
  });

  it('rejeita NaN/Infinity e contagens fracionárias', () => {
    expect(() =>
      calcularSala({
        ...SALA_DEFAULT,
        gabinete: { ...SALA_DEFAULT.gabinete, potenciaMediaKw: Number.NaN },
      }),
    ).toThrow(RangeError);
    expect(() =>
      calcularSala({
        ...SALA_DEFAULT,
        gabinete: { ...SALA_DEFAULT.gabinete, areaM2: Number.POSITIVE_INFINITY },
      }),
    ).toThrow(RangeError);
    expect(() =>
      calcularSala({ ...SALA_DEFAULT, sala: { ...SALA_DEFAULT.sala, numUnidades: 12.5 } }),
    ).toThrow(RangeError);
  });
});
