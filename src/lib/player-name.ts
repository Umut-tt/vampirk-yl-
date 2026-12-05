const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f-\u009f]/g;
const URL_PATTERN = /(?:https?:\/\/|:\/\/|www\.)|(?:[a-z0-9-]+\.)+[a-z]{2,}(?:[/:?#][^\s]*)?|localhost(?::\d+)?|(?:\d{1,3}\.){3}\d{1,3}/i;

export function validatePlayerName(input: string): { value: string; error: string | null } {
  const value = input.replace(CONTROL_CHARACTERS, "").trim();
  if (!value) return { value, error: "Oyuncu adı gerekli." };
  if (value.length > 12) return { value, error: "Oyuncu adı en fazla 12 karakter olabilir." };
  if (URL_PATTERN.test(value)) return { value, error: "Oyuncu adı URL içeremez; yalnızca adını yaz." };
  return { value, error: null };
}
