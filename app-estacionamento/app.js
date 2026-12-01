'use strict';
/* =========================================================
   App de visualização (Porta, Estacionamento ou Som)
   Lê a escala do servidor (Google Planilhas). Sem internet,
   mostra a última escala baixada neste aparelho.
   As alterações são feitas somente no app ADM.
   ========================================================= */
const CACHE_KEY = `escala.${APP_ID}.servidor`;
const LAST_KEY = `escala.${APP_ID}.ultima`;

const $ = id => document.getElementById(id);

function lerCache() {
  try {
    const c = JSON.parse(localStorage.getItem(CACHE_KEY));
    if (c && c.dados) return { dados: normalizarDados(c.dados), atualizadoEm: c.atualizadoEm };
  } catch (_) { /* ignora */ }
  return null;
}

const cache = lerCache();
const state = {
  dados: (cache && cache.dados) || dadosPadrao(APP_ID),
  atualizadoEm: cache ? cache.atualizadoEm : null,
  escId: null,
  ano: 0,
  mes: 0
};

function escolherEscala() {
  const ids = state.dados.escalas.map(e => e.id);
  const param = new URLSearchParams(location.search).get('escala');
  if (state.escId && ids.includes(state.escId)) return;
  if (param && ids.includes(param)) state.escId = param;
  else if (ids.includes(localStorage.getItem(LAST_KEY))) state.escId = localStorage.getItem(LAST_KEY);
  else state.escId = escalaDoProximoCulto(state.dados.escalas);
}

const escAtual = () => state.dados.escalas.find(e => e.id === state.escId) || state.dados.escalas[0];

/* mostra o mês do próximo culto (no fim do mês, já abre no mês seguinte) */
function irParaProximoCulto() {
  escolherEscala();
  const m = mesDoProximoCulto(escAtual());
  state.ano = m.ano;
  state.mes = m.mes;
}

function render() {
  escolherEscala();
  const e = escAtual();
  $('abas').innerHTML = state.dados.escalas.map(x =>
    `<button class="aba ${x.id === e.id ? 'ativa' : ''}" data-id="${esc(x.id)}">${esc(x.nome)}</button>`).join('');
  $('mesLabel').textContent = `${MESES[state.mes]} ${state.ano}`;
  $('tituloEscala').textContent = e.nome;
  $('lista').innerHTML = cardsHTML(e, state.ano, state.mes);
}

function status(txt, erro) {
  const el = $('status');
  el.textContent = txt || '';
  el.classList.toggle('erro', !!erro);
}

let buscando = false;
async function atualizarDoServidor() {
  if (!apiConfigurada()) {
    status('Servidor ainda não configurado (config.js).', true);
    return;
  }
  if (buscando) return;
  buscando = true;
  try {
    const r = await apiLer(APP_ID);
    if (!r.ok) throw new Error(r.erro || 'erro no servidor');
    const dados = normalizarDados(r.dados);
    if (dados) {
      if (r.atualizadoEm !== state.atualizadoEm) {
        state.dados = dados;
        state.atualizadoEm = r.atualizadoEm;
        localStorage.setItem(CACHE_KEY, JSON.stringify({ dados, atualizadoEm: r.atualizadoEm }));
      }
      status(`Escala atualizada em ${fmtDataHora(r.atualizadoEm)}`);
    } else {
      status('');
    }
    render(); // redesenha sempre: atualiza também o destaque de Hoje/Próximo
  } catch (err) {
    console.warn(err);
    status(state.atualizadoEm
      ? `Sem conexão — mostrando a escala de ${fmtDataHora(state.atualizadoEm)}`
      : 'Sem conexão — mostrando a escala salva no app', true);
  } finally {
    buscando = false;
  }
}

document.addEventListener('click', ev => {
  const b = ev.target.closest('button');
  if (!b) return;
  if (b.classList.contains('aba')) {
    state.escId = b.dataset.id;
    localStorage.setItem(LAST_KEY, state.escId);
    history.replaceState(null, '', `?escala=${state.escId}`);
    render(); return;
  }
  switch (b.id) {
    case 'btnPrev': if (--state.mes < 0) { state.mes = 11; state.ano--; } render(); break;
    case 'btnNext': if (++state.mes > 11) { state.mes = 0; state.ano++; } render(); break;
    case 'btnHoje': irParaProximoCulto(); render(); break;
  }
});

/* ao voltar para o app (ex.: deixado aberto de um dia para o outro) */
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  render();
  atualizarDoServidor();
});

/* ---------- início ---------- */
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
irParaProximoCulto();
render();
window.scrollTo(0, 0);
atualizarDoServidor();
registrarServiceWorker(CACHE_PREFIXO);
prepararInstalacao();
