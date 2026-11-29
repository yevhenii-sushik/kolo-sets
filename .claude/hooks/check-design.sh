#!/bin/bash
# PostToolUse (Edit|Write): правила «Орбиты» сразу после правки, а не на сборке.
# Сообщаем только о нарушениях в правленом файле: в этом же дереве работают параллельные сессии,
# и чужая незаконченная правка не должна останавливать эту.
file=$(jq -r '.tool_input.file_path // .tool_response.filePath // empty')
root="${CLAUDE_PROJECT_DIR:-$(cd "$(dirname "$0")/../.." && pwd)}"

case "$file" in
  "$root"/src/*.ts | "$root"/src/*.tsx | "$root"/src/*.css) ;;
  *) exit 0 ;;
esac

# Сбой самой проверки (нет node, сломан скрипт) правке не мешает: в её выводе нет строк с этим файлом
out=$(node "$root/scripts/check-design.mjs" 2>&1)
[ $? -eq 1 ] || exit 0

hits=$(printf '%s\n' "$out" | grep -F "${file#"$root"/}:")
[ -n "$hits" ] || exit 0

printf 'check-design: нарушения в правленом файле (правила — src/design/README.md)\n%s\n' "$hits" >&2
exit 2
