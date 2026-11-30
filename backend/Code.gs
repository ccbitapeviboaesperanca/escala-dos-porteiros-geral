/* =========================================================
   Backend das Escalas – Congregação Cristã no Brasil
   Google Apps Script + Google Planilhas (sem custo)

   Abas da planilha (criadas por configurar()):
   - Dados:     uma linha por app (porta, estacionamento, som)
   - Historico: cópia da versão anterior a cada alteração

   Leitura (pública):  GET  ?acao=ler&app=porta
   Escrita (ADM):      POST {acao, senha, ...}  (corpo em texto JSON)
   ========================================================= */

const APPS = {
  porta: 'Auxiliares da Porta',
  estacionamento: 'Irmãos do Estacionamento',
  som: 'Operadores de Som'
};
const ABA_DADOS = 'Dados';
const ABA_HIST = 'Historico';
const SENHA_PADRAO = '2580';        // vale até a primeira troca de senha pelo ADM
const MAX_TAMANHO = 45000;          // limite seguro de caracteres por célula
const MAX_TENTATIVAS = 10;          // tentativas de senha erradas antes de bloquear
const BLOQUEIO_SEG = 600;           // 10 minutos de bloqueio

/* ---------- configuração inicial (rode 1 vez pelo editor) ---------- */
function configurar() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let d = ss.getSheetByName(ABA_DADOS);
  if (!d) d = ss.insertSheet(ABA_DADOS);
  if (d.getLastRow() === 0) {
    d.appendRow(['app', 'nome', 'dados (JSON)', 'atualizadoEm', 'resumo']);
    Object.keys(APPS).forEach(id => d.appendRow([id, APPS[id], '', '', 'ainda não publicado']));
    d.setFrozenRows(1);
    d.getRange('A1:E1').setFontWeight('bold').setBackground('#d1fae5');
    d.setColumnWidth(3, 400);
  }
  let h = ss.getSheetByName(ABA_HIST);
  if (!h) h = ss.insertSheet(ABA_HIST);
  if (h.getLastRow() === 0) {
    h.appendRow(['data', 'app', 'ação', 'dados anteriores (JSON)']);
    h.setFrozenRows(1);
    h.getRange('A1:D1').setFontWeight('bold').setBackground('#d1fae5');
  }
  return 'Planilha configurada.';
}

/* ---------- entrada HTTP ---------- */
function doGet(e) {
  const p = (e && e.parameter) || {};
  try {
    switch (p.acao || 'ler') {
      case 'ping': return saida({ ok: true, agora: new Date().toISOString() });
      case 'ler': return saida(ler(p.app));
      default: return saida({ ok: false, erro: 'Ação inválida.' });
    }
  } catch (err) {
    return saida({ ok: false, erro: String(err && err.message || err) });
  }
}

function doPost(e) {
  let b;
  try { b = JSON.parse(e.postData.contents); }
  catch (_) { return saida({ ok: false, erro: 'Requisição inválida.' }); }
  try {
    if (bloqueado()) return saida({ ok: false, codigo: 'BLOQUEADO', erro: 'Muitas tentativas erradas. Aguarde 10 minutos.' });
    if (!senhaOk(b.senha)) {
      registrarErro();
      Utilities.sleep(800);
      return saida({ ok: false, codigo: 'SENHA', erro: 'Senha incorreta.' });
    }
    limparErros();
    switch (b.acao) {
      case 'login': return saida({ ok: true });
      case 'lerTudo': return saida({ ok: true, apps: Object.keys(APPS).map(id => ler(id)) });
      case 'salvar': return saida(salvar(b.app, b.dados, b.versaoBase, !!b.forcar, 'salvar'));
      case 'historico': return saida(historico(b.app));
      case 'restaurar': return saida(restaurar(b.app, b.linha));
      case 'trocarSenha': return saida(trocarSenha(b.nova));
      default: return saida({ ok: false, erro: 'Ação inválida.' });
    }
  } catch (err) {
    return saida({ ok: false, erro: String(err && err.message || err) });
  }
}

