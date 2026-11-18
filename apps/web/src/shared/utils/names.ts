const HONORIFICS = new Set(["dr", "mr", "mrs", "ms", "md", "prof", "engr"]);

/** "Dr Monir Uddin" -> "Monir", "Misbah Khan" -> "Misbah". Skips titles such as Dr and Md. */
export function firstName(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const first = words.find((word) => !HONORIFICS.has(word.replace(/\.$/, "").toLowerCase()));
  return first ?? words[0] ?? "";
}
