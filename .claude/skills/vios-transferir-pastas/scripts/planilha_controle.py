#!/usr/bin/env python3
"""Monta a planilha de controle de uma troca de responsáveis no VIOS (pastas + prazos).

Baseado no controle da redistribuição trabalhista de 20/08/2026 (2.080 pastas e 4.716 prazos
analisados) e na transferência de área de 09/11/2026. Não grava nada no VIOS: só classifica o
que muda e o que fica, para o usuário aprovar antes do lote.

Entradas
  --pastas   xlsx ou csv com uma linha por pasta: CI, responsável atual, auxiliar atual,
             novo responsável e novo auxiliar (a "dupla" ou "revisor"). Nomes completos, como no VIOS.
  --tarefas  CSV do export de tarefas pendentes (pxe-lista, tprel=csv): latin-1, separador ";".
             Opcional; sem ele a planilha sai só com as pastas.
  --modo     cirurgico (padrão): redistribuição dentro da mesma área. No prazo, sai só o nome do
             responsável ou do auxiliar antigo da pasta cujo papel mudou; entra o novo; o resto fica.
             area: a pasta muda de área ou departamento. O prazo segue o fluxo enviar/revisar/
             protocolar (veja SKILL.md) e só quem está em --manter fica além da dupla nova.
  --manter   nome que nunca sai de um prazo (equipe de Operações Legais / Controladoria).
             Repita a opção para cada pessoa.
  --protocolar-com  modo area: quem acompanha o responsável novo no 3. PROTOCOLAR.
  --saida    xlsx de saída.

Uso
  python3 -E planilha_controle.py --pastas base.xlsx --tarefas lista-de-tarefas.csv \
      --manter "Nome da Pessoa de Ops" --manter "Outra Pessoa" --saida controle.xlsx

Os nomes das colunas da planilha de pastas têm padrão (os da base de 20/08/2026) e podem ser
trocados com --col-ci, --col-resp, --col-aux, --col-novo-resp, --col-novo-aux e --col-grupo.
"""

import argparse
import csv
import re
import sys
import unicodedata
from collections import Counter
from datetime import datetime
from pathlib import Path

try:
    from openpyxl import Workbook, load_workbook
    from openpyxl.styles import Alignment, Font, PatternFill
    from openpyxl.utils import get_column_letter
    from openpyxl.worksheet.datavalidation import DataValidation
except ImportError:  # pragma: no cover
    sys.exit("Falta o openpyxl: pip3 install openpyxl (com python3 -I o pacote do usuário não carrega; use python3 -E)")

CORTE = {
    "nada": "Nada muda",
    "so_auxiliar": "Só auxiliar",
    "so_responsavel": "Só responsável",
    "ambos": "Responsável + auxiliar",
}
STATUS = '"Pendente,Feito,Não feito"'

CAB = Font(bold=True, color="FFFFFF")
CAB_FUNDO = PatternFill("solid", fgColor="1F4E79")
COR = {
    "cinza": PatternFill("solid", fgColor="D9D9D9"),
    "laranja": PatternFill("solid", fgColor="FCE4D6"),
    "azul": PatternFill("solid", fgColor="DDEBF7"),
    "verde": PatternFill("solid", fgColor="E2EFDA"),
    "amarelo": PatternFill("solid", fgColor="FFF2CC"),
}
COR_CORTE = {"nada": "cinza", "so_auxiliar": "laranja", "so_responsavel": "azul", "ambos": "verde"}


def limpar(v):
    """Tira o ="..." que o VIOS põe nos números do CSV e espaços sobrando."""
    if v is None:
        return ""
    v = str(v).strip()
    if v.startswith('="') and v.endswith('"'):
        v = v[2:-1]
    return " ".join(v.split())


def chave(nome):
    """Compara nomes sem diferença de caixa, acento ou espaço."""
    n = unicodedata.normalize("NFKD", nome or "")
    n = "".join(c for c in n if not unicodedata.combining(c))
    return " ".join(n.casefold().split())


def nomes(texto):
    partes = re.split(r"\s*[|;/]\s*", texto or "")
    return [p for p in (limpar(p) for p in partes) if p]


def juntar(lista):
    return " | ".join(lista)


