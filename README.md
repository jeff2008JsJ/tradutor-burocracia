# Descomplica

Tradutor de burocracia por foto: explica multas, contas, contratos, exames e outros documentos em português simples. Indica o que fazer hoje, destaca datas e prepara mensagens editáveis de contestação e resposta para WhatsApp.

## Rodar localmente

Com Node.js 22.12 ou mais recente:

```sh
npm ci
npm test
npm run build
npm start
```

Abra http://localhost:4173 e use **Testar com um exemplo** para experimentar sem uma foto. Para desenvolvimento, use `npm run dev`.

A foto e o texto são processados no navegador. O OCR em português roda com Tesseract.js, com os arquivos do modelo servidos pelo próprio app. A explicação usa regras locais: pode errar a leitura ou não reconhecer um prazo. Compare sempre com o original. O app não substitui orientação jurídica ou médica.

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

## Publicar no GitHub Pages

No repositório, abra **Settings → Pages** e selecione **GitHub Actions** em **Source**. O workflow testa e publica `dist/` em pushes para `main`, com base `/tradutor-burocracia/`; também pode ser disparado manualmente a partir de `main`. A URL esperada é <https://jeff2008jsj.github.io/tradutor-burocracia/>.

Para publicar a partir de um repositório privado, é necessário um plano do GitHub que ofereça Pages para repositórios privados. O site Pages normalmente é público, mesmo se o repositório for privado.

Antes de ativar pagamentos no site público, avalie os [limites do GitHub Pages](https://docs.github.com/pt/pages/getting-started-with-github-pages/github-pages-limits): o serviço não é permitido para hospedar um site voltado principalmente a transações comerciais ou a oferecer software comercial como serviço. Se for esse o caso, use uma hospedagem que permita comercializar o app.
