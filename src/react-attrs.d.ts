import "react";

// Атрибуты, которых ещё нет в типах React (src/utils/noSuggestions.ts)
declare module "react" {
  interface HTMLAttributes<T> {
    writingsuggestions?: "true" | "false";
  }
}
