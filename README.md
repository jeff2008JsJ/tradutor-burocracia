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
