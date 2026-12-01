'use strict';
/* =========================================================
   ADM único das escalas (Porta, Estacionamento e Som)
   Edita e publica no servidor (Google Planilhas).
   A senha fica só na memória da página: ao recarregar, fechar
   ou trocar a senha, o ADM pede a senha de novo.
   ========================================================= */
const $ = id => document.getElementById(id);
const hoje = new Date();

/* remove a senha que versões anteriores guardavam no navegador */
try { sessionStorage.removeItem('escalaAdm.senha'); } catch (_) { /* ignora */ }

const state = {
  senha: null,
  apps: {},            // id -> { dados, atualizadoEm, publicado, sujo }
  app: 'porta',
  escId: null,
  ano: hoje.getFullYear(),
  mes: hoje.getMonth(),
  ocupado: false
};

const appAtual = () => state.apps[state.app];
const escAtual = () => {
  const a = appAtual();
  return a.dados.escalas.find(e => e.id === state.escId) || a.dados.escalas[0];
};
const temSujo = () => Object.values(state.apps).some(x => x.sujo);

/* ---------- mensagens ---------- */
function msg(txt, tipo) {
  const el = $('msg');
  el.textContent = txt || '';
  el.className = 'msg' + (tipo ? ' ' + tipo : '');
  el.hidden = !txt;
}

async function chamar(corpo) {
  const r = await apiPost(Object.assign({ senha: state.senha }, corpo));
  if (!r.ok && (r.codigo === 'SENHA' || r.codigo === 'BLOQUEADO') && corpo.acao !== 'login') {
    sair(r.erro);
  }
  return r;
}

function ocupado(sim, txt) {
  state.ocupado = sim;
  document.body.classList.toggle('carregando', sim);
  if (txt) msg(txt);
}

/* ---------- login ---------- */
async function entrar(senha) {
  if (!apiConfigurada()) { $('erroLogin').textContent = 'Configure a URL do servidor no arquivo config.js.'; return; }
  if (!senha) { $('erroLogin').textContent = 'Digite a senha.'; return; }
  $('erroLogin').textContent = '';
  $('btnEntrar').disabled = true;
  try {
    const r = await apiPost({ acao: 'login', senha });
    if (!r.ok) { $('erroLogin').textContent = r.erro || 'Senha incorreta.'; return; }
    state.senha = senha;
    $('senha').value = '';
    await carregarTudo();
    $('login').hidden = true;
    $('painel').hidden = false;
    $('btnSair').hidden = false;
    msg('');
    render();
  } catch (err) {
    state.senha = null;
    $('erroLogin').textContent = 'Não foi possível falar com o servidor. Verifique a internet. (' + err.message + ')';
  } finally {
    $('btnEntrar').disabled = false;
  }
}

/* volta para a tela de senha e apaga tudo da memória */
function sair(aviso) {
  state.senha = null;
  state.apps = {};
  state.escId = null;
  $('painel').hidden = true;
  $('btnSair').hidden = true;
  $('login').hidden = false;
  $('senha').value = '';
  $('erroLogin').textContent = aviso || '';
  $('senha').focus();
}

async function carregarTudo() {
  const r = await chamar({ acao: 'lerTudo' });
  if (!r.ok) throw new Error(r.erro);
  r.apps.forEach(a => definirApp(a.app, a));
}

function definirApp(id, r) {
  const dados = normalizarDados(r && r.dados);
  state.apps[id] = {
    dados: dados || dadosPadrao(id),
    atualizadoEm: r ? r.atualizadoEm : null,
    publicado: !!dados,
    sujo: false
  };
}

/* ---------- render ---------- */
function render() {
  const a = appAtual();
  if (!a.dados.escalas.some(e => e.id === state.escId)) state.escId = escalaDoProximoCulto(a.dados.escalas);
  const e = escAtual();

  $('appsAbas').innerHTML = Object.keys(APPS_INFO).map(id =>
    `<button class="aba app ${id === state.app ? 'ativa' : ''}" data-app="${id}">${esc(APPS_INFO[id].nome)}${state.apps[id] && state.apps[id].sujo ? ' •' : ''}</button>`).join('');
  $('abas').innerHTML = a.dados.escalas.map(x =>
    `<button class="aba ${x.id === e.id ? 'ativa' : ''}" data-id="${esc(x.id)}">${esc(x.nome)}</button>`).join('');

  $('tituloEscala').textContent = `${APPS_INFO[state.app].nome} — ${e.nome}`;
  renderEstado();
  renderPrevia();
  renderEditor();
  $('historico').hidden = true;
}

