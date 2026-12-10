# Pages

Read this when a board has more than one page, when a request's view context has `page`, or when someone asks
for a new page or to move things between pages.

A board can be split into pages. Each page is a separate canvas and only one is on screen at a time: the list
at the top left of the board opens the others. Nothing on another page shows while they look at this one.

## Which page a request is about

- `page` in the view context is the id of the page the person has open. On a board with only the first page it
  is left out.
- Work on that page unless the request names another page or the whole board: place, change, tidy and sum up
  only what is on it.
- If what you change makes something on another page wrong, don't touch that page; say what is now out of date
  and offer to fix it. The person can't see it change from where they are.
- Told no page, take the page the request fits.

## Which page an element is on

- An element's `page` field holds its page's id. An element without one is on the first page, `p1`.
- Write `page` as the first field of every element you add to any other page, so none slips onto `p1`.
  The area of your claim takes the same `page`.
- An arrow connects two things on the same page. `open-artifacts check` warns about an arrow whose ends sit on
  different pages: it shows on neither.
- To move an element to another page, `update` its `page`; move the arrows on it with it.
- Ids and `board/meta` `order` span all pages: a new id must not exist on any page, and `order` still lists
  every element of every page.
- Elements on other pages don't take room on this one. Look for open ground among what shares the page.
- The limit of 3,000 items counts every page together.

## The page list

`board/pages` is `{"pages": {"<id>": {"name": "…", "at": 2, "parent": null}}}`:

- `at` sorts the list; a page with a `parent` is listed under that page.
- `"gone": true` marks a page someone deleted. Leave it: its id stays taken.
- The first page is listed even before it has an entry, and so is any page an element names. A page without a
  name shows as "Page" and its place in the list.

Add a page only when someone asks for one. `update` `board/pages` with nothing but the new entry: an id of `p`
and a number no page has used, its `name`, and an `at` higher than any other page's. Then add its elements with
that `page`. Never `set` `board/pages` once it has entries: a `set` drops every page it doesn't list.

A crowded page gets slow to pan and zoom. When one is filling up, or the person turns to a new subject, suggest
a new page.
