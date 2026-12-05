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

O modelo padrão tem [cota gratuita](https://ai.google.dev/gemini-api/docs/pricing#gemini-3.5-flash-lite), sujeita aos limites e à disponibilidade do Google. Se o faturamento do projeto estiver habilitado, podem existir cobranças da API; a cota de traduções do navegador não limita o uso da função.

## Configurar a monetização

O app oferece duas traduções por navegador (o exemplo não conta). O acesso pago libera traduções ilimitadas, um modelo de carta formal de contestação ou recurso e mensagens para WhatsApp.

Edite `monetization.config.js`:

- `freeTranslations`: quantidade de traduções gratuitas.
- `priceLabel`: preço e periodicidade exibidos na oferta. Mantenha o texto igual ao que for efetivamente cobrado.
- `checkoutUrl`: link HTTPS para o checkout do provedor. Deixe vazio para ocultar.
- `pixKey` e `pixName`: chave Pix que pode ser divulgada e nome do recebedor. Deixe a chave vazia para ocultar o Pix.
- `contactWhatsApp`: número público para pedir o código após pagar, com código do país e DDD (por exemplo, no formato `55DDNNNNNNNNN`). Informe no checkout também como o comprador deve pedir o código.
- `unlockCodeHashes`: hashes SHA-256 dos códigos que o app deve aceitar.

Sem checkout ou chave Pix, o app mostra “Pagamento em breve”. Não inclua segredos do provedor de pagamento na configuração: ela será publicada junto com o app.

Rode `npm run gerar-codigo` para gerar um código e seu hash. Adicione **somente o hash** a `unlockCodeHashes`, publique a nova versão e, após confirmar o pagamento manualmente no provedor ou no banco, envie o código em particular ao comprador. O app não confirma pagamentos nem renova, expira ou revoga acessos automaticamente.

O limite e o desbloqueio usam o armazenamento local do navegador e podem ser contornados. Códigos podem ser reutilizados ou compartilhados; um acesso não é transferido automaticamente para outro navegador. Para cobrar e controlar acesso com segurança, use autenticação e validação do lado do servidor, com um webhook do provedor de pagamento.

## Publicar no Netlify

1. No Netlify, escolha **Add new project → Import an existing project → GitHub**.
2. Autorize o acesso ao repositório `jeff2008JsJ/tradutor-burocracia` e selecione `main` como branch de produção. O repositório pode continuar privado; a autorização é dada ao Netlify sem tornar o código público.
3. Clique em **Deploy**. O arquivo `netlify.toml` já configura o Node.js 24, o comando `npm run build` e a pasta de publicação `dist`. Mantenha a base padrão do Vite (`/`): não é necessário definir `VITE_BASE_PATH`.

Após a primeira publicação bem-sucedida, o Netlify exibe o endereço público `*.netlify.app` no painel do projeto. Novos commits em `main` disparam uma publicação automaticamente.
