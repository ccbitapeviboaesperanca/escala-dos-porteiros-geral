# Escalas CCB – Backend gratuito (Google Planilhas) + ADM único

```
backend/Code.gs        → servidor (Google Apps Script)
app-adm/               → ADM único (Porta, Estacionamento e Som)   → repositório NOVO
app-porta/             → app dos Auxiliares da Porta (só visualização)
app-estacionamento/    → app dos Irmãos do Estacionamento (só visualização)
app-som/               → app dos Operadores de Som (só visualização)
```

Os apps dos irmãos não têm mais ADM. Eles leem a escala do servidor ao abrir e,
sem internet, mostram a última escala baixada no aparelho.

---

## ⚠️ Antes de tudo: salve os dados atuais

Os apps atuais guardam as escalas no navegador. Antes de substituir os arquivos no GitHub,
em cada app que você já alterou pelo ADM: **ADM → Exportar JSON**.
Faça isso no mesmo aparelho em que fez as alterações.

---

## 1. Criar o servidor (uma vez só)

1. Em **drive.google.com**, crie uma **Planilha Google** (ex.: `Escalas CCB – Banco de dados`).
2. Na planilha: **Extensões → Apps Script**.
3. Apague o código que aparece, cole todo o conteúdo de `backend/Code.gs` e clique em **Salvar**.
4. No topo, escolha a função **configurar** e clique em **Executar**.
   - O Google vai pedir autorização: **Revisar permissões → sua conta → Avançado → Acessar (não seguro) → Permitir**.
   - Na planilha aparecem as abas **Dados** e **Historico**.
5. Clique em **Implantar → Nova implantação**:
   - Tipo: **App da Web**
   - Executar como: **Eu**
   - Quem pode acessar: **Qualquer pessoa**
   - Clique em **Implantar** e copie a **URL do app da Web** (termina em `/exec`).

Teste: abra no navegador `SUA_URL?acao=ping`. Deve aparecer `{"ok":true,...}`.

## 2. Colar a URL nos 4 apps

Em `config.js` de **app-adm**, **app-porta**, **app-estacionamento** e **app-som**, troque:

```js
const API_URL = 'COLE_AQUI_A_URL_DO_APPS_SCRIPT';
```

pela URL copiada (a mesma nos 4).

## 3. Publicar no GitHub

| Pasta | Repositório |
|---|---|
| app-porta | substitui os arquivos do repositório atual da Porta |
| app-estacionamento | substitui os arquivos do repositório do Estacionamento |
| app-som | substitui os arquivos do repositório do Som |
| app-adm | **repositório novo** (ex.: `escala-adm`) – não divulgue este link |

Envie o **conteúdo** de cada pasta para a raiz do repositório (Settings → Pages → main / root).
A versão de cada app já foi aumentada no `service-worker.js`, então os celulares atualizam sozinhos.

## 4. Primeiro uso do ADM

1. Abra o ADM e entre com a senha **2580**.
2. Vá em **Trocar senha do ADM** e defina uma senha nova.
3. Para cada app (abas verdes no topo: Porta, Estacionamento, Som):
   - Se você tem backup JSON do app antigo: **Importar JSON**, confira e clique em **Salvar e publicar**.
   - Se não tem: confira a escala que já vem no app e clique em **Salvar e publicar**.

Enquanto um app não for publicado, os irmãos veem a escala que vem dentro do app.

## Como usar no dia a dia

- Escolha o app (Porta, Estacionamento ou Som) e a escala (Quinta, Sábado, Domingo, Jovens).
- Edite a tabela. A prévia acima mostra como vai ficar.
- **Salvar e publicar** grava no servidor. Os irmãos veem ao abrir o app.
- Um **•** ao lado do nome do app indica alteração ainda não publicada.
- **Versões anteriores deste app**: cada publicação guarda a versão anterior; dá para restaurar.
- **Exportar Excel**: escala aberta ou todas do app, com o cabeçalho verde-claro em cada mês.
- Se outra pessoa publicou depois que você abriu o ADM, o app avisa antes de sobrescrever.

## Atualizar o código do servidor

Se trocar o `Code.gs`: **Implantar → Gerenciar implantações → lápis (Editar) → Versão: Nova versão → Implantar**.
Assim a URL continua a mesma. (Criar uma "Nova implantação" gera outra URL.)

## Segurança

- **Leitura é pública**: quem tiver o link de um app vê a escala (como antes).
- **Alterações só com a senha**, conferida no servidor. A senha fica guardada como código (hash), não em texto.
- Depois de 10 senhas erradas, o servidor bloqueia novas tentativas por 10 minutos.
- Esqueceu a senha? No Apps Script, execute a função **redefinirSenha** (volta para 2580).
- A planilha fica na sua conta Google. Não compartilhe a planilha com edição.

## Custo

Zero. Google Planilhas e Apps Script são gratuitos com conta Google, e o volume de acessos
de três escalas fica muito abaixo dos limites do plano gratuito.
