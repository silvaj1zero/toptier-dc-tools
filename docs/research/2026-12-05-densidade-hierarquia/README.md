# Planejador de Densidade — hierarquia de unidades e cenário de 2 MW

**Data:** 05/12/2026 · **Arquivos:** `src/lib/density.ts`, `src/components/DensityPlanner.tsx`, `src/lib/density.test.ts`

## O problema

Um teste da ferramenta publicada contra as planilhas originais no Excel (20 casos, 721 saídas) mostrou
igualdade bit a bit com as mesmas entradas, mas dois defeitos de conceito:

1. **Dois campos para a mesma coisa.** No modo Instalação, "Gabinetes por pod", "Pods por sala" e
   "Salas na instalação" dimensionavam só a potência; a linha "Área das unidades de TI" de cada nível
   era um campo separado. Quem mudava só o número de unidades obtinha potência nova com área velha
   (até 33% de diferença de densidade nos casos testados).
2. **O exemplo de 2 MW não fechava.** O cenário herdado da planilha "facility v5 m2" tinha 8 pods por
   sala na potência e 9 na área (célula H15 com número digitado, enquanto L15 e D15 eram fórmulas).
   Resultado: 1.600 kW nominais com 360 gabinetes "esperados".

## A regra

O conjunto de gabinetes define o pod, o conjunto de pods define a sala e o conjunto de salas define a
instalação. A área das unidades de TI de cada nível é sempre `nº de unidades × área por unidade`
(mais um extra opcional em m²). É o que as planilhas originais do White Paper #155 fazem nos três
níveis; pods ou gabinetes de sobra entram nas linhas de staging e de incerteza.

## O que mudou

| Onde | Antes | Agora |
|---|---|---|
| Motor | `espacos.unidades.unidades` era entrada | A linha de TI só tem `extraM2`; a quantidade vem de `numUnidades` |
| Interface | Campo editável de unidades na linha de TI | A linha mostra o nº de unidades do nível, sem edição, com nota explicativa |
| Gabinetes esperados | Produto das linhas de área | Produto dos números de unidades da cascata |
| Cenário de instalação | 4 × 8 × 10, área de 9 pods, 1.600 kW | Figura 3 do WP #155: 4 × 10 × 10, 2.000 kW |
| Testes | Alvos da planilha v5 | Alvos lidos do Excel nas planilhas v6, mais 3 testes de hierarquia |

## Cenário de 2 MW — antes e depois

| Saída | v5 (antes) | v6 / Figura 3 (agora) |
|---|---|---|
| Potência nominal | 1.600 kW | 2.000 kW |
| Gabinetes esperados / máx. | 360 / 432 | 400 / 576 |
| Área da instalação | 1.986 m² | 2.352 m² |
| Densidade — instalação / sala / pod | 806 / 1.232 / 2.049 W/m² | 850 / 1.201 / 1.922 W/m² |

O modo Sala não muda de resultado: 12 gabinetes × 4 kW → 39,7 m² e 1.209 W/m².

## Planilhas v6

As planilhas corrigidas ("Density spec room pt v6 m2" e "Density spec facility pt v6 m2") foram geradas
a partir das v5 no Excel, com E13 = E5 (sala) e H15 = H7 (instalação) e o cenário da Figura 3. Ficam no
material do curso, fora deste repositório. Os alvos de `density.test.ts` foram lidos delas.
