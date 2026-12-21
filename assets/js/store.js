/* ==========================================================================
   Gerenciamento de Estado e Persistência (localStorage + Fallback JSON)
   ========================================================================== */

export const STORAGE_KEY = 'senar_pa_admin_pro_v1';

export const FALLBACK_BD_DATA = {
  meta: {
    source: 'BD EMPRESAS',
    total: 446,
    contracted: 221,
    terminated: 165,
    pending: 60,
  },
  situations: [
    { label: 'Contratada', value: 221, color: '#006847' },
    { label: 'Distratada', value: 165, color: '#dc2626' },
    { label: 'Sem situação', value: 18, color: '#64748b' },
    { label: 'OS Suspensa', value: 17, color: '#d97706' },
    { label: 'OS Lib. Gerência', value: 13, color: '#0284c7' },
    { label: 'Aguardando CND', value: 6, color: '#7c3aed' },
    { label: 'Memo Arquivado', value: 4, color: '#475569' },
    { label: 'Assin. Empresa', value: 2, color: '#6ec046' },
  ],
};

export function createDefaultState() {
  return {
    activeTab: 'overview',
    activeProgramId: 'ateg',
    chartType: 'bar',
    selectedTechId: 't-1',
    programs: [
      { id: 'ateg', sigla: 'ATeG', name: 'Assistência Técnica e Gerencial', desc: 'Cadeias produtivas, SISATeG e contratos' },
      { id: 'fpr', sigla: 'FPR', name: 'Formação Profissional Rural', desc: 'Turmas de capacitação gestão e técnica' },
      { id: 'ps', sigla: 'PS', name: 'Promoção Social', desc: 'Ações educativas e comunitárias' },
      { id: 'serv', sigla: 'SERV', name: 'Senar Serviços', desc: 'Consultorias especializadas' },
    ],
    memos: [
      {
        id: 'm-101',
        programId: 'ateg',
        code: 'MEMO-012/2026',
        requester: 'Equipe Técnica ATeG — Belém/PA',
        company: 'AgroSul Prestadora Ltda',
        deadline: '2026-12-28',
        notes: 'Contratação interna para assistência técnica — Castanhal/PA',
        sigs: { company: true, coord: true, board: false },
      },
      {
        id: 'm-102',
        programId: 'ateg',
        code: 'MEMO-009/2026',
        requester: 'Gerência de Cadeias — Castanhal/PA',
        company: 'Norte Campo Consultoria ME',
        deadline: '2026-12-12',
        notes: 'Aditivo de metas — Bovinocultura de Leite',
        sigs: { company: true, coord: false, board: false },
      },
      {
        id: 'm-103',
        programId: 'fpr',
        code: 'MEMO-024/2026',
        requester: 'Coordenação FPR — Belém/PA',
        company: 'Capacita Pará Treinamentos',
        deadline: '2026-12-30',
        notes: 'Turma de Gestão Rural na Prática',
        sigs: { company: true, coord: true, board: true },
      },
    ],
    offices: [
      {
        id: 'o-201',
        programId: 'ateg',
        code: 'OF-005/2026',
        recipient: 'Sindicato Rural de Castanhal-PA',
        channel: 'Protocolo Presencial / E-mail',
        deadline: '2026-12-26',
        subject: 'Encaminhamento de relação de produtores e agenda institucional ATeG',
        superintendentSigner: 'Superintendente — SENAR Administração Regional do Pará',
        presidentSigner: 'Presidente — Sistema FAEPA / SENAR-PA',
        sigs: { superintendent: true, president: false },
      },
      {
        id: 'o-202',
        programId: 'ateg',
        code: 'OF-002/2026',
        recipient: 'Secretaria Municipal de Agricultura de Belém-PA',
        channel: 'SEI / Protocolo Externo',
        deadline: '2026-12-15',
        subject: 'Articulação para apoio logístico em campo',
        superintendentSigner: 'Superintendente — SENAR Administração Regional do Pará',
        presidentSigner: 'Presidente — Sistema FAEPA / SENAR-PA',
        sigs: { superintendent: false, president: false },
      },
    ],
    technicians: [
      {
        id: 't-1',
        technician: 'Carlos Alberto Mendes',
        company: 'Amazônia Leite & Campo Ltda',
        city: 'Castanhal/PA',
        status: 'Contratada',
        extra: { Cadeia: 'Bovinocultura de Leite', Contrato: 'ATeG-2026/014' },
      },
      {
        id: 't-2',
        technician: 'Fernanda Souza Lima',
        company: 'Norte Campo Consultoria ME',
        city: 'Belém/PA',
        status: 'OS Lib. Gerência',
        extra: { Cadeia: 'Fruticultura', Pendência: 'Aguardando assinatura' },
      },
      {
        id: 't-3',
        technician: 'Rafael Oliveira Costa',
        company: 'AgroSul Prestadora Ltda',
        city: 'Paragominas/PA',
        status: 'Contratada',
        extra: { Cadeia: 'Grãos', Contrato: 'ATeG-2026/021' },
      },
    ],
  };
}

export function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultState();
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.programs)) return createDefaultState();
    return {
      ...createDefaultState(),
      ...parsed,
      memos: Array.isArray(parsed.memos) ? parsed.memos : [],
      offices: Array.isArray(parsed.offices) ? parsed.offices : [],
      technicians: Array.isArray(parsed.technicians) ? parsed.technicians : [],
    };
  } catch {
    return createDefaultState();
  }
}

export function saveState(state) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export async function loadBdEmpresas() {
  try {
    const res = await fetch('./data/bd_empresas.json', { cache: 'no-store' });
    if (!res.ok) throw new Error('HTTP error');
    return await res.json();
  } catch {
    return FALLBACK_BD_DATA;
  }
}
