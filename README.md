# Descomplica

Tradutor de burocracia: explica multas, contas, contratos, exames e outros documentos em português simples a partir de fotos, PDFs ou texto colado. Indica o que fazer hoje, destaca datas e prepara mensagens editáveis de contestação e resposta para WhatsApp.

## Rodar localmente

Com Node.js 24 (ou 22.13 ou mais recente):

```sh
npm ci
npm test
npm run build
npm start
```

Abra http://localhost:4173 e use **Testar com um exemplo** para experimentar sem um documento. Para desenvolvimento, use `npm run dev`.

Fotos e PDFs são lidos no navegador, sem enviar os arquivos. O PDF.js lê o texto do PDF; nas páginas com pouco ou nenhum texto, o app tenta ler a imagem com OCR em português (Tesseract.js). O app lê até as primeiras 10 páginas de PDFs de até 25 MB. Confira e corrija o texto extraído antes de traduzir. Compare sempre a explicação com o original: tanto a IA quanto as regras locais podem interpretar mal uma informação ou não reconhecer um prazo. O app não substitui orientação jurídica ou médica.

## Explicações com Gemini

Ao traduzir, o app tenta usar uma Netlify Function para gerar o resumo e sugerir próximos passos com Gemini. Apenas o texto extraído ou colado, com CPFs e CNPJs identificados ocultos, é enviado à função; se a IA estiver configurada, a função encaminha esse texto ao Google. Outros dados pessoais podem permanecer no texto: remova informações sensíveis antes de traduzir e consulte os [termos do Gemini](https://ai.google.dev/gemini-api/terms). As regras no navegador continuam identificando datas e outros dados do documento.

Sem a função (por exemplo, ao rodar `npm run dev`), sem chave, ao atingir um limite do Gemini ou em caso de falha, o app explica o documento com as regras locais, sem exibir erro. Textos com mais de 20 mil caracteres também usam apenas as regras locais. O resultado indica qual fonte gerou a explicação.

1. Crie uma chave em [Google AI Studio](https://aistudio.google.com/apikey).
2. No Netlify, abra **Site configuration → Environment variables** e adicione `GEMINI_API_KEY` com acesso às **Functions**. Não coloque a chave no código nem em variáveis com prefixo `VITE_`.
3. Publique o site novamente. O modelo padrão é `gemini-3.5-flash-lite`; para substituí-lo, defina `GEMINI_MODEL` na função.

O modelo padrão tem [cota gratuita](https://ai.google.dev/gemini-api/docs/pricing#gemini-3.5-flash-lite), sujeita aos limites e à disponibilidade do Google. Se o faturamento do projeto estiver habilitado, podem existir cobranças da API; a cota de traduções do app não limita chamadas diretas à função Gemini.

## Configurar a monetização

O app oferece duas traduções gratuitas por IP, compartilhadas por navegadores e abas privativas na mesma conexão. O exemplo não conta. O acesso pago libera traduções ilimitadas, um modelo de carta formal de contestação ou recurso e mensagens para WhatsApp.

### Pix automático pelo Mercado Pago

1. No [Mercado Pago Developers](https://www.mercadopago.com.br/developers/panel/app), crie ou abra o aplicativo de pagamento. Em **Credenciais de produção**, copie o **Access Token** (não use a Public Key).
2. No painel da Netlify, abra o projeto do Descomplica e vá para **Project configuration → Environment variables → Add a variable**.
3. Crie `MERCADO_PAGO_ACCESS_TOKEN` com o token e o escopo **Functions** no contexto de produção. Não inclua o token no código nem o exponha ao navegador.
4. Em **Deploys**, clique em **Trigger deploy → Deploy site** para publicar a configuração.
5. No paywall, clique em **Gerar Pix automático (R$ 9,90)**. Pague com o QR Code ou o Pix Copia e Cola e mantenha a oferta aberta para a verificação automática. Você também pode clicar em **Já paguei, verificar agora**. Assim que o Mercado Pago confirmar, o acesso é liberado neste navegador.

Sem o token, o Pix automático informa que está indisponível. O Pix manual e o código de acesso continuam disponíveis como alternativa quando configurados.

### Pix manual e códigos de acesso

Edite `monetization.config.js`:

- `freeTranslations`: quantidade de traduções gratuitas.
- `priceAmount`: valor numérico cobrado no Pix automático, atualmente `9.9`.
- `priceLabel`: preço e periodicidade exibidos na oferta. Mantenha o texto igual ao que for efetivamente cobrado.
- `checkoutUrl`: link HTTPS para o checkout do provedor. Deixe vazio para ocultar.
- `pixKey` e `pixName`: chave Pix que pode ser divulgada e nome do recebedor. Deixe a chave vazia para ocultar o Pix.
- `contactWhatsApp`: número público para pedir o código após pagar, com código do país e DDD (por exemplo, no formato `55DDNNNNNNNNN`). Informe no checkout também como o comprador deve pedir o código.
- `unlockCodeHashes`: hashes SHA-256 dos códigos que o app deve aceitar.

Não inclua segredos do provedor de pagamento nessa configuração: ela é publicada junto com o app.

Rode `npm run gerar-codigo` para gerar um código e seu hash. Adicione **somente o hash** a `unlockCodeHashes`, publique a nova versão e, após confirmar o pagamento do Pix manual ou do checkout no provedor ou no banco, envie o código em particular ao comprador. O app não renova, expira nem revoga acessos automaticamente.

A cota gratuita é armazenada no Netlify Blobs usando um hash do IP, sem gravar o endereço em texto puro. Mesmo no modo de análise local, a verificação da cota não envia o documento. Se a função de cota estiver indisponível, o app usa o limite local. O desbloqueio continua salvo no navegador: códigos podem ser reutilizados ou compartilhados, e o acesso não é transferido automaticamente para outro navegador. Para cobrar e controlar acesso com segurança, use autenticação e validação do lado do servidor, com um webhook do provedor de pagamento.

## Publicar no Netlify

1. No Netlify, escolha **Add new project → Import an existing project → GitHub**.
2. Autorize o acesso ao repositório `jeff2008JsJ/tradutor-burocracia` e selecione `main` como branch de produção. O repositório pode continuar privado; a autorização é dada ao Netlify sem tornar o código público.
3. Clique em **Deploy**. O arquivo `netlify.toml` já configura o Node.js 24, o comando `npm run build` e a pasta de publicação `dist`. Mantenha a base padrão do Vite (`/`): não é necessário definir `VITE_BASE_PATH`.

Após a primeira publicação bem-sucedida, o Netlify exibe o endereço público `*.netlify.app` no painel do projeto. Novos commits em `main` disparam uma publicação automaticamente.

## Ativar a medição de visitas com Google Analytics 4

1. No Google Analytics, abra **Administrador → Fluxos de dados** e crie ou selecione um fluxo **Web** para o site. Copie o **ID de medição** (no formato `G-...`).
2. No fluxo Web, **desative a Medição otimizada** antes de ativar a integração. O app já registra os eventos abaixo; a coleta automática de cliques externos poderia registrar URLs do WhatsApp que contêm mensagens do usuário.
3. No painel do projeto Netlify, abra **Site configuration → Environment variables** e adicione `VITE_GA_MEASUREMENT_ID` com o ID copiado. Se a interface permitir escolher o escopo, inclua **Builds**, e selecione o contexto de deploy em que deseja medir visitas (por exemplo, **Production**). Esse ID é público no site gerado e não é uma chave secreta.
4. Em **Deploys**, acione **Trigger deploy → Deploy site** para gerar uma nova versão com o ID. No site publicado, aceite os cookies de medição e confirme uma visita no relatório **Em tempo real** do GA4. Em uma janela privativa separada, recuse e confirme que a tag não é carregada na aba **Rede** do navegador.

Sem o ID ou sem aceite, o site não carrega o Google Analytics nem envia eventos de medição. A escolha vale para o navegador e pode ser alterada em **Preferências de cookies** no rodapé, sem afetar a tradução ou o acesso pago. Se o visitante retirar o aceite, o app interrompe a medição e tenta remover os cookies do Analytics; isso não apaga dados já enviados.

Com aceite, o app registra `page_view` (visita), `translation_completed` (tradução concluída, incluindo o exemplo), `pix_opened` (abertura da oferta que exibe o Pix) e `whatsapp_click` (clique em um link do WhatsApp). Os eventos do app não incluem texto de documentos, mensagens, chaves Pix nem URLs de destino.