function renderEstado() {
  const a = appAtual();
  let t;
  if (a.sujo) t = '<span class="sujo">Alterações não publicadas — clique em "Salvar e publicar".</span>';
  else if (!a.publicado) t = '<span class="sujo">Ainda não publicado no servidor. Os irmãos estão vendo a escala que vem no app.</span>';
  else t = `Publicado em ${esc(fmtDataHora(a.atualizadoEm))}`;
  $('estado').innerHTML = t;
  document.querySelectorAll('#appsAbas .aba').forEach(b => {
    const id = b.dataset.app;
    b.textContent = APPS_INFO[id].nome + (state.apps[id].sujo ? ' •' : '');
  });
}

function renderPrevia() {
  $('mesLabel').textContent = `${MESES[state.mes]} ${state.ano}`;
  $('lista').innerHTML = cardsHTML(escAtual(), state.ano, state.mes);
}

/* ---------- editor ---------- */
const cicloDe = (e, g) => (g < 0 ? e.ciclo : e.grupos[g].ciclo);
function setCiclo(e, g, c) { if (g < 0) e.ciclo = c; else e.grupos[g].ciclo = c; }

function dataLinha(e, g, r) {
  const sem = g < 0 ? r : r * e.grupos.length + g;
  return fmtData(toUTC(e.dataBase) + sem * 7 * DIA_MS).slice(0, 5);
}

function nomesUnicos(ciclo) {
  const vistos = [];
  ciclo.flat(2).forEach(n => { if (n && !vistos.includes(n)) vistos.push(n); });
  return vistos;
}

function blocoCiclo(e, g) {
  const ciclo = cicloDe(e, g);
  return `
    <div class="tabela-wrap"><table class="ciclo">
      <thead><tr><th>Semana</th>${e.posicoes.map(p => `<th>${esc(p.nome)}${p.vagas > 1 ? ` (${p.vagas})` : ''}</th>`).join('')}<th></th></tr></thead>
      <tbody>${ciclo.map((row, r) => `<tr>
        <td>${r + 1}<small class="dt">${dataLinha(e, g, r)}</small></td>
        ${e.posicoes.map((p, i) => `<td><input data-g="${g}" data-r="${r}" data-i="${i}" class="celula" value="${esc((row[i] || []).join(' - '))}"></td>`).join('')}
        <td><button class="mini perigo" data-del="${r}" data-g="${g}" title="Remover semana">✕</button></td></tr>`).join('')}
      </tbody></table></div>
    <button class="sec" data-add="${g}">+ Adicionar semana</button>
    <details class="auto">
      <summary>Gerar rodízio automático</summary>
      <p class="ajuda">Um nome por linha, na ordem da Semana 1. A cada culto todos andam uma posição.
      Isso substitui o ciclo atual${g < 0 ? ' desta escala' : ' do ' + esc(e.grupos[g].nome)}.</p>
      <textarea id="admNomes${g}" rows="6">${esc(nomesUnicos(ciclo).join('\n'))}</textarea>
      <button class="sec" data-gerar="${g}">Gerar ciclo</button>
    </details>`;
}

function renderEditor() {
  const e = escAtual();
  let corpo;
  if (e.tipo !== 'grupos') {
    corpo = `
      <label class="campo">Data do 1º culto do ciclo (Semana 1)
        <input type="date" id="admBase" value="${esc(e.dataBase)}"></label>
      <p class="ajuda">Ciclo de ${e.ciclo.length} semana(s). Depois da última semana, volta para a Semana 1.
      Com 1 semana só, os mesmos irmãos ficam em todos os cultos.
      Vários nomes na mesma posição: separe com hífen (ex.: GERALDO - VALENTINO).</p>
      ${blocoCiclo(e, -1)}`;
  } else {
    corpo = `
      <label class="campo">Data em que o ${esc(e.grupos[0].nome)} trabalhou (Semana 1 do ${esc(e.grupos[0].nome)})
        <input type="date" id="admBase" value="${esc(e.dataBase)}"></label>
      <p class="ajuda">Os grupos seguem em sequência (${e.grupos.map(g => esc(g.nome)).join(' → ')}).
      Cada grupo tem seu próprio ciclo: cada linha é uma vez que o grupo trabalha.
      Depois da última linha, volta para a Semana 1.</p>
      ${e.grupos.map((g, gi) => `<h3 class="grupo-tit">${esc(g.nome)}</h3>${blocoCiclo(e, gi)}`).join('')}`;
  }
  $('editor').innerHTML = `
    <h2>Editar — ${esc(e.nome)}</h2>
    ${corpo}
    <div class="acoes">
      <button class="pri" id="admSalvar">Salvar e publicar</button>
      <button class="sec" id="admDescartar">Descartar alterações</button>
      <button class="sec" id="admPadrao">Voltar esta escala ao original</button>
    </div>`;
}

