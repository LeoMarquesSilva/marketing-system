# Referência — telas, filtros e campos

Tirado das execuções de 21/08, 23–24/08 e 09/11/2026. Os campos de cada ação de pasta também estão
em `vios-cadastro-fluxos/reference.md` ("Pastas: ações de lote").

## Lista de processos (`sys/processos/processos-lista.php`)

### Filtros que funcionaram

| Para quê | Parâmetros |
|---|---|
| Base comum | `pesq[filtros_multi][]=ativos&pesq[filtros_multi][]=naomigrados&pesq[tprel]=A&pesq[limit]=500` |
| Por grupo de cliente | `pesq[clientes_grupos_id]=<id>` (valor único) + `pesq[departamentos_id][]=<dep>` |
| Pelo advogado principal atual | `pesq[advogados_id][]=<id>` + caixa `#advogado_principal_check` e o oculto `pesq[advogado_principal]=1` + `pesq[processos_situacao_id][]=29` (Ativo) |
| Uma pasta que o filtro padrão esconde | `pesq[filtros][]=todos&campo_pesquisa_selecionado=processos_id&pesq[processos_id]=<CI>` |

- **Sempre com o departamento** (Rec. Crédito 17, Trabalhista 4, Insolvência 3). Sem ele, um grupo
  grande gera uma página enorme e estoura o tempo.
- O id do grupo sai das opções de `select[name="pesq[clientes_grupos_id]"]`. O nome pode vir
  truncado no VIOS: case por prefixo, sem acento.
- **A tela para em ~500 linhas** mesmo com `pesq[limit]=1000`. Fatie por grupo ou por advogado;
  para conferir, use só o CSV.
- Depois de trocar o responsável, os passos do auxiliar pesquisam pelo **novo** principal.
- Depois de cada Processar/Gravar a lista volta com os filtros zerados: pesquise de novo.

### Linhas e seleção pela tela

- Linha: `#processos-lista tbody tr[data-processos_id]`. Caixa: `input.vj-table-select` ou
  `input[name^="fselect"][name$="[select]"]`, com o CI em `a[href*="processos_id"]`.
- **O mesmo CI pode ter duas caixas**: marque as duas.
- Responsável na linha: `[data-id$=_advogado_nome]`. Auxiliar, só a sigla:
  `[data-id$=_advogados_auxiliares_abr]`. A sigla nem sempre são as iniciais: monte o mapa sigla →
  nome pela própria lista.
- Ação: `select#acao` (rótulos `Alterar Advogado Principal`, `Adicionar Advogados Auxiliares`,
  `Remover Advogados Auxiliares`) e `button[name="Processar"]`. **Espere a URL mudar** antes de
  mexer no formulário da ação: o primeiro lote que não esperou falhou no add/remove.

### Telas das ações

| `acao` | Tela | Campos | Ids das pastas no formulário |
|---|---|---|---|
| `alterar_advogado` | `alteracao_em_lote/processos-altera-advogado-em-lote.php` | `form[advogados_id]`, `form[distribuir_tarefas]=0`, `form[considerar_processos_vinculados]=0` | `processos[]` |
| `add_auxiliares` | `processos-aux-add.php` | `form[auxiliares][]` (novo), `form[regra]=adicionar`, `form[considerar_processos_vinculados]=0` | `form[processos_id][]` |
| `remove_auxiliares` | `alteracao_em_lote/processos-remove-advogados-auxilares.php` | `form[auxiliares][]` (antigo), `considerar_processos_vinculados=0` (sem `form[]`) | `processos[]` |
| `alterar_departamento` | `alteracao_em_lote/processos-altera-departamento-em-lote.php` | `form[departamentos_id]`, `considerar_processos_vinculados` | `processos[]` |
| `alterar_area` | `alteracao_em_lote/processos-altera-area-em-lote.php` | `form[pr_areas_id]`, `considerar_processos_vinculados` | `processos[]` |

- Gravar: `#Gravar`, `button[name="Gravar"]` ou `button.vj-botao-gravar`. Pela tela, o clique por
  coordenada falhou uma vez: use `scrollIntoView()` e `.click()` no elemento.
