import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_DETAILS,
  DEFAULT_SCENARIO,
  runScenario,
  type ProjectScenario,
} from '@/lib/pue-model';
import { diagnosticarCenario } from '@/lib/pue-model/api';
import { ModeloCelulas } from '@/lib/pue-model/avaliador';
import type { Getter } from '@/lib/pue-model/modelo-se.gen';

/**
 * Validação da réplica contra a ferramenta viva: 122 cenários x 5 cargas.
 * Os dados ficam em docs/research e são apenas lidos. A curva é comparada com o
 * marcador em 50% nos dois lados.
 */
const PASTA = '../../docs/research/2026-08-17-pue-calculator/goal-loop/';
const CARGAS = [10, 25, 50, 75, 100] as const;
const TOLERANCIA_RELATIVA = 1e-6;

type Escrita = [aba: string, linha: number, coluna: number, valor: number | string];

const ler = (arquivo: string): string =>
  readFileSync(new URL(PASTA + arquivo, import.meta.url), 'utf8');

const amostra = JSON.parse(ler('amostra.json')) as {
  cenarios: Array<{ id: string; sets: Escrita[] }>;
};

/** Formato do arquivo: `id|v10,v25,v50,v75,v100`, separado por linha ou `;`. */
const observado = new Map<string, number[]>();
for (const linha of ler('observado-limpo.txt').split(/[\n;]/)) {
  if (!linha.includes('|')) continue;
  const [id, texto] = linha.trim().split('|') as [string, string];
  // Campo vazio vira NaN, não zero.
  const valores = texto.split(',').map((v) => (v.trim() === '' ? Number.NaN : Number(v)));
  if (observado.has(id)) throw new Error(`identificador repetido no observado: ${id}`);
  if (valores.length !== CARGAS.length || !valores.every(Number.isFinite)) {
    throw new Error(`registro sem cinco valores finitos: ${id}`);
  }
  observado.set(id, valores);
}

/** Devolve o item na posição (base 1) usada pela célula do modelo. */
function opcao<T>(lista: readonly T[], valor: number | string): T {
  const item = lista[Number(valor) - 1];
  if (item === undefined) throw new Error(`índice fora da tabela: ${valor}`);
  return item;
}

function simNao(valor: number | string): boolean {
  if (valor !== 'Yes' && valor !== 'No') throw new Error(`esperado Yes/No: ${valor}`);
  return valor === 'Yes';
}

type Aplicar = (s: ProjectScenario, v: number | string) => void;

const detalhe =
  (chave: keyof ProjectScenario['designDetails']): Aplicar =>
  (s, v) => {
    s.designDetails[chave] = simNao(v);
  };

/** Inverso da tabela `sets()` de gerar-amostra.ts. */
const CELULAS: Record<string, Aplicar> = {
  'Power Meters|1|1': (s, v) => {
    s.itCapacityKw = Number(v);
  },
  // Marcador: runScenario já usa o padrão de 50%; aqui só se confere a amostra.
  'Power Meters|5|1': (_s, v) => {
    if (v !== 0.5) throw new Error(`marcador diferente de 50%: ${v}`);
  },
  'Crystal Interface|25|1': (s, v) => {
    s.economizerHours = Math.round(Number(v) * 8760);
  },
  'Device Losses|3|19': (s, v) => {
    s.upsSystem = opcao(['legacy', 'typical', 'highEfficiency', 'none'] as const, v);
  },
  'Device Losses|3|13': (s, v) => {
    s.dualPowerPath = simNao(v);
  },
  'Device Losses|5|13': (s, v) => {
    s.coolingSystem = opcao(['chilledWater', 'dxGlycol', 'airCooled'] as const, v);
  },
  'Device Losses|12|13': (s, v) => {
    s.chiller = opcao(
      [
        'towerChiller',
        'towerChillerVfd',
        'dryCoolerChiller',
        'dryCoolerChillerVfd',
        'packagedChiller',
      ] as const,
      v,
    );
  },
  'Device Losses|7|13': (s, v) => {
    s.airDistribution = simNao(v) ? 'closeCoupled' : 'perimeter';
  },
  'Device Losses|6|13': (s, v) => {
    s.cracRedundancy = opcao(['n', 'n1', '2n', '2n1'] as const, v);
  },
  'Device Losses|9|13': (s, v) => {
    s.dualHeatRejection = simNao(v);
  },
  'Device Losses|4|13': detalhe('standbyGenerator'),
  'Device Losses|7|19': detalhe('upsEcoMode'),
  'Device Losses|4|19': detalhe('pdusWithoutTransformers'),
  'Device Losses|5|19': (s, v) => {
    s.designDetails.energyEfficientLighting = opcao([false, true] as const, v);
  },
  'Device Losses|9|19': detalhe('cracOnUps'),
  'Device Losses|5|25': detalhe('coordinatedCrac'),
  'Device Losses|10|13': detalhe('vfdHeatRejectionPumps'),
  'Device Losses|8|13': detalhe('vfdChilledWaterPumps'),
  'Device Losses|6|25': detalhe('deepRaisedFloor'),
  'Device Losses|8|25': detalhe('droppedCeilingReturn'),
  'Device Losses|7|25': detalhe('optimizedRackLayout'),
  'Device Losses|3|25': detalhe('optimizedTilePlacement'),
  'Device Losses|4|25': detalhe('blankingPanels'),
};

