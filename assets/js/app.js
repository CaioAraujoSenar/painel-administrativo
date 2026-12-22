/* ==========================================================================
   Controlador Principal da Aplicação — SENAR-PA
   Arquitetura modular (ES Modules) com comentários de manutenção sênior.
   ========================================================================== */

import { loadState, saveState, createDefaultState, loadBdEmpresas } from './store.js';
import { parseSpreadsheetBuffer } from './importer.js';

// Endpoint institucional do Google Apps Script (Memorandos e Ofícios -> Drive)
const DRIVE_UPLOAD_ENDPOINT =
  'https://script.google.com/macros/s/AKfycbzAlhWq5E6Mbbc3D_s8ebe0Q9EK-PBaIkwRH1lNnTpHkCLSQJd44rbKkKad5zVqE7fb/exec';

let state = loadState();
let bdData = null;
let bdChart = null;
let activeDraftOfficeId = null;

// Cache em memória apenas para pré-visualizar arquivos locais na sessão atual
const localPreviewCache = new Map();

function showToast(message, type = 'success') {
  const container = document.getElementById('toast-container');
  const el = document.createElement('div');
  el.className = `toast-item ${
    type === 'warn'
      ? 'bg-amber-900 text-amber-50 border-amber-400'
      : 'bg-senar-dark text-white border-senar-light'
  }`;
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => el.remove(), 3500);
}

function getActiveProgram() {
  return state.programs.find((p) => p.id === state.activeProgramId) || state.programs[0];
}

function getStatus(deadline, isComplete) {
  if (isComplete) {
    return { label: 'Assinado', cls: 'bg-emerald-100 text-senar-dark border-emerald-300' };
  }
  const today = new Date().toISOString().slice(0, 10);
  if (deadline && deadline < today) {
    return { label: 'Vencido', cls: 'bg-red-100 text-red-800 border-red-300' };
  }
  return { label: 'Em Tramitação', cls: 'bg-amber-100 text-amber-900 border-amber-300' };
}

function persistAndRender() {
  if (!saveState(state)) {
    showToast('Aviso: armazenamento local indisponível.', 'warn');
  }
  renderAll();
}

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      resolve(result.split(',')[1] || '');
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

/**
 * Envia o arquivo anexado para a pasta correta no Google Drive via Apps Script.
 * Usa text/plain para evitar preflight CORS bloqueado pelo Apps Script.
 */
async function uploadDocumentToDrive(docType, file, recordId) {
  if (!file) return null;

  const localUrl = URL.createObjectURL(file);
  localPreviewCache.set(recordId, { url: localUrl, mime: file.type, name: file.name });

  try {
    const base64 = await fileToBase64(file);
    const response = await fetch(DRIVE_UPLOAD_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        tipo: docType,
        fileName: file.name,
        mimeType: file.type || 'application/pdf',
        fileBase64: base64,
      }),
    });

    const rawText = await response.text();
    let data;
    try {
      data = JSON.parse(rawText);
    } catch {
      throw new Error('Resposta inválida do Apps Script (verifique implantação e permissões).');
    }

    if (data.status !== 'ok') {
      throw new Error(data.mensagem || 'Falha no upload para o Drive.');
    }

    showToast(`Documento "${file.name}" salvo no Google Drive!`);
    return {
      fileId: data.fileId,
      fileName: data.fileName || file.name,
      previewUrl: data.previewUrl,
      viewUrl: data.viewUrl,
      uploadedToDrive: true,
    };
  } catch (err) {
    showToast(`Erro ao enviar ao Drive (${err.message}). Mantido apenas na sessão.`, 'warn');
    return {
      fileName: file.name,
      previewUrl: '',
      viewUrl: '',
      uploadedToDrive: false,
    };
  }
}

