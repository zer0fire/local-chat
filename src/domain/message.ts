export function validText(text: string) {
  return text.trim().length > 0 && text.length <= 1024 && !/\p{Cc}/u.test(text);
}
