import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_DETAILS,
  DEFAULT_SCENARIO,
  runScenario,
  type ProjectScenario,
} from '@/lib/pue-model';
import { diagnosticarCenario } from '@/lib/pue-model/api';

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
const observado = new Map<string, number[]>(
  ler('observado-limpo.txt')
    .split(/[\n;]/)
    .map((linha) => linha.trim())
    .filter((linha) => linha.includes('|'))
    .map((linha) => {
      const [id, valores] = linha.split('|') as [string, string];
      return [id, valores.split(',').map(Number)];
    }),
);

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
  // Marcador: runScenario já usa o padrão de 50%.
  'Power Meters|5|1': () => {},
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

function paraCenario(sets: Escrita[]): ProjectScenario {
  const s: ProjectScenario = { ...DEFAULT_SCENARIO, designDetails: { ...DEFAULT_DETAILS } };
  for (const [aba, linha, coluna, valor] of sets) {
    const chave = `${aba}|${linha}|${coluna}`;
    const aplicar = CELULAS[chave];
    if (!aplicar) throw new Error(`célula fora da tabela: ${chave}`);
    aplicar(s, valor);
  }
  return s;
}

describe('validação contra a ferramenta viva (610 pontos)', () => {
  it('a curva reproduz o valor observado nos 122 cenários', () => {
    const divergentes: string[] = [];
    let comparacoes = 0;

    for (const { id, sets } of amostra.cenarios) {
      const valores = observado.get(id);
      const { curve } = runScenario(paraCenario(sets));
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
  });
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
    // Valor medido na criação do teste, em 100% de carga (painel acima da curva).
    expect(Math.max(...diferencas)).toBeCloseTo(0.0042026076, 9);
  });
});

describe('erros engolidos pelo avaliador', () => {
  it('nenhuma exceção nem ciclo no cenário padrão e nos 122 cenários', () => {
    const cenarios = [
      { id: 'padrao', cenario: DEFAULT_SCENARIO },
      ...amostra.cenarios.map(({ id, sets }) => ({ id, cenario: paraCenario(sets) })),
    ];
    expect(cenarios).toHaveLength(123);

    const comErro = cenarios
      .map(({ id, cenario }) => ({ id, ...diagnosticarCenario(cenario) }))
      .filter((d) => d.excecoes !== 0 || d.ciclos !== 0);

    expect(comErro).toEqual([]);
  });
});