function openDocPreview(record, titlePrefix) {
  const modal = document.getElementById('doc-preview-modal');
  const titleEl = document.getElementById('doc-preview-title');
  const extLink = document.getElementById('doc-preview-external');
  const bodyEl = document.getElementById('doc-preview-body');

  const attachment = record?.attachment;
  const localCache = localPreviewCache.get(record?.id);

  titleEl.textContent = `${titlePrefix} — ${record?.code || ''} (${attachment?.fileName || 'Anexo'})`;

  if (attachment?.previewUrl) {
    extLink.href = attachment.viewUrl || attachment.previewUrl;
    extLink.classList.remove('hidden');
    bodyEl.innerHTML = `<iframe src="${attachment.previewUrl}" class="w-full h-full border-0" title="Pré-visualização do documento"></iframe>`;
  } else if (localCache?.url) {
    extLink.classList.add('hidden');
    if (localCache.mime.includes('image')) {
      bodyEl.innerHTML = `<div class="w-full h-full flex items-center justify-center p-4"><img src="${localCache.url}" alt="${localCache.name}" class="max-h-full max-w-full rounded-xl shadow" /></div>`;
    } else {
      bodyEl.innerHTML = `<iframe src="${localCache.url}" class="w-full h-full border-0" title="Pré-visualização local"></iframe>`;
    }
  } else {
    extLink.classList.add('hidden');
    bodyEl.innerHTML = `<div class="h-full flex items-center justify-center p-6 text-xs text-slate-600 text-center">Nenhum arquivo anexado ou sessão reiniciada. Se já foi enviado ao Drive, abra diretamente pela pasta institucional.</div>`;
  }

  modal.classList.remove('hidden');
}

function closeDocPreview() {
  document.getElementById('doc-preview-modal').classList.add('hidden');
  document.getElementById('doc-preview-body').innerHTML = '';
}

function switchTab(tab) {
  state.activeTab = tab;
  saveState(state);
  document.querySelectorAll('.tab-panel').forEach((panel) => {
    panel.classList.toggle('hidden', panel.id !== `tab-${tab}`);
  });
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    const active = btn.dataset.tab === tab;
    btn.className = active
      ? 'tab-btn px-4 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold bg-senar-green text-white shadow-sm transition cursor-pointer'
      : 'tab-btn px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold bg-white text-slate-600 border border-slate-200 hover:bg-senar-mint hover:text-senar-dark transition cursor-pointer';
  });
  renderActiveView();
}

function renderPrograms() {
  const select = document.getElementById('active-program-select');
  const prog = getActiveProgram();
  select.innerHTML = state.programs
    .map((p) => `<option value="${p.id}" ${p.id === prog.id ? 'selected' : ''}>${p.sigla} — ${p.name}</option>`)
    .join('');

  document.getElementById('active-program-pill').textContent = `Ativo: ${prog.sigla} · ${prog.name}`;

  document.getElementById('program-chips').innerHTML = state.programs
    .map((p) => {
      const active = p.id === prog.id;
      return `
        <div class="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-bold border ${
          active ? 'bg-senar-green text-white border-senar-green' : 'bg-senar-bg text-senar-ink border-slate-200'
        }">
          <button type="button" data-prog-select="${p.id}" class="cursor-pointer">${p.sigla}</button>
          ${
            state.programs.length > 1
              ? `<button type="button" data-prog-remove="${p.id}" class="opacity-70 hover:opacity-100 cursor-pointer">✕</button>`
              : ''
          }
        </div>
      `;
    })
    .join('');
}

function renderBdChart() {
  const canvas = document.getElementById('bdChartCanvas');
  if (!canvas || typeof Chart === 'undefined' || !bdData) return;
  if (bdChart) bdChart.destroy();

  const labels = bdData.situations.map((s) => s.label);
  const values = bdData.situations.map((s) => s.value);
  const colors = bdData.situations.map((s) => s.color);

  bdChart = new Chart(canvas, {
    type: state.chartType || 'bar',
    data: {
      labels,
      datasets: [{ label: 'Registros', data: values, backgroundColor: colors, borderRadius: state.chartType === 'bar' ? 8 : 0 }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: state.chartType !== 'bar', position: 'right' } },
      scales: state.chartType === 'bar' ? { y: { beginAtZero: true } } : {},
    },
  });
}

function renderOverview() {
  const prog = getActiveProgram();
  const memos = state.memos.filter((m) => m.programId === prog.id);
  const offices = state.offices.filter((o) => o.programId === prog.id);

  if (bdData?.meta) {
    document.getElementById('kpi-bd-total').textContent = bdData.meta.total;
    document.getElementById('kpi-bd-contracted').textContent = bdData.meta.contracted;
    document.getElementById('kpi-bd-terminated').textContent = bdData.meta.terminated;
    document.getElementById('kpi-bd-pending').textContent = bdData.meta.pending;
  }

  document.getElementById('overview-memos-count').textContent = memos.length;
  document.getElementById('overview-offices-count').textContent = offices.length;
  document.getElementById('overview-techs-count').textContent = state.technicians.length;

  document.getElementById('bd-breakdown-tbody').innerHTML = (bdData?.situations || [])
    .map((d) => `<tr><td class="py-1.5 text-slate-700">${d.label}</td><td class="py-1.5 text-right font-bold text-senar-dark">${d.value}</td></tr>`)
    .join('');

  renderBdChart();
}