function paraCenario(id: string, sets: Escrita[]): ProjectScenario {
  const s: ProjectScenario = { ...DEFAULT_SCENARIO, designDetails: { ...DEFAULT_DETAILS } };
  for (const [aba, linha, coluna, valor] of sets) {
    const chave = `${aba}|${linha}|${coluna}`;
    const aplicar = CELULAS[chave];
    if (!aplicar) throw new Error(`célula fora da tabela: ${chave}`);
    try {
      aplicar(s, valor);
    } catch (erro) {
      throw new Error(`cenário ${id}, célula ${chave}: ${(erro as Error).message}`);
    }
  }
  return s;
}

describe('validação contra a ferramenta viva (610 pontos)', () => {
  it('a curva reproduz o valor observado nos 122 cenários', () => {
    const divergentes: string[] = [];
    let comparacoes = 0;

    for (const { id, sets } of amostra.cenarios) {
      const valores = observado.get(id);
      const { curve } = runScenario(paraCenario(id, sets));
      CARGAS.forEach((carga, i) => {
        const visto = valores?.[i] ?? Number.NaN;
        const calculado = curve[carga]!.pue;
        const relativa = Math.abs(calculado - visto) / Math.abs(visto);
        comparacoes++;
        // Negação proposital: NaN também conta como divergência.
        if (!(relativa <= TOLERANCIA_RELATIVA)) {
          divergentes.push(`${id} @${carga}%: observado ${visto}, calculado ${calculado}`);
        }
      });
    }

    expect(divergentes).toEqual([]);
    expect(amostra.cenarios).toHaveLength(122);
    expect(new Set(amostra.cenarios.map((c) => c.id)).size).toBe(122);
    expect(observado.size).toBe(122);
    expect(comparacoes).toBe(610);
  }, 20_000);
});

/**
 * Os 610 pontos valem para a curva (marcador em 50%). at(carga) move o marcador;
 * este bloco trava a maior diferença entre as duas leituras no cenário padrão.
 */
describe('painel x curva fora de 50% de carga (cenário padrão)', () => {
  it('a maior diferença absoluta de PUE é a medida', () => {
    const r = runScenario(DEFAULT_SCENARIO);
    const diferencas = [10, 25, 75, 100].map((carga) =>
      Math.abs(r.at(carga / 100).pue - r.curve[carga]!.pue),
    );
    // Maior valor absoluto entre 10, 25, 75 e 100% de carga, medido na criação do teste.
    expect(Math.max(...diferencas)).toBeCloseTo(0.0042026076, 9);
  });
});

describe('erros engolidos pelo avaliador', () => {
  it('nenhuma exceção nem ciclo no cenário padrão e nos 122 cenários', () => {
    const cenarios = [
      { id: 'padrao', cenario: DEFAULT_SCENARIO },
      ...amostra.cenarios.map(({ id, sets }) => ({ id, cenario: paraCenario(id, sets) })),
    ];
    expect(cenarios).toHaveLength(123);

    const comErro = cenarios
      .map(({ id, cenario }) => ({ id, ...diagnosticarCenario(cenario) }))
      .filter((d) => d.excecoes !== 0 || d.ciclos !== 0);

    expect(comErro).toEqual([]);
  }, 20_000);
});

describe('os contadores do avaliador contam', () => {
  type Formula = (F: unknown, G: Getter) => number;

  function comFormula(chave: string, formula: Formula): ModeloCelulas {
    const m = new ModeloCelulas();
    // Conversão local: injeta a fórmula no mapa privado, sem API nova no produto.
    (m as unknown as { fx: Map<string, Formula> }).fx.set(chave, formula);
    return m;
  }

  it('conta a exceção engolida uma vez, sem recontar a célula memoizada', () => {
    const m = comFormula('0:900:0', () => {
      throw new Error('falha proposital');
    });
    expect(m.get(0, 900, 0)).toBeNull();
    expect(m.excecoes).toBe(1);
    expect(m.get(0, 900, 0)).toBeNull();
    expect(m.excecoes).toBe(1);
  });

  it('conta o ciclo, sem recontar a célula memoizada', () => {
    const m = comFormula('0:901:0', (_F, G) => Number(G(0, 901, 0)));
    expect(m.get(0, 901, 0)).toBe(0);
    const ciclos = m.ciclos;
    expect(ciclos).toBeGreaterThanOrEqual(1);
    expect(m.get(0, 901, 0)).toBe(0);
    expect(m.ciclos).toBe(ciclos);
  });
});
