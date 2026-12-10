# Reading a new canvas through

Creating, step 7: done once, after `open-artifacts check` reports no errors and before your last message. The canvas
is already open in the person's browser, so nobody waits on it.

This is a reading pass. Never render, screenshot or open the canvas for it (no Playwright, headless browser or
installs).

1. Take each artboard's source from the top and lay it out in your head the way a browser would.
2. For every block of text, work out from its box width and `font-size` how many lines it breaks into. Lines times
   line height, plus padding and `gap`, gives its height.
3. Total each column or stack and hold it against the box around it, then against the frame's `w` and `h` in the
   index. Do the same along each row for widths.
4. Follow every `{{hole}}` back to `renderVals()`, and every `<sc-for>` to the list it walks.
5. With those numbers, go block by block looking for faults.

Faults are: text clipped, running past its box or the frame, or overlapping other text; blocks on top of each other;
a `{{hole}}` that shows as literal text; a space left blank that should hold something. The sums are estimates, so a
block that only just fits is not a fault on that alone.

Fix only real faults, all in one pass, then run `check` again. Leave the wording alone, and change a type size
only when nothing else makes the text fit. Found nothing? Change nothing. There is no second read-through.

Only now write your last message: the folder and its link, one line about what you made and what you assumed, and
one about what this pass fixed, or that there was nothing to fix.
