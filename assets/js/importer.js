/* ==========================================================================
   Importador de Planilhas (.xlsx, .xls, .csv) via SheetJS
   Prioriza a coluna "Nome do Técnico" para a lista principal e remove
   linhas totalmente vazias da planilha BD EMPRESAS.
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

  return rows
    .map((row, idx) => {
      const keys = Object.keys(row);
      const findKey = (patterns) =>
        keys.find((key) => patterns.some((pat) => key.toLowerCase().includes(pat)));

      // >>> ALTERAR AQUI: Ordem de prioridade para identificar a coluna do técnico <<<
      const techKey = findKey(['nome do técnico', 'nome do tecnico', 'tecnico', 'técnico', 'profissional']);
      const natureKey = findKey(['natureza']);
      const compKey = findKey(['nome da empresa', 'empresa', 'razao', 'razão', 'prestadora']);
      const cnpjKey = findKey(['cnpj']);
      const contractKey = findKey(['contrato']);
      const statusKey = findKey(['situação', 'situacao', 'status']);
      const semaphoreKey = findKey(['semáforo', 'semaforo']);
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

      const technician = String(techKey ? row[techKey] : '').trim();
      const company = String(compKey ? row[compKey] : '').trim();

      return {
        id: `imp-${Date.now()}-${idx}`,
        technician,
        nature: String(natureKey ? row[natureKey] : '—').trim() || '—',
        company: company || 'Não informada',
        cnpj: String(cnpjKey ? row[cnpjKey] : '—').trim() || '—',
        contract: String(contractKey ? row[contractKey] : '—').trim() || '—',
        status: String(statusKey ? row[statusKey] : 'Sem situação').trim() || 'Sem situação',
        semaphore: String(semaphoreKey ? row[semaphoreKey] : '—').trim() || '—',
        chain: String(chainKey ? row[chainKey] : '—').trim() || '—',
        extra,
      };
    })
    .filter((rec) => rec.technician || rec.company !== 'Não informada');
}
