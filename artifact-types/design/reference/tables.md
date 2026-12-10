# Tables

A data table (rows of records or numbers, specs, the lines of an invoice, features compared side by side) is one
plain `<table>`, never a grid or rows of flex boxes. Things that only look like lists (a price list, a menu, a timetable, an
agenda, a list on a phone screen) are layouts of their own: design them freely and skip this page.

This page fixes the structure only. How the table looks is part of the design like anything else: its rules, header,
type, spacing, emphasis, and what goes in a cell (status chips, avatars, icons, a second line).

- One `<thead>` row at most, then the `<tbody>` rows, with totals in a `<tfoot>`. Every row has the same number of
  cells; an empty cell holds `<br>`. Column headings are `<th scope="col">`; a cell that names its row is
  `<th scope="row">`.
- Every row and cell is written out literally. Don't wrap the table, a row or a cell in `sc-for`, `sc-if`, an
  import or a `{{hole}}`; inside a cell they are fine. Generate the rows with `sc-for` only for a table that must
  sort, filter or follow state, and accept that nobody can then edit those rows by hand.
- No `colspan`, `rowspan`, `<colgroup>` or `<col>`. Rows that form a group get their own table under their own
  heading. Give the table a width and give each cell of the first row an inline `width` in `%`; no other cell gets a
  width. Keep `{{holes}}` out of the `style` of the table and of its header cells.
- Put a column's or a row's styling (its alignment, a highlighted plan, a bold total) on every one of its cells, so
  it moves when they move. Styling tied to a place in the table rather than to its content (the last row without a
  bottom rule, padding at the outer edge) is written once, in `<helmet><style>`, with selectors that start from the
  table's class: `.t tbody tr:last-child td`.
- `overflow: clip`, `border-collapse: separate` and `border-spacing: 0` on the table's class let Radius round its
  corners. Draw rules on cells, never on rows, and on one side of each cell, so no rule is drawn twice.
- To arrange what sits in a cell, wrap it in an element inside the cell. Never set `display` on the table or any of
  its parts.

A design system with a table component: use that. Without one: the plain table, styled with the system's tokens.

These rules are for tables you write. A table already on the canvas is edited or restyled in the structure it has,
merged cells and all, unless the person asks for it to be rebuilt.