function renderMemos() {
  const prog = getActiveProgram();
  const q = (document.getElementById('quick-search').value || '').toLowerCase();
  const statusFilter = document.getElementById('status-filter').value;
  const allProg = state.memos.filter((m) => m.programId === prog.id);
  const signed = allProg.filter((m) => m.sigs.company && m.sigs.coord && m.sigs.board).length;
  const today = new Date().toISOString().slice(0, 10);
  const overdue = allProg.filter(
    (m) => !(m.sigs.company && m.sigs.coord && m.sigs.board) && m.deadline && m.deadline < today
  ).length;

  document.getElementById('memo-kpis').innerHTML = [
    ['Total (Programa)', allProg.length, 'text-senar-dark'],
    ['Assinados (3/3)', signed, 'text-senar-green'],
    ['Em Tramitação', Math.max(0, allProg.length - signed - overdue), 'text-amber-700'],
    ['Vencidos', overdue, 'text-rose-700'],
  ]
    .map(
      ([label, value, color]) =>
        `<div class="card-surface p-4"><div class="text-[11px] font-bold uppercase text-slate-500">${label}</div><div class="text-2xl font-extrabold ${color} tabular-nums mt-1">${value}</div></div>`
    )
    .join('');

  const rows = allProg.filter((m) => {
    const isComp = m.sigs.company && m.sigs.coord && m.sigs.board;
    const st = getStatus(m.deadline, isComp).label;
    if (statusFilter !== 'ALL' && st !== statusFilter) return false;
    return !q || `${m.code} ${m.requester} ${m.company} ${m.subject || ''} ${m.notes}`.toLowerCase().includes(q);
  });

  // Colunas exatas: Nº | Setor / Destino | Assunto | Prazo | Status | Ações
  document.getElementById('memos-tbody').innerHTML = rows.length
    ? rows
        .map((m) => {
          const isComp = m.sigs.company && m.sigs.coord && m.sigs.board;
          const st = getStatus(m.deadline, isComp);
          const sigBtn = (key, label) =>
            `<button type="button" data-memo-sig="${m.id}:${key}" class="px-1.5 py-0.5 rounded text-[10px] font-bold border cursor-pointer ${
              m.sigs[key] ? 'bg-senar-green text-white border-senar-green' : 'bg-white text-slate-600 border-slate-300'
            }">${m.sigs[key] ? '✓ ' : ''}${label}</button>`;

          const hasDoc = Boolean(m.attachment?.previewUrl || localPreviewCache.has(m.id));

          return `
            <tr>
              <td class="py-2.5 px-3 font-mono font-bold text-senar-dark">${m.code}</td>
              <td class="py-2.5 px-3">
                <div class="font-semibold">${m.requester}</div>
                <div class="text-[11px] text-slate-500">${m.company}</div>
              </td>
              <td class="py-2.5 px-3">
                <div class="font-medium text-senar-ink">${m.subject || m.notes || '—'}</div>
                ${m.attachment?.fileName ? `<div class="text-[10px] text-senar-green font-semibold">📎 ${m.attachment.fileName}</div>` : ''}
              </td>
              <td class="py-2.5 px-3 font-mono tabular-nums">${m.deadline || '—'}</td>
              <td class="py-2.5 px-3 space-y-1">
                <span class="inline-block px-2 py-0.5 rounded-full text-[10px] font-bold border ${st.cls}">${st.label}</span>
                <div class="flex flex-wrap gap-1">${sigBtn('company', 'Emp')}${sigBtn('coord', 'Coord')}${sigBtn('board', 'Dir')}</div>
              </td>
              <td class="py-2.5 px-3 text-right whitespace-nowrap space-x-2">
                ${hasDoc ? `<button type="button" data-memo-view="${m.id}" class="text-senar-green font-bold hover:underline cursor-pointer">Ver</button>` : ''}
                <button type="button" data-memo-del="${m.id}" class="text-rose-700 font-bold hover:underline cursor-pointer">Excluir</button>
              </td>
            </tr>
          `;
        })
        .join('')
    : '<tr><td colspan="6" class="py-6 text-center text-slate-500">Nenhum memorando encontrado.</td></tr>';
}