/* lê o formulário para a escala; silencioso = sem alertas */
function lerFormulario(e, silencioso) {
  const inp = $('admBase');
  if (!inp) return true;
  const base = inp.value;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(base)) { if (!silencioso) alert('Informe uma data válida.'); return false; }
  if (new Date(toUTC(base)).getUTCDay() !== e.dia) {
    if (!silencioso) alert(`A data precisa ser um(a) ${DIAS_NOMES[e.dia]}.`);
    return false;
  }
  e.dataBase = base;
  const gs = e.tipo !== 'grupos' ? [-1] : e.grupos.map((_, i) => i);
  gs.forEach(g => {
    const rows = cicloDe(e, g).map(() => e.posicoes.map(() => []));
    document.querySelectorAll(`#editor .celula[data-g="${g}"]`).forEach(c => {
      rows[+c.dataset.r][+c.dataset.i] = splitNomes(c.value);
    });
    setCiclo(e, g, rows);
  });
  return true;
}

function marcarSujo() {
  appAtual().sujo = true;
  renderEstado();
}

/* ---------- ações no servidor ---------- */
async function publicar(forcar) {
  const e = escAtual();
  if (!lerFormulario(e, false)) return;
  const a = appAtual();
  ocupado(true, 'Salvando...');
  try {
    const r = await chamar({ acao: 'salvar', app: state.app, dados: a.dados, versaoBase: a.atualizadoEm, forcar: !!forcar });
    if (!state.senha) return;
    if (r.ok) {
      a.atualizadoEm = r.atualizadoEm; a.publicado = true; a.sujo = false;
      msg(`${APPS_INFO[state.app].nome}: escala publicada. Os irmãos verão a mudança ao abrir o app.`, 'ok');
      render();
    } else if (r.codigo === 'CONFLITO') {
      ocupado(false);
      if (confirm(`${r.erro}\n\nOK = substituir pela sua versão\nCancelar = não salvar (depois use "Descartar alterações" para ver a versão do servidor)`)) {
        return publicar(true);
      }
      msg('Não salvo por causa de alteração em outro aparelho.', 'erro');
    } else {
      msg(r.erro || 'Erro ao salvar.', 'erro');
    }
  } catch (err) {
    msg('Sem conexão com o servidor. Nada foi perdido: tente salvar de novo. (' + err.message + ')', 'erro');
  } finally {
    ocupado(false);
  }
}

async function recarregarApp() {
  ocupado(true, 'Buscando a versão do servidor...');
  try {
    const r = await apiLer(state.app);
    if (!r.ok) throw new Error(r.erro);
    definirApp(state.app, r);
    msg('Versão do servidor carregada.', 'ok');
    render();
  } catch (err) {
    msg('Não foi possível buscar a versão do servidor. (' + err.message + ')', 'erro');
  } finally {
    ocupado(false);
  }
}

async function mostrarHistorico() {
  ocupado(true, 'Buscando histórico...');
  try {
    const r = await chamar({ acao: 'historico', app: state.app });
    if (!state.senha) return;
    if (!r.ok) throw new Error(r.erro);
    const box = $('historico');
    box.hidden = false;
    box.innerHTML = `<h3>Versões anteriores — ${esc(APPS_INFO[state.app].nome)}</h3>` + (r.itens.length
      ? `<p class="ajuda">Cada linha é a escala como estava ANTES da alteração feita nessa data.</p><div class="links">${r.itens.map(i =>
        `<div><span>${esc(fmtDataHora(i.data))} <small>(${esc(i.acao)})</small></span><button class="mini" data-restaurar="${i.linha}">Restaurar</button></div>`).join('')}</div>`
      : '<p class="ajuda">Ainda não há versões anteriores.</p>');
    box.scrollIntoView({ behavior: 'smooth' });
    msg('');
  } catch (err) {
    msg('Erro ao buscar histórico. (' + err.message + ')', 'erro');
  } finally {
    ocupado(false);
  }
}

