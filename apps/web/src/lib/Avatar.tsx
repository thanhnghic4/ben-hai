/**
 * ════════════════════════════════════════════════════════════════
 *  ONE LETTER IN A CIRCLE — THE THING THE EYE LANDS ON FIRST
 * ════════════════════════════════════════════════════════════════
 *
 * Every list in this app is a list of people, and until now every row in it
 * opened with the same thing: a line of text. Thirty of those is a wall, and
 * a wall is scanned by reading it, which is the slow way. A round marker at
 * the head of each row gives the eye something to travel down and the thumb
 * something to aim beside — the shape every phone app uses for a person, for
 * the same reason.
 *
 * THE LETTER IS THE GIVEN NAME'S, not the surname's. Vietnamese names are
 * used back to front by everyone who speaks them: "Nguyễn Thị An" is An, and
 * a column of N's for half the parish would be no marker at all. This is the
 * rule the attendance card already followed; it moved here so the lists and
 * the card cannot drift apart.
 *
 * NO COLOUR. The obvious next step is a tint per person, and it is the wrong
 * one twice over: the app's palette is deliberately monochrome now, and the
 * four attendance statuses are the only coloured things on these screens
 * precisely so that colour there means something. A row of coloured discs
 * beside them would be noise competing with a signal.
 *
 * `aria-hidden`, always. The name is the next thing in the row and a screen
 * reader would otherwise announce "A, An Nguyễn Thị An". The circle is for
 * the eye alone.
 */
export function Avatar({
  name,
  size = 40,
}: {
  /** The full name; only its last word is used. */
  name: string;
  size?: number;
}) {
  return (
    <span
      aria-hidden
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
        width: size,
        height: size,
        borderRadius: '50%',
        background: 'var(--avatar-bg)',
        color: 'var(--fg-soft)',
        // Scaled from the circle rather than fixed, so the 40px list marker
        // and the 72px one on the attendance card are the same drawing at
        // two sizes instead of two drawings.
        fontSize: Math.round(size * 0.42),
        fontWeight: 700,
        lineHeight: 1,
        // The glyph is a capital with no descender; without this it sits a
        // hair high inside the circle at every size.
        paddingTop: 1,
      }}
    >
      {givenNameInitial(name)}
    </span>
  );
}

/** Vietnamese names are known by the GIVEN name — the last word. */
export function givenNameInitial(fullName: string): string {
  const parts = fullName.trim().split(/\s+/);
  return (parts[parts.length - 1] ?? '?').charAt(0).toUpperCase();
}
