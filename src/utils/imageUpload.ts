export function readValidatedImageFile(file: File, maxBytes = 350 * 1024): Promise<string> {
  return new Promise((resolve, reject) => {
    const allowed = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'];
    if (!allowed.includes(file.type)) {
      reject(new Error('Formato inválido. Envie uma imagem PNG, JPG ou WebP.'));
      return;
    }
    if (file.size > maxBytes) {
      reject(new Error(`Imagem muito grande (máximo ${Math.round(maxBytes / 1024)} KB).`));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (!result.startsWith('data:image/')) {
        reject(new Error('Não foi possível ler a imagem selecionada.'));
        return;
      }
      resolve(result);
    };
    reader.onerror = () => reject(new Error('Erro ao ler arquivo de imagem.'));
    reader.readAsDataURL(file);
  });
}