function renderOffices() {
  const prog = getActiveProgram();
  const q = (document.getElementById('quick-search').value || '').toLowerCase();
  const statusFilter = document.getElementById('status-filter').value;
  const allProg = state.offices.filter((o) => o.programId === prog.id);
  const signed = allProg.filter((o) => o.sigs.superintendent && o.sigs.president).length;
  const today = new Date().toISOString().slice(0, 10);
  const overdue = allProg.filter(
    (o) => !(o.sigs.superintendent && o.sigs.president) && o.deadline && o.deadline < today
  ).length;

  document.getElementById('office-kpis').innerHTML = [
    ['Total (Programa)', allProg.length, 'text-senar-dark'],
    ['Assinados (2/2)', signed, 'text-senar-green'],
    ['Em Tramitação', Math.max(0, allProg.length - signed - overdue), 'text-amber-700'],
    ['Vencidos', overdue, 'text-rose-700'],
  ]
    .map(
      ([label, value, color]) =>
        `<div class="card-surface p-4"><div class="text-[11px] font-bold uppercase text-slate-500">${label}</div><div class="text-2xl font-extrabold ${color} tabular-nums mt-1">${value}</div></div>`
    )
    .join('');

  const rows = allProg.filter((o) => {
    const isComp = o.sigs.superintendent && o.sigs.president;
    const st = getStatus(o.deadline, isComp).label;
    if (statusFilter !== 'ALL' && st !== statusFilter) return false;
    return !q || `${o.code} ${o.recipient} ${o.subject}`.toLowerCase().includes(q);
  });

  document.getElementById('offices-tbody').innerHTML = rows.length
    ? rows
        .map((o) => {
          const isComp = o.sigs.superintendent && o.sigs.president;
          const st = getStatus(o.deadline, isComp);
          const sigBtn = (key, label) =>
            `<button type="button" data-office-sig="${o.id}:${key}" class="px-2 py-0.5 rounded text-[10px] font-bold border cursor-pointer ${
              o.sigs[key] ? 'bg-senar-green text-white border-senar-green' : 'bg-white text-slate-600 border-slate-300'
            }">${o.sigs[key] ? '✓ ' : ''}${label}</button>`;

          const hasDoc = Boolean(o.attachment?.previewUrl || localPreviewCache.has(o.id));

          return `
            <tr>
              <td class="py-2.5 px-3 font-mono font-bold text-senar-dark">${o.code}</td>
              <td class="py-2.5 px-3">
                <div class="font-semibold">${o.recipient}</div>
                <div class="text-[11px] text-slate-500">${o.subject}</div>
                ${o.attachment?.fileName ? `<div class="text-[10px] text-senar-green font-semibold">📎 ${o.attachment.fileName}</div>` : ''}
              </td>
              <td class="py-2.5 px-3 font-mono tabular-nums">${o.deadline || '—'}</td>
              <td class="py-2.5 px-3"><div class="flex flex-wrap gap-1">${sigBtn('superintendent', 'Sup')}${sigBtn('president', 'Pres')}</div></td>
              <td class="py-2.5 px-3"><span class="px-2 py-0.5 rounded-full text-[10px] font-bold border ${st.cls}">${st.label}</span></td>
              <td class="py-2.5 px-3 text-right whitespace-nowrap space-x-2">
                ${hasDoc ? `<button type="button" data-office-view="${o.id}" class="text-senar-green font-bold hover:underline cursor-pointer">Ver</button>` : ''}
                <button type="button" data-office-draft="${o.id}" class="text-senar-green font-bold hover:underline cursor-pointer">Minuta</button>
                <button type="button" data-office-del="${o.id}" class="text-rose-700 font-bold hover:underline cursor-pointer">Excluir</button>
              </td>
            </tr>
          `;
        })
        .join('')
    : '<tr><td colspan="6" class="py-6 text-center text-slate-500">Nenhum ofício encontrado.</td></tr>';
}

function getSemaphoreBadge(semaphore) {
  const s = String(semaphore || '').toLowerCase();
  if (s.includes('verde')) return 'bg-emerald-100 text-emerald-900 border-emerald-300';
  if (s.includes('amarel') || s.includes('aten')) return 'bg-amber-100 text-amber-900 border-amber-300';
  if (s.includes('vermel') || s.includes('crít') || s.includes('crit')) return 'bg-rose-100 text-rose-900 border-rose-300';
  return 'bg-slate-100 text-slate-700 border-slate-300';
}

