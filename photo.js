const maxPhotoBytes = 25 * 1024 * 1024;
const lowConfidenceThreshold = 70;

export async function processPhoto(file, { readPhoto, setBusy, showFeedback, getText, setText }) {
  const showError = (message) => {
    const fallback = getText().trim()
      ? "O campo “Texto do documento” ainda contém o texto anterior."
      : "Você também pode colar o texto no campo “Texto do documento”.";
    showFeedback(`${message} ${fallback}`, { error: true });
    return false;
  };

  if (file.type && !file.type.startsWith("image/")) {
    return showError("Este arquivo não é uma imagem. Escolha uma foto.");
  }
  if (file.size > maxPhotoBytes) {
    return showError("A foto tem mais de 25 MB. Escolha uma imagem menor.");
  }

  setBusy(true);
  showFeedback("Preparando a leitura da foto…", { progress: null });
  try {
    const { text, confidence } = await readPhoto(file, (progress) => {
      showFeedback("Lendo a foto…", { progress });
    });
    if (!text) {
      return showError("Não encontrei texto na foto. Tente outra, nítida e com o documento inteiro.");
    }

    setText(text);
    showFeedback(confidence < lowConfidenceThreshold
      ? "A leitura pode ter erros. Corrija nomes, valores e datas com o original ou tire outra foto, de frente e sem cortes."
      : "Confira nomes, valores e datas com o original antes de traduzir.");
    return true;
  } catch {
    return showError("Não consegui ler a foto. Tente outra imagem em JPG ou PNG.");
  } finally {
    setBusy(false);
  }
}
