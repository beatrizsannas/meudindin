// Relatórios em PDF da Apostinha (jsPDF + autotable, carregados por CDN em index.html).
import { Bolao, Participante, dataBR, doisDigitos, hoje, moeda, ordenarDezenas, resumoFinanceiro } from './apostinha';

export type RGB = [number, number, number];
export const MARGEM = 14;
export const VERDE_ESCURO: RGB = [16, 34, 23];
export const VERDE: RGB = [27, 109, 47];
export const TEXTO: RGB = [30, 30, 30];
export const BORDA: RGB = [200, 212, 204];
export const FUNDO: RGB = [240, 245, 242];

export const criarDocumento = () => {
  const jsPDF = (window as any).jspdf?.jsPDF || (window as any).jsPDF;
  if (!jsPDF) throw new Error('Biblioteca de PDF não carregada. Recarregue a página.');
  return new jsPDF();
};

export const cabecalho = (doc: any, titulo: string, subtitulo: string) => {
  const largura = doc.internal.pageSize.getWidth();
  doc.setFillColor(...VERDE_ESCURO);
  doc.rect(0, 0, largura, 28, 'F');
  doc.setFillColor(...VERDE);
  doc.rect(0, 28, largura, 1.5, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text('Meu Dindin', MARGEM, 12);
  doc.setFontSize(11);
  doc.text(titulo, MARGEM, 21);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text(subtitulo, largura - MARGEM, 21, { align: 'right' });
  doc.text(`Gerado em: ${new Date().toLocaleString('pt-BR')}`, largura - MARGEM, 12, { align: 'right' });
};

export const rodape = (doc: any) => {
  const total = doc.internal.getNumberOfPages();
  const largura = doc.internal.pageSize.getWidth();
  const altura = doc.internal.pageSize.getHeight();
  for (let i = 1; i <= total; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(110);
    doc.text('Documento gerado pelo Meu Dindin', MARGEM, altura - 7);
    doc.text(`Página ${i} de ${total}`, largura - MARGEM, altura - 7, { align: 'right' });
  }
};

const nomeArquivo = (prefixo: string, bolao: Bolao) =>
  `${prefixo}_${bolao.titulo.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zA-Z0-9]+/g, '_')}_${hoje()}.pdf`;

const porNome = (participantes: Participante[]) =>
  [...participantes].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));

export const pdfApostas = (bolao: Bolao, participantes: Participante[]) => {
  const doc = criarDocumento();
  const resumo = resumoFinanceiro(participantes);
  cabecalho(doc, bolao.titulo, 'Todas as apostas');

  doc.setTextColor(...TEXTO);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text(`Total geral: ${resumo.apostas} apostas · ${resumo.participantes} participantes · ${moeda(resumo.esperado)}`, MARGEM, 38);

  let y = 43;
  for (const p of porNome(participantes)) {
    // evita deixar o nome sozinho no fim da página
    if (y > doc.internal.pageSize.getHeight() - 40) { doc.addPage(); y = 14; }
    doc.autoTable({
      startY: y,
      margin: { left: MARGEM, right: MARGEM, bottom: 14 },
      theme: 'grid',
      head: [
        [{ content: `${p.nome}  —  ${p.quantidade_apostas} apostas  —  ${moeda(p.valor_total)}`, colSpan: 8, styles: { halign: 'left' } }],
      ],
      body: p.apostas.map(a => [`Aposta ${doisDigitos(a.numero)}`, ...ordenarDezenas(a.dezenas), '']),
      styles: { fontSize: 11, cellPadding: 1.8, halign: 'center', valign: 'middle', lineColor: BORDA, lineWidth: 0.2, textColor: TEXTO, font: 'courier', fontStyle: 'bold' },
      headStyles: { fillColor: VERDE, textColor: [255, 255, 255], font: 'helvetica', fontSize: 9.5 },
      columnStyles: { 0: { font: 'helvetica', fontStyle: 'normal', fontSize: 8.5, halign: 'left', cellWidth: 30 }, 7: { cellWidth: 12 } },
      // quadrado para marcar o jogo já registrado na lotérica
      didDrawCell: (d: any) => {
        if (d.section === 'body' && d.column.index === 7) {
          doc.setDrawColor(90);
          doc.rect(d.cell.x + d.cell.width / 2 - 1.8, d.cell.y + d.cell.height / 2 - 1.8, 3.6, 3.6);
        }
      },
    });
    y = doc.lastAutoTable.finalY + 6;
  }

  rodape(doc);
  doc.save(nomeArquivo('Apostas', bolao));
};

export const pdfFinanceiro = (bolao: Bolao, participantes: Participante[]) => {
  const doc = criarDocumento();
  const resumo = resumoFinanceiro(participantes);
  cabecalho(doc, bolao.titulo, 'Controle financeiro');

  const largura = (doc.internal.pageSize.getWidth() - MARGEM * 2 - 6) / 3;
  [
    ['TOTAL ARRECADADO', resumo.recebido],
    ['TOTAL PENDENTE', resumo.pendente],
    ['TOTAL ESPERADO', resumo.esperado],
  ].forEach(([rotulo, valor], i) => {
    const x = MARGEM + i * (largura + 3);
    doc.setFillColor(...FUNDO);
    doc.roundedRect(x, 36, largura, 18, 2, 2, 'F');
    doc.setTextColor(...TEXTO);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.text(rotulo as string, x + 4, 42);
    doc.setFontSize(13);
    doc.text(moeda(valor as number), x + 4, 50);
  });

  doc.autoTable({
    startY: 60,
    margin: { left: MARGEM, right: MARGEM, bottom: 14 },
    theme: 'striped',
    head: [['Participante', 'Apostas', 'Valor devido', 'Pagamento', 'Data']],
    body: porNome(participantes).map(p => [
      p.nome,
      p.quantidade_apostas,
      moeda(p.valor_total),
      p.status_pagamento === 'pago' ? 'Pago' : 'Pendente',
      p.data_pagamento ? dataBR(p.data_pagamento) : '—',
    ]),
    foot: [['Total', resumo.apostas, moeda(resumo.esperado), `Pagos: ${resumo.pagos.length} · Pendentes: ${resumo.pendentes.length}`, '']],
    styles: { fontSize: 9, textColor: TEXTO },
    headStyles: { fillColor: VERDE, textColor: [255, 255, 255] },
    footStyles: { fillColor: FUNDO, textColor: TEXTO, fontStyle: 'bold' },
    showFoot: 'lastPage',
    didParseCell: (d: any) => {
      if (d.section === 'body' && d.column.index === 3) {
        d.cell.styles.fontStyle = 'bold';
        d.cell.styles.textColor = d.cell.raw === 'Pago' ? VERDE : [153, 27, 27];
      }
    },
  });

  rodape(doc);
  doc.save(nomeArquivo('Financeiro', bolao));
};
