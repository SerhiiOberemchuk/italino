/**
 * Приблизний колір-зразок для назви з CRM українською або англійською. Потрібен для
 * кружечків у картці товару; точний відтінок продавець бачить на фото.
 */
const SWATCHES: [RegExp, string][] = [
  [/чорн|\bblack\b/, "#14110f"],
  [/біл|\bwhite\b/, "#ffffff"],
  [/бордо|\bbordeaux\b|\bburgundy\b/, "#7a1f2b"],
  [/червон|іржав|\bred\b/, "#e0332a"],
  [/темно-син|нічн|navy/, "#1b2a4a"],
  [/яскраво-син|royal|роял/, "#2456d6"],
  [/світло-блакит|\blight blue\b/, "#bfe0ff"],
  [/блакит|небесн|\bsky blue\b/, "#7db4f5"],
  [/син|\bblue\b/, "#1e3a8a"],
  [/темно-зелен|\bdark green\b/, "#1f5e3a"],
  [/смарагд/, "#0f9d6e"],
  [/петрол/, "#1f6f7a"],
  [/м.ятн|мятн/, "#a7f3d0"],
  [/матча/, "#9dbf6a"],
  [/яблучн|лайм|\bgreen apple\b|\blime\b/, "#a3e635"],
  [/зелен|\bgreen\b/, "#2f9e44"],
  [/помаранч|оранж|\borange\b/, "#f97316"],
  [/жовт|\byellow\b/, "#facc15"],
  [/фукс/, "#d6289a"],
  [/рожев|\bpink\b/, "#f472b6"],
  [/слив/, "#5b2a86"],
  [/фіолет|бузк|\bpurple\b|\bviolet\b/, "#7c3aed"],
  [/коричн|\bbrown\b/, "#7c4a2d"],
  [/натур|беж|крем|\bnatural\b|\bbeige\b|\bcream\b/, "#e8dcc5"],
  [/сріб|\bsilver\b/, "#c0c0c0"],
  [/сір|\bgr[ae]y\b/, "#8e8e8e"],
  [/прозор|\btransparent\b|\bclear\b/, "#e5f0ff"],
];

export function swatchColor(name: string): string {
  const lower = name.toLowerCase();
  for (const [pattern, hex] of SWATCHES) {
    if (pattern.test(lower)) return hex;
  }
  return "#d4cfc7";
}
