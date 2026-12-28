import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DEFAULT_SCENARIO, runScenario } from '@/lib/pue-model';

/**
 * Trava do arquivo gerado: ninguém edita modelo-se.gen.ts à mão.
 *
 * Depois de uma geração legítima (gerar-ts.py), rode este teste, confira o diff
 * do arquivo gerado e o teste dos 610 pontos, e copie para SHA256_ESPERADO o
 * valor "received" que a falha mostrar.
 */
const SHA256_ESPERADO = '904a5d8c6ad6a12c03ad216e863afa12e322c651e3a3210aa07ab1c2c35e6cca';

describe('arquivo gerado do modelo', () => {
  it('modelo-se.gen.ts não mudou (SHA-256 com fim de linha LF)', () => {
    const texto = readFileSync(new URL('./pue-model/modelo-se.gen.ts', import.meta.url), 'utf8');
    const hash = createHash('sha256').update(texto.replace(/\r\n/g, '\n')).digest('hex');
    expect(hash).toBe(SHA256_ESPERADO);
  });
});

describe('custo anual do cenário padrão', () => {
  it('mantém o valor a 50% de carga', () => {
    expect(runScenario(DEFAULT_SCENARIO).at(0.5).annualCost).toBeCloseTo(1_143_674.22432, 4);
  });
});
