---
id: 01M9ZZZZZZZZZZZZZZZZZZZZZZ
type: page
title: Drive dialect probe
review: unreviewed
created: 2026-12-12T18:00:00+01:00
modified: 2026-12-12T18:00:00+01:00
tags:
  - jira
  - můj-štítek
related: "[[My page]]"
---
First paragraph, plain text. Příliš žluťoučký kůň.

Links: [[my task]], [[my page (2)|alias text]], [[My page#Heading]], [[My page#^abc123]].

Tags: #jira and #my_tag and (#čeština).

Marks: *em*, _em2_, **strong**, ~~strike~~, ==highlight==, `code`, $x^2$, %%comment%%.

URLs: https://example.com/a_b, eva@example.com, [text](https://example.com), [note](My%20page.md).

Escapes: 1 * 2, a_b_c, \[x], 5 < 6 & 7 > 3, snake_case.

Line one
line two soft break

Block with id ^abc123

# Heading 1

### Heading 3

- a
- b
  - nested
    - deeper
- c

* star list

1. one
2. two
   1. sub

- [ ] open task
- [x] done task
  - [ ] nested task

> quote line
> second line

> [!note] Callout title
> body [[my task]]

> [!warning]- Folded
> hidden

> [!mindmap|spider]
> - idea
>   - child
>     - grandchild
>   - child 2

![[my task]]

![[Pasted image 20260102030405.png|400]]

```js
const a = "[[not a link]]";
```

```query
type: task
where:
  status: Open
```

| A | B |
| --- | --- |
| [[my task\|t]] | #jira |

---

$$
x^2
$$

<div>html block</div>

Last paragraph.
