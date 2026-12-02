function safeCell(value) {
  const text = value == null
    ? ''
    : Array.isArray(value)
      ? value.join('; ')
      : typeof value === 'object'
        ? Object.entries(value).map(([key, item]) => `${key}: ${item}`).join('; ')
        : String(value);
  return /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
}

function escapeCsv(value) {
  const text = safeCell(value);
  return `"${text.replaceAll('"', '""')}"`;
}

function xmlEscape(value) {
  return safeCell(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

export function responseRows(exportData) {
  const questions = exportData.survey.questions;
  return exportData.responses.map((response) => {
    const answers = new Map(
      response.answers.map((item) => [String(item.questionId), item.answer])
    );
    return [
      String(exportData.survey.title),
      String(response.responseId || ''),
      new Date(response.submittedAt).toISOString(),
      ...questions.map((question) => answers.get(String(question.id)) ?? '')
    ];
  });
}

export function serializeSurveyCsv(exportData) {
  const headers = ['Survey title', 'Response ID', 'Submitted at', ...exportData.survey.questions.map((question) => question.questionText)];
  return `\uFEFF${[headers, ...responseRows(exportData)]
    .map((row) => row.map(escapeCsv).join(','))
    .join('\r\n')}`;
}

export function serializeSurveyExcel(exportData) {
  const headers = ['Survey title', 'Response ID', 'Submitted at', ...exportData.survey.questions.map((question) => question.questionText)];
  const renderRow = (row) => `<Row>${row.map((value) =>
    `<Cell><Data ss:Type="String">${xmlEscape(value)}</Data></Cell>`
  ).join('')}</Row>`;
  return `<?xml version="1.0"?><?mso-application progid="Excel.Sheet"?>` +
    `<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" ` +
    `xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">` +
    `<Worksheet ss:Name="Responses"><Table>${[headers, ...responseRows(exportData)].map(renderRow).join('')}</Table></Worksheet></Workbook>`;
}

export async function downloadSurveyExport(format, exportData) {
  const { title, questions } = exportData.survey;
  const rows = responseRows(exportData);
  const filename = title.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'survey';

  if (format === 'csv') {
    downloadFile(serializeSurveyCsv(exportData), `${filename}-responses.csv`, 'text/csv;charset=utf-8');
    return;
  }

  if (format === 'excel') {
    downloadFile(serializeSurveyExcel(exportData), `${filename}-responses.xls`, 'application/vnd.ms-excel;charset=utf-8');
    return;
  }

  if (format === 'pdf') {
    const { jsPDF } = await import('jspdf');
    const document = new jsPDF();
    const margin = 14;
    const pageWidth = document.internal.pageSize.getWidth();
    const pageBottom = document.internal.pageSize.getHeight() - margin;
    let y = 18;
    document.setFontSize(16);
    const titleLines = document.splitTextToSize(title, pageWidth - margin * 2);
    document.text(titleLines, margin, y);
    y += titleLines.length * 8 + 5;

    rows.forEach((row, index) => {
      const sourceLines = [
        `Response ${row[1] || index + 1} - ${row[2]}`,
        ...questions.map((question, questionIndex) => {
          const value = row[questionIndex + 3];
          return `${question.questionText}: ${value === '' ? 'No answer' : safeCell(value)}`;
        })
      ];
      document.setFontSize(10);
      const lines = sourceLines.flatMap((line) =>
        document.splitTextToSize(String(line), pageWidth - margin * 2)
      );
      for (const line of lines) {
        if (y + 6 > pageBottom) {
          document.addPage();
          y = margin;
        }
        document.text(line, margin, y);
        y += 5.5;
      }
      if (y + 4 > pageBottom) {
        document.addPage();
        y = margin;
      }
      document.setDrawColor(225, 228, 235);
      document.line(margin, y - 2, pageWidth - margin, y - 2);
      y += 3;
    });

    if (!rows.length) {
      document.setFontSize(11);
      if (y + 6 > pageBottom) {
        document.addPage();
        y = margin;
      }
      document.text('No responses have been submitted.', margin, y);
    }
    document.save(`${filename}-responses.pdf`);
    return;
  }

  throw new Error(`Unsupported export format: ${format}`);
}

function downloadFile(content, filename, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
