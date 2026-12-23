// Поле ответа на занятии: телефон не должен ни исправлять, ни подсказывать. Иначе он «исправляет» иностранное слово
// на слово своего языка, ставит заглавную и подсказывает ответ строкой над клавиатурой.
// autoCorrect, spellCheck и autoCapitalize — старые способы; строку подсказок новых iOS (Safari 18+)
// выключает только writingsuggestions
export const NO_SUGGESTIONS = {
  autoCapitalize: "none",
  autoCorrect: "off",
  autoComplete: "off",
  spellCheck: false,
  writingsuggestions: "false",
} as const;
