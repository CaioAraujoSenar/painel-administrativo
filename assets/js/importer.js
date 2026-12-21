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
    const natureKey = findKey(['natureza']);
    const compKey = findKey(['empresa', 'razao', 'razão', 'prestadora', 'fornecedor']);
    const cnpjKey = findKey(['cnpj']);
    const contractKey = findKey(['contrato']);
    const statusKey = findKey(['situacao', 'situação', 'status']);
    const semaphoreKey = findKey(['semaforo', 'semáforo']);
    const chainKey = findKey(['cadeia produtiva', 'cadeia']);

    const mappedKeys = new Set([
      techKey,
      natureKey,
      compKey,
      cnpjKey,
      contractKey,
      statusKey,
      semaphoreKey,
      chainKey,
    ].filter(Boolean));

    const extra = {};
    keys.forEach((key) => {
      if (!mappedKeys.has(key) && row[key] !== '') {
        extra[key] = row[key];
      }
    });

    return {
      id: `imp-${Date.now()}-${idx}`,
      technician: String(row[techKey] || `Registro ${idx + 1}`).trim(),
      nature: String(row[natureKey] || '—').trim(),
      company: String(row[compKey] || 'Não informada').trim(),
      cnpj: String(row[cnpjKey] || '—').trim(),
      contract: String(row[contractKey] || '—').trim(),
      status: String(row[statusKey] || 'Sem situação').trim(),
      semaphore: String(row[semaphoreKey] || '—').trim(),
      chain: String(row[chainKey] || '—').trim(),
      extra,
    };
  });
}