function saida(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

/* ---------- dados ---------- */
function aba(nome) {
  const s = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(nome);
  if (!s) throw new Error('Planilha não configurada. Rode a função configurar() no editor.');
  return s;
}

function validarApp(app) {
  if (!Object.prototype.hasOwnProperty.call(APPS, app)) throw new Error('App desconhecido.');
}

function linhaDoApp(sheet, app) {
  const ids = sheet.getRange(2, 1, Math.max(sheet.getLastRow() - 1, 1), 1).getValues();
  for (let i = 0; i < ids.length; i++) if (ids[i][0] === app) return i + 2;
  sheet.appendRow([app, APPS[app], '', '', '']);
  return sheet.getLastRow();
}

function ler(app) {
  validarApp(app);
  const s = aba(ABA_DADOS);
  const r = linhaDoApp(s, app);
  const [json, atualizado] = s.getRange(r, 3, 1, 2).getValues()[0];
  let dados = null;
  if (json) { try { dados = JSON.parse(json); } catch (_) { dados = null; } }
  return { ok: true, app, dados, atualizadoEm: atualizado ? String(atualizado) : null };
}

function validarDados(dados) {
  if (!dados || typeof dados !== 'object' || !Array.isArray(dados.escalas) || !dados.escalas.length) {
    throw new Error('Dados inválidos: lista de escalas vazia.');
  }
  dados.escalas.forEach(e => {
    if (!e || !e.id || !e.nome || typeof e.dia !== 'number' || !Array.isArray(e.posicoes) || !e.dataBase) {
      throw new Error('Dados inválidos na escala ' + (e && e.nome || '?') + '.');
    }
  });
}

function resumo(dados) {
  return dados.escalas.map(e => e.nome).join(' | ');
}

function salvar(app, dados, versaoBase, forcar, acao) {
  validarApp(app);
  validarDados(dados);
  delete dados.pin;
  const json = JSON.stringify(dados);
  if (json.length > MAX_TAMANHO) throw new Error('Dados grandes demais para salvar.');

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const s = aba(ABA_DADOS);
    const r = linhaDoApp(s, app);
    const [anterior, atualAtual] = s.getRange(r, 3, 1, 2).getValues()[0];
    const atual = atualAtual ? String(atualAtual) : null;
    if (!forcar && atual && versaoBase !== atual) {
      return { ok: false, codigo: 'CONFLITO', atualizadoEm: atual,
        erro: 'A escala foi alterada em outro aparelho depois que você abriu o ADM.' };
    }
    if (anterior) aba(ABA_HIST).appendRow([new Date(), app, acao, anterior]);
    const agora = new Date().toISOString();
    s.getRange(r, 4).setNumberFormat('@'); // guarda a data como texto (sem conversão automática)
    s.getRange(r, 2, 1, 4).setValues([[APPS[app], json, agora, resumo(dados)]]);
    return { ok: true, app, atualizadoEm: agora };
  } finally {
    lock.releaseLock();
  }
}

function historico(app) {
  validarApp(app);
  const h = aba(ABA_HIST);
  const n = h.getLastRow() - 1;
  if (n < 1) return { ok: true, itens: [] };
  const vals = h.getRange(2, 1, n, 3).getValues();
  const itens = [];
  for (let i = vals.length - 1; i >= 0 && itens.length < 20; i--) {
    if (vals[i][1] === app) itens.push({ linha: i + 2, data: new Date(vals[i][0]).toISOString(), acao: vals[i][2] });
  }
  return { ok: true, itens };
}

function restaurar(app, linha) {
  validarApp(app);
  const h = aba(ABA_HIST);
  linha = Number(linha);
  if (!linha || linha < 2 || linha > h.getLastRow()) throw new Error('Versão não encontrada.');
  const [appLinha, json] = [h.getRange(linha, 2).getValue(), h.getRange(linha, 4).getValue()];
  if (appLinha !== app) throw new Error('Esta versão é de outro app.');
  return salvar(app, JSON.parse(json), null, true, 'restaurar');
}

/* ---------- senha ---------- */
function hash(txt) {
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, 'ccb-escalas|' + txt, Utilities.Charset.UTF_8);
  return Utilities.base64Encode(bytes);
}

function senhaOk(senha) {
  if (typeof senha !== 'string' || !senha) return false;
  const salvo = PropertiesService.getScriptProperties().getProperty('SENHA_HASH');
  return salvo ? hash(senha) === salvo : senha === SENHA_PADRAO;
}

function trocarSenha(nova) {
  if (typeof nova !== 'string' || nova.trim().length < 4) throw new Error('A nova senha precisa ter pelo menos 4 caracteres.');
  PropertiesService.getScriptProperties().setProperty('SENHA_HASH', hash(nova.trim()));
  return { ok: true };
}

/* Se esquecer a senha: rode esta função no editor; a senha volta a ser 2580 */
function redefinirSenha() {
  PropertiesService.getScriptProperties().deleteProperty('SENHA_HASH');
  return 'Senha redefinida para ' + SENHA_PADRAO;
}

/* ---------- proteção contra tentativas ---------- */
function bloqueado() {
  return Number(CacheService.getScriptCache().get('erros') || 0) >= MAX_TENTATIVAS;
}
function registrarErro() {
  const c = CacheService.getScriptCache();
  c.put('erros', String(Number(c.get('erros') || 0) + 1), BLOQUEIO_SEG);
}
function limparErros() {
  CacheService.getScriptCache().remove('erros');
}