function normalizeText(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function escapeHtml(value) {
  return String(value ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
  );
}

/** Ordem alfabética (pt-BR, ignora acentos e maiúsculas). Registros sem nome vão para o final. */
function compareTechnicians(a, b) {
  const nameA = String(a.technician || '').trim();
  const nameB = String(b.technician || '').trim();
  if (!nameA !== !nameB) return nameA ? -1 : 1;
  return (
    nameA.localeCompare(nameB, 'pt-BR', { sensitivity: 'base' }) ||
    String(a.company || '').localeCompare(String(b.company || ''), 'pt-BR', { sensitivity: 'base' })
  );
}

/** Botão com ícone de pasta. Só aceita links http(s); sem link, exibe o ícone desativado. */
function renderDriveFolderButton(driveUrl) {
  const icon =
    '<svg class="w-5 h-5 shrink-0" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M10 4H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-8l-2-2z"/></svg>';
  const url = String(driveUrl || '').trim();
  if (!/^https?:\/\//i.test(url)) {
    return `<span class="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-slate-100 text-slate-500 text-xs font-bold shrink-0" title="Preencha a coluna PASTA NO DRIVE no Notion">${icon}Sem pasta cadastrada</span>`;
  }
  return `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer" title="Abrir a pasta da empresa no Google Drive" class="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-senar-green hover:bg-senar-dark text-white text-xs font-extrabold transition shrink-0">${icon}Pasta no Drive ↗</a>`;
}

function renderTechnicians() {
  const techInput = document.getElementById('tech-search-input');
  const clearBtn = document.getElementById('tech-search-clear');
  const techQuery = normalizeText(techInput?.value || '');
  const globalQuery = normalizeText(document.getElementById('quick-search')?.value || '');

  if (clearBtn) clearBtn.classList.toggle('hidden', !techQuery);

  const list = state.technicians.filter((t) => {
    const techName = normalizeText(t.technician);
    if (techQuery && !techName.includes(techQuery)) return false;
    if (!globalQuery) return true;
    const hay = normalizeText(
      `${t.technician} ${t.nature || ''} ${t.company || ''} ${t.cnpj || ''} ${t.contract || ''} ${t.status || ''} ${t.semaphore || ''} ${t.chain || ''} ${t.supervisor || ''} ${t.email || ''} ${t.serviceOrder || ''}`
    );
    return hay.includes(globalQuery);
  }).sort(compareTechnicians);

  const countEl = document.getElementById('tech-filter-count');
  if (countEl) countEl.textContent = `${list.length} / ${state.technicians.length}`;

  document.getElementById('tech-list').innerHTML = list.length
    ? list
        .map((t) => {
          const active = t.id === state.selectedTechId;
          return `
            <button type="button" data-tech-select="${t.id}" class="w-full text-left p-3 rounded-xl border transition cursor-pointer ${
              active ? 'bg-senar-mint border-senar-green' : 'bg-white border-slate-200 hover:bg-senar-bg'
            }">
              <div class="font-bold text-xs text-senar-dark">${t.technician || 'Técnico não informado'}</div>
            </button>
          `;
        })
        .join('')
    : `<div class="p-4 text-xs text-slate-500">Nenhum técnico encontrado${techQuery ? ` para "${techInput.value.trim()}"` : ''}.</div>`;

  const selected = state.technicians.find((t) => t.id === state.selectedTechId) || list[0];
  const panel = document.getElementById('tech-detail-panel');
  if (!selected) {
    panel.innerHTML = 'Selecione um técnico na lista ao lado para visualizar os dados da empresa.';
    return;
  }

  const semCls = getSemaphoreBadge(selected.semaphore);
  const email = String(selected.email || '').trim();
  const fields = [
    ['SUPERVISOR', escapeHtml(selected.supervisor || 'Não informado')],
    ['NATUREZA', escapeHtml(selected.nature || '—')],
    ['NOME DA EMPRESA', escapeHtml(selected.company || '—')],
    ['CNPJ', escapeHtml(selected.cnpj || '—')],
    [
      'E-MAIL DA EMPRESA',
      email
        ? `<a href="mailto:${escapeHtml(email)}" class="text-senar-green hover:underline break-all">${escapeHtml(email)}</a>`
        : 'Não informado',
    ],
    ['CONTRATO', escapeHtml(selected.contract || '—')],
    ['ORDEM DE SERVIÇO', escapeHtml(selected.serviceOrder || 'Não informada')],
    ['SITUAÇÃO', escapeHtml(selected.status || '—')],
    ['SEMÁFORO', `<span class="inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-extrabold border ${semCls}">${escapeHtml(selected.semaphore || '—')}</span>`],
    ['CADEIA PRODUTIVA ATUAL', escapeHtml(selected.chain || '—')],
  ];

  panel.innerHTML = `
    <div class="space-y-4">
      <div class="border-b border-slate-200 pb-3 flex flex-wrap items-start justify-between gap-3">
        <div>
          <div class="text-[10px] font-bold uppercase tracking-wider text-senar-green">Informações do Técnico &amp; Empresa</div>
          <h4 class="text-lg font-extrabold text-senar-dark">${escapeHtml(selected.technician || 'Técnico não informado')}</h4>
        </div>
        ${renderDriveFolderButton(selected.driveUrl)}
      </div>
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
        ${fields
          .map(
            ([label, val]) => `
          <div class="rounded-xl bg-senar-bg p-3.5 border border-slate-200">
            <div class="text-[10px] font-bold uppercase tracking-wider text-slate-500">${label}</div>
            <div class="font-semibold text-xs text-senar-ink mt-1">${val}</div>
          </div>
        `
          )
          .join('')}
      </div>
    </div>
  `;
}

function renderBadges() {
  const prog = getActiveProgram();
  document.getElementById('badge-memos').textContent = state.memos.filter((m) => m.programId === prog.id).length;
  document.getElementById('badge-offices').textContent = state.offices.filter((o) => o.programId === prog.id).length;
  document.getElementById('badge-techs').textContent = state.technicians.length;
}

function renderActiveView() {
  renderBadges();
  if (state.activeTab === 'overview') renderOverview();
  else if (state.activeTab === 'memos') renderMemos();
  else if (state.activeTab === 'offices') renderOffices();
  else if (state.activeTab === 'technicians') renderTechnicians();
}

function renderAll() {
  renderPrograms();
  switchTab(state.activeTab || 'overview');
}

function rebuildDraftText() {
  const office = state.offices.find((o) => o.id === activeDraftOfficeId);
  const prog = getActiveProgram();
  const code = office ? office.code : 'OF-XXX/2026';
  const recipient = document.getElementById('draft-recipient').value.trim();
  const channel = document.getElementById('draft-channel').value.trim();
  const subject = document.getElementById('draft-subject').value.trim();
  const sup = document.getElementById('draft-superintendent').value.trim();
  const pres = document.getElementById('draft-president').value.trim();

  document.getElementById('draft-body').value = [
    'SISTEMA FAEPA / SENAR — ADMINISTRAÇÃO REGIONAL DO PARÁ',
    `${code} — Programa: ${prog.sigla} (${prog.name})`,
    `Belém/PA, ${new Date().toLocaleDateString('pt-BR')}`,
    '',
    `Ao(À) ${recipient || '[Destinatário]'}`,
    `Meio/Protocolo: ${channel || 'Protocolo Externo'}`,
    `Assunto: ${subject || '[Assunto]'}`,
    '',
    'Prezado(a) Senhor(a),',
    'Cumprimentando-o(a), encaminhamos o presente ofício para providências e acompanhamento institucional.',
    '',
    'Atenciosamente,',
    '',
    '____________________________',
    sup,
    '',
    '____________________________',
    pres,
  ].join('\n');
}

function openOfficeDraft(id) {
  const office = state.offices.find((o) => o.id === id);
  if (!office) return;
  activeDraftOfficeId = id;
  document.getElementById('draft-modal-title').textContent = `Minuta — ${office.code}`;
  document.getElementById('draft-recipient').value = office.recipient || '';
  document.getElementById('draft-channel').value = office.channel || '';
  document.getElementById('draft-subject').value = office.subject || '';
  document.getElementById('draft-superintendent').value = office.superintendentSigner || 'Superintendente — SENAR-PA';
  document.getElementById('draft-president').value = office.presidentSigner || 'Presidente — Sistema FAEPA / SENAR-PA';
  rebuildDraftText();
  document.getElementById('office-draft-backdrop').classList.remove('hidden');
}

function closeOfficeDraft() {
  activeDraftOfficeId = null;
  document.getElementById('office-draft-backdrop').classList.add('hidden');
}

function bindEvents() {
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  document.getElementById('active-program-select').addEventListener('change', (e) => {
    state.activeProgramId = e.target.value;
    persistAndRender();
  });

  document.getElementById('quick-search').addEventListener('input', renderActiveView);

  const techSearchInput = document.getElementById('tech-search-input');
  const techSearchClear = document.getElementById('tech-search-clear');
  if (techSearchInput) techSearchInput.addEventListener('input', renderTechnicians);
  if (techSearchClear && techSearchInput) {
    techSearchClear.addEventListener('click', () => {
      techSearchInput.value = '';
      renderTechnicians();
      techSearchInput.focus();
    });
  }

  document.getElementById('status-filter').addEventListener('change', renderActiveView);

  document.querySelectorAll('[data-chart-type]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.chartType = btn.dataset.chartType;
      saveState(state);
      renderBdChart();
    });
  });

  document.getElementById('program-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const sigla = document.getElementById('prog-sigla').value.trim().toUpperCase();
    const name = document.getElementById('prog-name').value.trim();
    const desc = document.getElementById('prog-desc').value.trim();
    if (!sigla || !name) return;
    const id = `${sigla.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Date.now().toString(36)}`;
    state.programs.push({ id, sigla, name, desc });
    state.activeProgramId = id;
    e.target.reset();
    persistAndRender();
    showToast(`Programa ${sigla} adicionado!`);
  });

  document.getElementById('memo-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const prog = getActiveProgram();
    const id = `m-${Date.now().toString(36)}`;
    const fileInput = document.getElementById('memo-file');
    const file = fileInput?.files?.[0] || null;

    const attachment = await uploadDocumentToDrive('memorando', file, id);

    state.memos.unshift({
      id,
      programId: prog.id,
      code: document.getElementById('memo-code').value.trim(),
      requester: document.getElementById('memo-requester').value.trim(),
      company: document.getElementById('memo-company').value.trim(),
      subject: document.getElementById('memo-subject').value.trim(),
      deadline: document.getElementById('memo-deadline').value,
      notes: document.getElementById('memo-notes').value.trim(),
      attachment,
      sigs: { company: false, coord: false, board: false },
    });
    e.target.reset();
    persistAndRender();
    showToast('Memorando salvo!');
  });

  document.getElementById('office-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const prog = getActiveProgram();
    const id = `o-${Date.now().toString(36)}`;
    const fileInput = document.getElementById('office-file');
    const file = fileInput?.files?.[0] || null;

    const attachment = await uploadDocumentToDrive('oficio', file, id);

    state.offices.unshift({
      id,
      programId: prog.id,
      code: document.getElementById('office-code').value.trim(),
      recipient: document.getElementById('office-recipient').value.trim(),
      channel: document.getElementById('office-channel').value.trim() || 'Protocolo Externo',
      deadline: document.getElementById('office-deadline').value,
      subject: document.getElementById('office-subject').value.trim(),
      attachment,
      superintendentSigner: 'Superintendente — SENAR Administração Regional do Pará',
      presidentSigner: 'Presidente — Sistema FAEPA / SENAR-PA',
      sigs: { superintendent: false, president: false },
    });
    e.target.reset();
    persistAndRender();
    showToast('Ofício salvo!');
  });

  document.getElementById('tech-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const rec = {
      id: `t-${Date.now().toString(36)}`,
      technician: document.getElementById('tech-name').value.trim(),
      company: document.getElementById('tech-company').value.trim(),
      city: document.getElementById('tech-city').value.trim() || '—',
      status: document.getElementById('tech-status').value.trim() || 'Sem situação',
      extra: {},
    };
    state.technicians.unshift(rec);
    state.selectedTechId = rec.id;
    e.target.reset();
    document.getElementById('tech-modal').classList.add('hidden');
    persistAndRender();
    showToast('Técnico cadastrado!');
  });

  document.getElementById('excel-input').addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const imported = parseSpreadsheetBuffer(evt.target.result);
        if (!imported.length) {
          showToast('Planilha vazia.', 'warn');
          return;
        }
        state.technicians = imported;
        state.selectedTechId = [...imported].sort(compareTechnicians)[0].id;
        persistAndRender();
        showToast(`${imported.length} registros importados de ${file.name}!`);
      } catch {
        showToast('Erro ao ler a planilha.', 'warn');
      }
    };
    reader.readAsArrayBuffer(file);
    e.target.value = '';
  });

  document.getElementById('export-json-btn').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `senar-pa-painel-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Backup JSON exportado!');
  });

  document.getElementById('import-json-input').addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const parsed = JSON.parse(evt.target.result);
        if (!parsed || !Array.isArray(parsed.programs)) throw new Error();
        state = { ...createDefaultState(), ...parsed };
        persistAndRender();
        showToast('JSON importado com sucesso!');
      } catch {
        showToast('Arquivo JSON inválido.', 'warn');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  });

  ['draft-recipient', 'draft-channel', 'draft-subject', 'draft-superintendent', 'draft-president'].forEach((id) => {
    document.getElementById(id).addEventListener('input', rebuildDraftText);
  });

  document.getElementById('save-draft-btn').addEventListener('click', () => {
    const office = state.offices.find((o) => o.id === activeDraftOfficeId);
    if (!office) return;
    office.recipient = document.getElementById('draft-recipient').value.trim();
    office.channel = document.getElementById('draft-channel').value.trim();
    office.subject = document.getElementById('draft-subject').value.trim();
    office.superintendentSigner = document.getElementById('draft-superintendent').value.trim();
    office.presidentSigner = document.getElementById('draft-president').value.trim();
    persistAndRender();
    showToast('Campos da minuta salvos!');
  });

  document.getElementById('copy-draft-btn').addEventListener('click', () => {
    navigator.clipboard?.writeText(document.getElementById('draft-body').value).then(() => showToast('Minuta copiada!'));
  });

  document.getElementById('close-doc-preview-btn').addEventListener('click', closeDocPreview);
  document.getElementById('doc-preview-modal').addEventListener('click', (e) => {
    if (e.target.id === 'doc-preview-modal') closeDocPreview();
  });

  document.getElementById('close-draft-btn').addEventListener('click', closeOfficeDraft);
  document.getElementById('office-draft-backdrop').addEventListener('click', (e) => {
    if (e.target.id === 'office-draft-backdrop') closeOfficeDraft();
  });

  document.getElementById('open-tech-modal-btn').addEventListener('click', () => {
    document.getElementById('tech-modal').classList.remove('hidden');
  });
  document.getElementById('close-tech-modal-btn').addEventListener('click', () => {
    document.getElementById('tech-modal').classList.add('hidden');
  });
  document.getElementById('tech-modal').addEventListener('click', (e) => {
    if (e.target.id === 'tech-modal') document.getElementById('tech-modal').classList.add('hidden');
  });

  document.addEventListener('click', (e) => {
    const target = e.target.closest('button');
    if (!target) return;

    if (target.dataset.progSelect) {
      state.activeProgramId = target.dataset.progSelect;
      persistAndRender();
    } else if (target.dataset.progRemove) {
      if (state.programs.length <= 1) {
        showToast('Mantenha ao menos um programa cadastrado.', 'warn');
        return;
      }
      const id = target.dataset.progRemove;
      state.programs = state.programs.filter((p) => p.id !== id);
      if (state.activeProgramId === id) state.activeProgramId = state.programs[0].id;
      persistAndRender();
      showToast('Programa removido.');
    } else if (target.dataset.memoSig) {
      const [id, key] = target.dataset.memoSig.split(':');
      const memo = state.memos.find((m) => m.id === id);
      if (memo) {
        memo.sigs[key] = !memo.sigs[key];
        persistAndRender();
      }
    } else if (target.dataset.memoView) {
      const memo = state.memos.find((m) => m.id === target.dataset.memoView);
      if (memo) openDocPreview(memo, 'Memorando');
    } else if (target.dataset.memoDel) {
      state.memos = state.memos.filter((m) => m.id !== target.dataset.memoDel);
      persistAndRender();
      showToast('Memorando excluído.');
    } else if (target.dataset.officeSig) {
      const [id, key] = target.dataset.officeSig.split(':');
      const office = state.offices.find((o) => o.id === id);
      if (office) {
        office.sigs[key] = !office.sigs[key];
        persistAndRender();
      }
    } else if (target.dataset.officeView) {
      const office = state.offices.find((o) => o.id === target.dataset.officeView);
      if (office) openDocPreview(office, 'Ofício');
    } else if (target.dataset.officeDel) {
      state.offices = state.offices.filter((o) => o.id !== target.dataset.officeDel);
      persistAndRender();
      showToast('Ofício excluído.');
    } else if (target.dataset.officeDraft) {
      openOfficeDraft(target.dataset.officeDraft);
    } else if (target.dataset.techSelect) {
      state.selectedTechId = target.dataset.techSelect;
      saveState(state);
      renderTechnicians();
    }
  });
}

function startClock() {
  const el = document.getElementById('header-clock');
  const tick = () => {
    el.textContent = new Date().toLocaleString('pt-BR');
  };
  tick();
  setInterval(tick, 30000);
}

async function init() {
  bdData = await loadBdEmpresas();
  bindEvents();
  startClock();
  renderAll();
}

init();
