/** Стабільний CSS-ident для ключів моделей, включно з пробілами та Unicode. */
export function productTransitionName(key: string): string {
  return `product-image-${Array.from(key, (character) => character.codePointAt(0)!.toString(16)).join("-")}`;
}
