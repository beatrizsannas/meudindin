// Relatórios em PDF dos Aulões (jsPDF + autotable por CDN). Reaproveita o visual do módulo Apostinha.
import { MARGEM, FUNDO, TEXTO, VERDE, criarDocumento, cabecalho, rodape } from './apostinhaPdf';
import {
  Aulao, Inscricao, ModalidadeInscricao, ROTULO_MODALIDADE, ROTULO_INSCRICAO, StatusPagamento, ativas, dataCurta,
  hoje, horario, mascaraTelefone, moeda, resumoFinanceiro,
} from './auloes';

export interface FiltroRelatorio {
  modalidade: 'todas' | ModalidadeInscricao;
  pagamento: 'todos' | StatusPagamento;
}

const nomeArquivo = (prefixo: string, a: Aulao) =>
  `${prefixo}_${a.titulo.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zA-Z0-9]+/g, '_')}_${hoje()}.pdf`;

const porNome = (l: Inscricao[]) => [...l].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));

const bloco = (doc: any, y: number, aulao: Aulao) => {
  doc.setTextColor(...TEXTO);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text(`${dataCurta(aulao.data)} · ${horario(aulao)} · ${ROTULO_MODALIDADE[aulao.modalidade]}`, MARGEM, y);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  const linhas = doc.splitTextToSize(`Disciplinas: ${aulao.disciplinas.join(', ')}`, doc.internal.pageSize.getWidth() - MARGEM * 2);
  doc.text(linhas, MARGEM, y + 5.5);
  return y + 5.5 + linhas.length * 4.5;
};

const quadros = (doc: any, y: number, itens: [string, string][]) => {
  const largura = (doc.internal.pageSize.getWidth() - MARGEM * 2 - (itens.length - 1) * 3) / itens.length;
  itens.forEach(([rotulo, valor], i) => {
    const x = MARGEM + i * (largura + 3);
    doc.setFillColor(...FUNDO);
    doc.roundedRect(x, y, largura, 18, 2, 2, 'F');
    doc.setTextColor(...TEXTO);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.text(rotulo, x + 4, y + 6);
    doc.setFontSize(12);
    doc.text(valor, x + 4, y + 14);
  });
  return y + 24;
};

const corPagamento = (d: any) => {
  if (d.section === 'body' && d.column.index === d.table.__colPag) {
    d.cell.styles.fontStyle = 'bold';
    d.cell.styles.textColor = d.cell.raw === 'Pago' ? VERDE : [153, 27, 27];
  }
};

export const pdfParticipantes = (aulao: Aulao, todas: Inscricao[], filtro: FiltroRelatorio) => {
  const doc = criarDocumento();
  cabecalho(doc, aulao.titulo, 'Relatório de participantes');

  const base = ativas(todas);
  const lista = porNome(base.filter(i =>
    (filtro.modalidade === 'todas' || i.modalidade === filtro.modalidade) &&
    (filtro.pagamento === 'todos' || i.status_pagamento === filtro.pagamento)));
  const geral = resumoFinanceiro(todas);

  let y = bloco(doc, 38, aulao) + 3;
  const aplicado = [
    filtro.modalidade !== 'todas' && `Modalidade: ${ROTULO_INSCRICAO[filtro.modalidade]}`,
    filtro.pagamento !== 'todos' && `Pagamento: ${filtro.pagamento === 'pago' ? 'Pagos' : 'Pendentes'}`,
  ].filter(Boolean).join(' · ');
  y = quadros(doc, y, [
    ['TOTAL DE INSCRITOS', String(geral.inscritos)],
    ['PRESENCIAIS', String(geral.presenciais)],
    ['ONLINE', String(geral.online)],
  ]);
  if (aplicado) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8.5);
    doc.setTextColor(90);
    doc.text(`Filtro aplicado: ${aplicado} (${lista.length} participantes listados)`, MARGEM, y - 2);
    y += 3;
  }

  const table: any = {
    startY: y,
    margin: { left: MARGEM, right: MARGEM, bottom: 14 },
    theme: 'striped',
    head: [['#', 'Participante', 'Telefone', 'Modalidade', 'Pagamento']],
    body: lista.map((p, i) => [i + 1, p.nome, mascaraTelefone(p.telefone), ROTULO_INSCRICAO[p.modalidade], p.status_pagamento === 'pago' ? 'Pago' : 'Pendente']),
    styles: { fontSize: 9, textColor: TEXTO },
    headStyles: { fillColor: VERDE, textColor: [255, 255, 255] },
    columnStyles: { 0: { cellWidth: 10 } },
    didParseCell: (d: any) => { d.table.__colPag = 4; corPagamento(d); },
  };
  doc.autoTable(table);
  if (!lista.length) {
    doc.setFontSize(9);
    doc.text('Nenhum participante para este filtro.', MARGEM, doc.lastAutoTable.finalY + 8);
  }

  rodape(doc);
  doc.save(nomeArquivo('Participantes', aulao));
};

export const pdfFinanceiro = (aulao: Aulao, todas: Inscricao[]) => {
  const doc = criarDocumento();
  cabecalho(doc, aulao.titulo, 'Relatório financeiro');
  const r = resumoFinanceiro(todas);

  let y = bloco(doc, 38, aulao) + 2;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(`Valor da inscrição: ${moeda(aulao.valor)} · Participantes: ${r.inscritos}${aulao.prazo_pagamento && aulao.valor > 0 ? ` · Pagamento até ${dataCurta(aulao.prazo_pagamento)}` : ''}`, MARGEM, y + 2);
  y = quadros(doc, y + 7, [
    ['TOTAL ESPERADO', moeda(r.esperado)],
    ['TOTAL RECEBIDO', moeda(r.recebido)],
    ['TOTAL PENDENTE', moeda(r.pendente)],
  ]);

  const linhas = porNome(ativas(todas));
  doc.autoTable({
    startY: y,
    margin: { left: MARGEM, right: MARGEM, bottom: 14 },
    theme: 'striped',
    head: [['Participante', 'Modalidade', 'Valor', 'Pagamento', 'Data']],
    body: linhas.map(p => [p.nome, ROTULO_INSCRICAO[p.modalidade], moeda(p.valor), p.status_pagamento === 'pago' ? 'Pago' : 'Pendente', p.data_pagamento ? dataCurta(p.data_pagamento) : '—']),
    foot: [['Total', '', moeda(r.esperado), `Pagos: ${r.pagos.length} · Pendentes: ${r.pendentes.length}`, '']],
    styles: { fontSize: 9, textColor: TEXTO },
    headStyles: { fillColor: VERDE, textColor: [255, 255, 255] },
    footStyles: { fillColor: FUNDO, textColor: TEXTO, fontStyle: 'bold' },
    showFoot: 'lastPage',
    didParseCell: (d: any) => { d.table.__colPag = 3; corPagamento(d); },
  });

  rodape(doc);
  doc.save(nomeArquivo('Financeiro', aulao));
};
