/**
 * ════════════════════════════════════════════════════════════════
 *  SEARCHING VIETNAMESE NAMES ON A PHONE KEYBOARD
 * ════════════════════════════════════════════════════════════════
 *
 * Nobody standing in a churchyard types "Nguyễn Thị Ngọc" with the tone
 * marks. They type "ngoc", and a search that only matches the accented form
 * finds nothing — which reads as "that child is not in this class" and is
 * exactly the wrong answer.
 *
 * NFD splits a letter from its combining marks so they can be stripped;
 * `đ` is a LETTER in Vietnamese, not a d with a mark, so it survives that and
 * has to be replaced by hand. Forgetting it means "Đỗ Văn Hải" cannot be
 * found by typing "do van hai".
 *
 * This lives on the client because the search it powers runs against the
 * roster already cached in IndexedDB — with no network, which is the whole
 * point on a Sunday morning.
 */
export function normalizeVn(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();
}

/**
 * Every word of the query must appear somewhere in the name.
 *
 * Token-wise rather than as one substring, so "an nguyen" finds "Nguyễn Văn
 * An" — people search by the given name first (that is how Vietnamese names
 * are used) and then add the surname to narrow it down, in whatever order
 * comes to mind.
 */
export function matchesName(
  query: string,
  fields: { fullName: string; saintName: string; publicCode: string },
): boolean {
  const q = normalizeVn(query);
  if (!q) return true;

  // The code on the QR card is matched whole: someone reading one off a card
  // wants that one child, not every child whose code shares a fragment.
  if (normalizeVn(fields.publicCode) === q) return true;

  const haystack = `${normalizeVn(fields.fullName)} ${normalizeVn(fields.saintName)}`;
  return q.split(/\s+/).every((token) => haystack.includes(token));
}