- **Antes de gravar**, confira que os ids do formulário são exatamente o lote (mesma contagem,
  nenhum a mais). Se não forem, aborte.
- **Confirmação:** a tela mostra "N processos selecionados" e, ao gravar, um aviso de sucesso. Só
  conte como feito depois de reler: responsável novo, sigla nova presente e a antiga ausente. Em
  21/08 a remoção do auxiliar falhou em 3 pastas; a releitura pegou e a remoção foi refeita nelas.
- Pelo script (`lib-lote.js`), `selecionar` faz o POST da seleção para a lista e `aplicar` abre a
  tela, confere a seleção e grava, sem depender de clique.

## Lista de tarefas (`sys/processos/pxe-lista.php`)

### Busca

| Para quê | Parâmetros |
|---|---|
| Base | `pesq[departamentos_id][]=<dep>&pesq[filtros]=pendentes&pesq[flag_conclusao]=0&pesq[tprel]=tabela` |
| Do responsável antigo | `pesq[usuarios_id][]=<id>` |
| Por grupo | `pesq[clientes_grupos_id][]=<id>` (aqui é **lista**; na de processos é valor único) |
| Por pasta (o que mais funcionou) | `pesq[processos_id]=<CI>&pesq[limit]=50` |
| Por data | `pesq[tp_data]=data_prevista&pesq[idata]=...&pesq[fdata]=...` |

- O seletor `acao` só aparece depois de uma pesquisa com resultado em `tprel=tabela`.
- Limite 1000 deixa a página pesada: filtre por pasta, grupo ou data.
- No CSV (`tprel=csv`), `Responsáveis` separa os nomes por `" | "`.

### Trocar responsável por lote (método de 23/08)

Não existe "alterar responsável" na lista. São duas ações, nesta ordem:

1. **`distribuir`**: tarefas marcadas em `form[pxe_id][]`.
   ```js
   $(sel('[name="usuarios[]"]')).val(['<id novo>']).trigger('change');
   sel('[name=regra_participacao]').value = 'manter_responsaveis'; // nunca a de substituir
   sel('[name=regra_distribuicao]').value = 'todos';
   ```
2. **`remover_responsaveis`**: tarefas em `pxe[]`, `usuario_id=<id antigo>` (um por vez). Se
   `[name="pxe[]"]` vier vazio, leia os inputs cujo nome começa com `pxe`.

- Marcação: `fselect[i][valor]` guarda o id da tarefa; marque a caixa
  `input[name="fselect[i][select]"][value="1"]` **e** ponha `'1'` no oculto `fselect[i][select]`.
- Sequência por pasta: pesquisar a pasta, distribuir, pesquisar de novo, remover.
- Tarefa com dois antigos: adicione os dois destinos, depois remova só os antigos que não são
  destino.
- Piloto em uma tarefa antes do lote: as outras pessoas da tarefa têm de continuar nela.
- Conferência rápida por pasta: coluna "Envolvidos" de `table.vj-table`. A final, pelo CSV.

Esse método não regrava a tarefa (data, horário, descrição e etiqueta ficam como estão). O de
`pxe.php` (`trocarTarefa`) regrava: veja `vios-cadastro-fluxos/automacao.md`.

## Tempo gasto

| Trabalho | Tempo |
|---|---|
| 550 pastas, responsável e auxiliar (21/08) | ~1h20 |
| 1.187 pastas, responsável e auxiliar (23/08) | ~1h |
| 1.147 prazos, lote na lista (23–24/08) | ~3h, com pausa à noite |
| 106 pastas e 46 prazos, com área (09/11) | uma manhã, com revisão e vinculadas |

## Saídas que valem guardar

- Planilha de controle com Status, Motivo e Feito em, atualizada a cada lote.
- Estado em JSON (antes, lote e log), relendo o VIOS antes de cada lote para não repetir trabalho.
- Revisão: CSVs do export, cruzamento de pastas e de prazos e um `RELATORIO.md`.
