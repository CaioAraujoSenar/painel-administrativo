/* ==========================================================================
   Importador de Planilhas (.xlsx, .xls, .csv) via SheetJS
   ========================================================================== */

export function parseSpreadsheetBuffer(buffer) {
  if (typeof XLSX === 'undefined') {
    throw new Error('Biblioteca XLSX não carregada.');
  }
  const workbook = XLSX.read(buffer, { type: 'array' });
  const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json(firstSheet, { defval: '' });

  if (!rows.length) {
    return [];
  }

  return rows.map((row, idx) => {
    const keys = Object.keys(row);
    const findKey = (patterns) =>
      keys.find((key) => patterns.some((pat) => key.toLowerCase().includes(pat)));

    const techKey = findKey(['tecnico', 'técnico', 'consultor', 'instrutor', 'nome']);
    const compKey = findKey(['empresa', 'razao', 'razão', 'prestadora', 'fornecedor']);
    const cityKey = findKey(['municipio', 'município', 'cidade', 'uf']);
    const statKey = findKey(['situacao', 'situação', 'status']);

    const extra = {};
    keys.forEach((key) => {
      if (![techKey, compKey, cityKey, statKey].includes(key) && row[key] !== '') {
        extra[key] = row[key];
      }
    });

    return {
      id: `imp-${Date.now()}-${idx}`,
      technician: String(row[techKey] || `Registro ${idx + 1}`).trim(),
      company: String(row[compKey] || 'Não informada').trim(),
      city: String(row[cityKey] || '—').trim(),
      status: String(row[statKey] || 'Sem situação').trim(),
      extra,
    };
  });
}