def ler_tabela(caminho):
    caminho = Path(caminho)
    if caminho.suffix.lower() in (".xlsx", ".xlsm"):
        wb = load_workbook(caminho, read_only=True, data_only=True)
        ws = wb.active
        linhas = list(ws.iter_rows(values_only=True))
        cab = [limpar(c) for c in linhas[0]]
        return [dict(zip(cab, (limpar(c) for c in l))) for l in linhas[1:] if any(l)]
    for enc in ("utf-8-sig", "latin-1"):
        try:
            with caminho.open(encoding=enc, newline="") as f:
                amostra = f.read(4096)
                f.seek(0)
                sep = ";" if amostra.count(";") >= amostra.count(",") else ","
                return [{limpar(k): limpar(v) for k, v in l.items()} for l in csv.DictReader(f, delimiter=sep)]
        except UnicodeDecodeError:
            continue
    sys.exit(f"Não consegui ler {caminho}")


def coluna(linha, nome):
    if nome in linha:
        return linha[nome]
    alvo = chave(nome)
    for k, v in linha.items():
        if chave(k) == alvo:
            return v
    raise KeyError(nome)


def corte_de(resp, aux, nresp, naux):
    mesmo_r = chave(resp) == chave(nresp) or not nresp
    mesmo_a = chave(aux) == chave(naux) or not naux
    if mesmo_r and mesmo_a:
        return "nada"
    if mesmo_r:
        return "so_auxiliar"
    if mesmo_a:
        return "so_responsavel"
    return "ambos"


def cabecalho(ws, nomes_col, larguras):
    for i, n in enumerate(nomes_col, 1):
        c = ws.cell(1, i, n)
        c.font, c.fill = CAB, CAB_FUNDO
        c.alignment = Alignment(vertical="center")
        ws.column_dimensions[get_column_letter(i)].width = larguras.get(n, 16)
    ws.freeze_panes = "A2"


def validar_status(ws, col, ultima):
    dv = DataValidation(type="list", formula1=STATUS, allow_blank=True)
    ws.add_data_validation(dv)
    letra = get_column_letter(col)
    dv.add(f"{letra}2:{letra}{max(ultima, 2)}")


def destino_cirurgico(info, quem, manter):
    """Troca só o nome antigo do papel que mudou. Devolve (trocar, entram, motivo_se_nada)."""
    tem_r = any(chave(n) == chave(info["resp"]) for n in quem)
    tem_a = any(chave(n) == chave(info["aux"]) for n in quem)
    muda_r = info["corte"] in ("so_responsavel", "ambos")
    muda_a = info["corte"] in ("so_auxiliar", "ambos")
    trocar, entram = [], []
    if tem_r and muda_r and chave(info["resp"]) not in manter:
        trocar.append(info["resp"])
        entram.append(info["nresp"])
    if tem_a and muda_a and chave(info["aux"]) not in manter:
        trocar.append(info["aux"])
        entram.append(info["naux"])
    if trocar:
        return trocar, entram, ""
    if info["corte"] == "nada":
        return [], [], "Pasta sem mudança: responsável e auxiliar já são o destino"
    if (tem_r and muda_r) or (tem_a and muda_a):
        return [], [], "O nome antigo é de Ops/Controladoria, que não sai do prazo"
    if not tem_r and not tem_a:
        return [], [], "Prazo não está com o responsável nem com o auxiliar antigo da pasta"
    return [], [], "Está com o responsável/auxiliar antigo, mas esse papel não muda nesta pasta"