async function restaurarVersao(linha) {
  if (!confirm('Restaurar esta versão? A escala atual vai para o histórico.')) return;
  ocupado(true, 'Restaurando...');
  try {
    const r = await chamar({ acao: 'restaurar', app: state.app, linha });
    if (!state.senha) return;
    if (!r.ok) throw new Error(r.erro);
    ocupado(false);
    await recarregarApp();
    msg('Versão restaurada e publicada.', 'ok');
  } catch (err) {
    msg('Erro ao restaurar. (' + err.message + ')', 'erro');
  } finally {
    ocupado(false);
  }
}

/* troca a senha e volta para a tela de login: é preciso entrar com a senha nova */
async function trocarSenha() {
  if (temSujo() && !confirm('Há alterações não publicadas. Elas serão perdidas ao trocar a senha (o ADM pede a senha nova em seguida). Continuar?')) return;
  const nova = prompt('Nova senha do ADM (mínimo 4 caracteres):');
  if (!nova) return;
  if (prompt('Digite a nova senha de novo:') !== nova) return alert('As senhas não conferem.');
  ocupado(true, 'Trocando a senha...');
  try {
    const r = await chamar({ acao: 'trocarSenha', nova });
    if (!state.senha) return;
    if (!r.ok) throw new Error(r.erro);
    ocupado(false);
    sair('Senha alterada. Entre com a senha nova.');
  } catch (err) {
    msg('Erro ao trocar a senha. (' + err.message + ')', 'erro');
  } finally {
    ocupado(false);
  }
}

/* ---------- eventos ---------- */
document.addEventListener('click', ev => {
  const b = ev.target.closest('button');
  if (!b || state.ocupado) return;

  if (b.id === 'btnEntrar') { entrar($('senha').value.trim()); return; }
  if (!state.senha) return;
  const e = escAtual();

  if (b.dataset.app) {
    lerFormulario(e, true);
    state.app = b.dataset.app; state.escId = null; msg(''); render(); return;
  }
  if (b.classList.contains('aba') && b.dataset.id) {
    lerFormulario(e, true);
    state.escId = b.dataset.id; render(); return;
  }
  if (b.dataset.copy) {
    navigator.clipboard?.writeText(b.dataset.copy).then(() => msg('Link copiado.', 'ok'), () => prompt('Copie o link:', b.dataset.copy));
    return;
  }
  if (b.dataset.restaurar) { restaurarVersao(+b.dataset.restaurar); return; }
  if (b.dataset.del !== undefined) {
    const g = +b.dataset.g;
    if (cicloDe(e, g).length <= 1) return alert('O ciclo precisa ter pelo menos 1 semana.');
    if (!lerFormulario(e, false)) return;
    cicloDe(e, g).splice(+b.dataset.del, 1); marcarSujo(); renderEditor(); renderPrevia(); return;
  }
  if (b.dataset.add !== undefined) {
    const g = +b.dataset.add;
    if (!lerFormulario(e, false)) return;
    cicloDe(e, g).push(e.posicoes.map(() => [])); marcarSujo(); renderEditor(); renderPrevia(); return;
  }
  if (b.dataset.gerar !== undefined) {
    const g = +b.dataset.gerar;
    const nomes = $('admNomes' + g).value.split('\n').map(x => x.trim()).filter(Boolean);
    if (!nomes.length) return alert('Informe os nomes.');
    if (!confirm(`Substituir o ciclo atual por um rodízio de ${nomes.length} irmão(s)?`)) return;
    if (!lerFormulario(e, false)) return;
    setCiclo(e, g, gerarCiclo(nomes, e.posicoes)); marcarSujo(); renderEditor(); renderPrevia(); return;
  }

  switch (b.id) {
    case 'btnSair':
      if (temSujo() && !confirm('Há alterações não publicadas. Sair mesmo assim?')) return;
      sair(); break;
    case 'btnPrev': lerFormulario(e, true); if (--state.mes < 0) { state.mes = 11; state.ano--; } renderPrevia(); break;
    case 'btnNext': lerFormulario(e, true); if (++state.mes > 11) { state.mes = 0; state.ano++; } renderPrevia(); break;
    case 'btnHoje': lerFormulario(e, true); state.ano = new Date().getFullYear(); state.mes = new Date().getMonth(); renderPrevia(); break;
    case 'admSalvar': publicar(false); break;
    case 'admDescartar':
      if (confirm(`Descartar as alterações não publicadas de ${APPS_INFO[state.app].nome}?`)) recarregarApp();
      break;
    case 'admPadrao': {
      if (!confirm(`Voltar "${e.nome}" para os dados originais do app? (Só vale depois de "Salvar e publicar".)`)) return;
      const orig = dadosPadrao(state.app).escalas.find(x => x.id === e.id);
      if (!orig) return alert('Esta escala não existe nos dados originais.');
      const lista = appAtual().dados.escalas;
      lista[lista.findIndex(x => x.id === e.id)] = orig;
      marcarSujo(); render(); break;
    }
    case 'admXlsx': lerFormulario(e, true); exportarExcel([e], state.ano, `${APPS_INFO[state.app].arquivo}_${e.curto}_${state.ano}`); break;
    case 'admXlsxTodas': lerFormulario(e, true); exportarExcel(appAtual().dados.escalas, state.ano, `${APPS_INFO[state.app].arquivo}_${state.ano}`); break;
    case 'admJson':
      lerFormulario(e, true);
      baixar(`${APPS_INFO[state.app].arquivo.toLowerCase()}_backup_${fmtData(hojeUTC()).replace(/\//g, '-')}.json`,
        new Blob([JSON.stringify(Object.assign({ app: state.app }, appAtual().dados), null, 2)], { type: 'application/json' }));
      break;
    case 'admHistorico': mostrarHistorico(); break;
    case 'admSenha': trocarSenha(); break;
  }
});

