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
      // Respeita a ordem de prioridade: 1º nome exato da coluna, 2º nome que contém o termo.
      // Assim "ID_TECNICO" nunca é confundido com "Nome do Técnico", em qualquer ordem de colunas.
      const findKey = (patterns) => {
        const norm = (key) => key.toLowerCase().trim();
        for (const pat of patterns) {
          const exact = keys.find((key) => norm(key) === pat);
          if (exact) return exact;
        }
        for (const pat of patterns) {
          const partial = keys.find((key) => norm(key).includes(pat));
          if (partial) return partial;
        }
        return undefined;
      };

      // >>> ALTERAR AQUI: Ordem de prioridade para identificar a coluna do técnico <<<
      const techKey = findKey(['nome do técnico', 'nome do tecnico', 'tecnico', 'técnico', 'profissional']);
      const natureKey = findKey(['natureza']);
      const compKey = findKey(['nome da empresa', 'empresa', 'razao', 'razão', 'prestadora']);
      const cnpjKey = findKey(['cnpj']);
      const contractKey = findKey(['contrato']);
      const statusKey = findKey(['situação', 'situacao', 'status']);
      const semaphoreKey = findKey(['semáforo', 'semaforo']);
      const chainKey = findKey(['cadeia produtiva atual', 'cadeia produtiva', 'cadeia']);
      const supervisorKey = findKey(['supervisor']);
      const emailKey = findKey(['e-mail', 'email']);
      const serviceOrderKey = findKey(['ordem de serviço', 'ordem de servico']);
      const driveKey = findKey(['pasta no drive', 'pasta drive', 'drive']);

      const mappedKeys = new Set([
        techKey,
        natureKey,
        compKey,
        cnpjKey,
        contractKey,
        statusKey,
        semaphoreKey,
        chainKey,
        supervisorKey,
        emailKey,
        serviceOrderKey,
        driveKey,
      ].filter(Boolean));

      const extra = {};
      keys.forEach((key) => {
        if (!mappedKeys.has(key) && row[key] !== '') {
          extra[key] = row[key];
        }
      });

      const technician = String(techKey ? row[techKey] : '').replace(/\s+/g, ' ').trim();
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
        supervisor: String(supervisorKey ? row[supervisorKey] : '')
          .split(',')
          .map((name) => name.trim())
          .filter(Boolean)
          .join(', '),
        email: String(emailKey ? row[emailKey] : '').trim(),
        serviceOrder: String(serviceOrderKey ? row[serviceOrderKey] : '').trim(),
        driveUrl: String(driveKey ? row[driveKey] : '').trim(),
        extra,
      };
    })
    .filter((rec) => rec.technician || rec.company !== 'Não informada');
}
