import type { DocumentChunk } from "../../services/library";

const commonWords = new Set("các một những được trong không cũng nhiều từng chúng người bằng theo trên dưới khi này cho của như hoặc để với tại đến là có sẽ hơn vào phần trang này thực hiện that this their with from have were been more some than into only then which about there and the for are was not".split(" "));

function keywords(text: string) {
  return [...new Set((text.toLocaleLowerCase("vi").match(/\p{L}{3,}/gu) ?? [])
    .filter(word => !commonWords.has(word)))];
}

export function pageStudyNotes(chunks: DocumentChunk[], page: number) {
  const ordered = chunks.filter(chunk => chunk.page_start === page && chunk.page_end === page)
    .sort((left, right) => left.chunk_index - right.chunk_index);
  let text = "";
  for (const chunk of ordered) {
    // The PDF processor stores overlapping 150-character windows.
    let overlap = Math.min(text.length, chunk.text.length, 150);
    while (overlap > 0 && text.slice(-overlap) !== chunk.text.slice(0, overlap)) overlap--;
    if (overlap < 12) overlap = 0;
    text += (text && !overlap ? " " : "") + chunk.text.slice(overlap);
  }
  text = text.replace(/\s+/g, " ").trim();

  const sentences = text.match(/.+?(?:[.!?;。]+(?=\s|$)|$)/gu) ?? [];
  const candidates = [...new Set(sentences.map(item => item.trim()))]
    .filter(item => item.length >= 28 && item.length <= 440 && keywords(item).length >= 3)
    .map((excerpt, position) => ({ excerpt, position, words: keywords(excerpt) }));
  const occurrences = new Map<string, number>();
  for (const item of candidates) {
    for (const word of item.words) occurrences.set(word, (occurrences.get(word) ?? 0) + 1);
  }
  const important = candidates.map(item => ({
    ...item,
    score: item.words.reduce((sum, word) => sum + (occurrences.get(word) ?? 1), 0) / item.words.length,
  })).sort((left, right) => right.score - left.score || left.position - right.position)
    .slice(0, 3).sort((left, right) => left.position - right.position);

  return { text, excerpts: important.map(item => item.excerpt) };
}