document.addEventListener('keydown', ev => {
  if (ev.key === 'Enter' && ev.target.id === 'senha') entrar($('senha').value.trim());
});

/* qualquer edição marca como não publicado; ao sair do campo, atualiza a prévia */
document.addEventListener('input', ev => {
  if (state.senha && ev.target.closest('#editor') && !ev.target.id.startsWith('admNomes')) marcarSujo();
});
document.addEventListener('change', ev => {
  if (!state.senha) return;
  if (ev.target.closest('#editor') && !ev.target.id.startsWith('admNomes')) {
    if (lerFormulario(escAtual(), ev.target.id !== 'admBase')) renderPrevia();
    return;
  }
  if (ev.target.id !== 'admImport') return;
  const f = ev.target.files[0];
  ev.target.value = '';
  if (!f) return;
  const rd = new FileReader();
  rd.onload = () => {
    try {
      const bruto = JSON.parse(rd.result);
      const d = normalizarDados(bruto);
      if (!d) throw new Error('formato inválido');
      if (bruto.app && APPS_INFO[bruto.app] && bruto.app !== state.app &&
        !confirm(`Este arquivo parece ser de "${APPS_INFO[bruto.app].nome}". Importar mesmo assim em "${APPS_INFO[state.app].nome}"?`)) return;
      if (!confirm(`Importar o arquivo em "${APPS_INFO[state.app].nome}"?\n\nEscalas no arquivo: ${d.escalas.map(x => x.nome).join(', ')}\n\nDepois confira e clique em "Salvar e publicar".`)) return;
      appAtual().dados = d;
      state.escId = null;
      marcarSujo(); render();
      msg('Arquivo importado. Confira e clique em "Salvar e publicar".', 'ok');
    } catch (err) { alert('Arquivo JSON inválido: ' + err.message); }
  };
  rd.readAsText(f);
});

window.addEventListener('beforeunload', ev => {
  if (temSujo()) { ev.preventDefault(); ev.returnValue = ''; }
});

/* ---------- links dos apps dos irmãos ---------- */
function renderLinks() {
  const box = $('links');
  const itens = Object.keys(APPS_INFO).filter(id => LINKS_APPS[id]);
  box.innerHTML = itens.length
    ? itens.map(id => `<div><span>${esc(APPS_INFO[id].nome)}</span><button class="mini" data-copy="${esc(LINKS_APPS[id])}">Copiar link</button></div>`).join('')
    : '<p class="ajuda">Preencha os links dos apps em config.js (LINKS_APPS) para copiá-los daqui.</p>';
}

/* ---------- início: sempre começa na tela de senha ---------- */
renderLinks();
registrarServiceWorker(CACHE_PREFIXO);
prepararInstalacao();