def destino_area(info, quem, tarefa, manter, protocolar_com):
    """Fluxo de 09/11/2026: enviar → responsável; revisar → dupla; protocolar → responsável + Ops."""
    nresp, naux = info["nresp"], info["naux"]
    dupla = {chave(nresp), chave(naux)}
    if any(chave(n) in dupla for n in quem):
        return None, "Já está com alguém da dupla nova"
    fica = [n for n in quem if chave(n) in manter]
    if fica and len(fica) == len(quem):
        return None, "Só Ops/Controladoria: fica como está"
    t = tarefa.upper()
    if "REVISAR" in t:
        novos = [naux]
    elif "PROTOCOLAR" in t:
        novos = [nresp] + [p for p in protocolar_com if chave(p) not in {chave(nresp)}]
    else:
        de_fora = [n for n in quem if chave(n) not in manter]
        if len(de_fora) >= 2:
            novos = [nresp, naux]
        elif de_fora and chave(de_fora[0]) == chave(info["aux"]):
            novos = [naux]
        else:
            novos = [nresp]
    for n in fica:
        if chave(n) not in {chave(x) for x in novos}:
            novos.append(n)
    return novos, ""


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--pastas", required=True)
    ap.add_argument("--tarefas")
    ap.add_argument("--saida", required=True)
    ap.add_argument("--modo", choices=["cirurgico", "area"], default="cirurgico")
    ap.add_argument("--manter", action="append", default=[])
    ap.add_argument("--protocolar-com", action="append", default=[])
    ap.add_argument("--col-ci", default="CI")
    ap.add_argument("--col-resp", default="Advogado responsável")
    ap.add_argument("--col-aux", default="Auxiliares")
    ap.add_argument("--col-novo-resp", default="NOVO RESPONSÁVEL")
    ap.add_argument("--col-novo-aux", default="NOVO REVISOR")
    ap.add_argument("--col-grupo", default="Grupo do Cliente")
    a = ap.parse_args()

    manter = {chave(n) for n in a.manter}
    base, avisos, pastas_out = {}, [], []
    stats_p = Counter()
    for i, l in enumerate(ler_tabela(a.pastas), 2):
        try:
            ci = coluna(l, a.col_ci)
            info = {
                "resp": coluna(l, a.col_resp),
                "aux": coluna(l, a.col_aux),
                "nresp": coluna(l, a.col_novo_resp),
                "naux": coluna(l, a.col_novo_aux),
            }
        except KeyError as e:
            sys.exit(f"Coluna {e} não está na planilha de pastas. Colunas: {list(l)}")
        try:
            info["grupo"] = coluna(l, a.col_grupo)
        except KeyError:
            info["grupo"] = ""
        if not ci:
            continue
        if ci in base:
            avisos.append(f"CI {ci} repetido na planilha (linha {i}); valeu a primeira")
            continue
        info["corte"] = corte_de(info["resp"], info["aux"], info["nresp"], info["naux"])
        base[ci] = info
        stats_p[info["corte"]] += 1
        acao = {
            "nada": "—",
            "so_auxiliar": "Adicionar o auxiliar novo e remover o antigo",
            "so_responsavel": "Trocar o advogado responsável (distribuir_tarefas = Não)",
            "ambos": "Trocar o responsável e o auxiliar",
        }[info["corte"]]
        parada = info["corte"] == "nada" and a.modo == "cirurgico"
        if a.modo == "area":
            acao = "Departamento e área" + ("" if info["corte"] == "nada" else "; " + acao[0].lower() + acao[1:])
        pastas_out.append([
            ci, info["grupo"], info["resp"], info["aux"], info["nresp"], info["naux"],
            CORTE[info["corte"]], acao,
            "Não feito" if parada else "Pendente",
            "Sem mudança" if parada else "", None,
        ])

    tarefas_out, stats_t = [], Counter()
    vistos = Counter()
    if a.tarefas:
        for l in ler_tabela(a.tarefas):
            ci_proc = l.get("CI do Processo", "")
            if not ci_proc:
                continue
            tarefa = l.get("Tarefa", "")
            quem = nomes(l.get("Responsáveis", ""))
            for n in quem:
                vistos[chave(n)] += 1
            info = base.get(ci_proc)
            trocar, entram, novos, motivo = [], [], None, ""
            if not info:
                motivo, cor, tipo = "Pasta fora da planilha", "cinza", "fora"
            elif a.modo == "cirurgico":
                trocar, entram, motivo = destino_cirurgico(info, quem, manter)
                if trocar:
                    sai = {chave(n) for n in trocar}
                    novos = [n for n in quem if chave(n) not in sai]
                    for n in entram:
                        if chave(n) not in {chave(x) for x in novos}:
                            novos.append(n)
                    cor, tipo = "verde", "trocar"
                else:
                    cor, tipo = ("amarelo" if "Ops" in motivo else "cinza"), "fica"
            else:
                novos, motivo = destino_area(info, quem, tarefa, manter, a.protocolar_com)
                if novos is not None and {chave(n) for n in novos} == {chave(n) for n in quem}:
                    novos, motivo = None, "Responsáveis já são os do fluxo novo"
                if novos is not None:
                    trocar = [n for n in quem if chave(n) not in {chave(x) for x in novos}]
                    entram = [n for n in novos if chave(n) not in {chave(x) for x in quem}]
                    cor, tipo = "verde", "trocar"
                else:
                    cor, tipo = "cinza", "fica"
            stats_t[tipo if tipo != "fica" else motivo] += 1
            acao = "—"
            if novos is not None:
                acao = "Sai " + (juntar(trocar) or "ninguém") + " · entra " + (juntar(entram) or "ninguém")
            tarefas_out.append(([
                l.get("CI", ""), ci_proc, l.get("Grupo Cliente", "") or (info or {}).get("grupo", ""),
                tarefa, l.get("Data para conclusão", ""), l.get("Data limite", ""), l.get("Horário", ""),
                l.get("Responsáveis", ""), CORTE[info["corte"]] if info else "Fora da planilha",
                "Sim" if "REVISAR" in tarefa.upper() else "Não",
                juntar(novos) if novos is not None else "", acao,
                "Pendente" if novos is not None else "Não feito", motivo, None,
            ], cor))

    # Nomes da planilha que nunca aparecem nos prazos: grafia diferente da do VIOS?
    if a.tarefas:
        for ci, info in base.items():
            for papel in ("resp", "aux"):
                n = info[papel]
                if n and info["corte"] != "nada" and vistos[chave(n)] == 0 and chave(n) not in manter:
                    avisos.append(f"'{n}' (CI {ci}) não aparece em nenhum prazo do CSV: confira a grafia")
        avisos = list(dict.fromkeys(avisos))

    wb = Workbook()
    wr = wb.active
    wr.title = "RESUMO"
    wr["A1"] = "Controle da troca de responsáveis no VIOS"
    wr["A1"].font = Font(bold=True, size=15)
    wr["A2"] = f"Gerado em {datetime.now():%d/%m/%Y %H:%M} · modo {a.modo} · {Path(a.pastas).name}"
    wr["A2"].font = Font(italic=True, color="666666")
    r = 4
    wr.cell(r, 1, "Pastas").font = Font(bold=True, size=12)
    for k, rot in CORTE.items():
        r += 1
        wr.cell(r, 1, rot)
        wr.cell(r, 2, stats_p[k])
    r += 1
    wr.cell(r, 1, "Total").font = Font(bold=True)
    wr.cell(r, 2, sum(stats_p.values())).font = Font(bold=True)
    if a.tarefas:
        r += 2
        wr.cell(r, 1, "Prazos").font = Font(bold=True, size=12)
        for k, v in sorted(stats_t.items(), key=lambda x: -x[1]):
            r += 1
            wr.cell(r, 1, {"trocar": "Trocar", "fora": "Pasta fora da planilha"}.get(k, k))
            wr.cell(r, 2, v)
    if avisos:
        r += 2
        wr.cell(r, 1, "Avisos").font = Font(bold=True, size=12, color="C00000")
        for av in avisos:
            r += 1
            wr.cell(r, 1, av)
    wr.column_dimensions["A"].width = 80
    wr.column_dimensions["B"].width = 12

    wp = wb.create_sheet("Pastas")
    cab_p = ["CI", "Grupo", "Responsável atual", "Auxiliar atual", "Novo responsável", "Novo auxiliar",
             "Corte", "Ação pasta", "Status pasta", "Motivo pasta", "Feito em pasta"]
    cabecalho(wp, cab_p, {"Grupo": 22, "Responsável atual": 28, "Auxiliar atual": 28, "Novo responsável": 28,
                          "Novo auxiliar": 28, "Corte": 22, "Ação pasta": 50, "Motivo pasta": 40})
    for i, linha in enumerate(pastas_out, 2):
        for j, v in enumerate(linha, 1):
            wp.cell(i, j, v)
        corte_k = next(k for k, rot in CORTE.items() if rot == linha[6])
        wp.cell(i, 7).fill = COR[COR_CORTE[corte_k]]
    wp.auto_filter.ref = f"A1:{get_column_letter(len(cab_p))}{max(len(pastas_out) + 1, 2)}"
    validar_status(wp, cab_p.index("Status pasta") + 1, len(pastas_out) + 1)

    if a.tarefas:
        wt = wb.create_sheet("Prazos")
        cab_t = ["CI tarefa", "CI processo", "Grupo", "Tarefa", "Data conclusão", "Data limite", "Horário",
                 "Responsáveis atuais", "Corte da pasta", "É REVISAR", "Responsáveis novos", "Ação prazo",
                 "Status prazo", "Motivo prazo", "Feito em prazo"]
        cabecalho(wt, cab_t, {"Grupo": 22, "Tarefa": 42, "Responsáveis atuais": 40, "Corte da pasta": 22,
                              "Responsáveis novos": 40, "Ação prazo": 60, "Motivo prazo": 55})
        for i, (linha, cor) in enumerate(tarefas_out, 2):
            for j, v in enumerate(linha, 1):
                wt.cell(i, j, v)
            for j in (9, 11, 13):
                wt.cell(i, j).fill = COR[cor]
        wt.auto_filter.ref = f"A1:{get_column_letter(len(cab_t))}{max(len(tarefas_out) + 1, 2)}"
        validar_status(wt, cab_t.index("Status prazo") + 1, len(tarefas_out) + 1)

    wb.save(a.saida)
    print(f"Pastas: {dict(stats_p)}")
    if a.tarefas:
        print(f"Prazos: {dict(stats_t)}")
    for av in avisos[:20]:
        print("AVISO:", av)
    print("Salvo em", a.saida)


if __name__ == "__main__":
    main()
