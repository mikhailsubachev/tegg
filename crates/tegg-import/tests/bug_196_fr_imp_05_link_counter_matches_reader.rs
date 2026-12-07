//! Bug #196 (FR-IMP-05 AC-6, R147; docs/contracts/v1-import.md §6.4, §6.5): on the owner's real export the
//! accounting's independent link counter found 13 links fewer than the planner's reader (`import-scan`), so
//! `check_plan` reported a `Links` `TotalMismatch` although imported + reported = the planned total.
//!
//! A differential run of the two on synthetic text found where they part: a paragraph that starts with inline HTML
//! (the counter took it for an HTML block), an HTML comment block ended on its own line (the counter skipped to the
//! next blank line), and in the other direction Obsidian's inline `$math$`, indented code right after a heading or a
//! thematic break, and a block-level tag interrupting a paragraph. Each shape is one synthetic note added to a
//! test-time copy of `c22-link-shapes`; the reader's count per note is the CommonMark reading, and the counter must
//! give the same (§6.5: "a fixture that shows a real export doing this becomes a `bug_` test and a sharper rule").

mod common;

use common::*;
use tegg_import::accounting::{self, Class};
use tegg_import::Mapping;

/// (file stem, body, links the reader finds).
const SHAPES: &[(&str, &str, usize)] = &[
    ("Podtržení na začátku", "<u>Podtržený</u> text a [Cíl](../Pages/C%C3%ADl.md) za ním.\n", 1),
    ("Odkaz v podtržení", "<u>[Cíl](../Pages/C%C3%ADl.md)</u> a dál.\n", 1),
    ("Zvýraznění", "<mark>[[Cíl]]</mark>\n", 1),
    ("Span", "<span style=\"color: red\">[[Cíl]]</span> červeně\n", 1),
    ("HTML odkaz", "<a href=\"https://example.com/\">web</a> a [[Cíl]]\n", 1),
    ("Obrázek HTML", "<img src=\"https://example.com/a.png\"> [[Cíl]]\n", 1),
    ("Komentář HTML", "<!-- poznámka -->\n[[Cíl]] hned pod ním\n", 1),
    ("Komentář přes řádky", "<!--\n[[Cíl]] v komentáři\n-->\n[Cíl](../Pages/C%C3%ADl.md) pod ním\n", 1),
    ("Samotný tag", "<br>\n[[Cíl]] patří k bloku HTML\n\n[[Cíl]] už ne\n", 1),
    ("Div přeruší odstavec", "Text\n<div>[[Cíl]]</div>\n\n[[Cíl]]\n", 1),
    ("Matematika", "Vzorec $x [[Cíl]]$ a cena $5 za [[Cíl]] a $3\n", 1),
    ("Kód pod nadpisem", "# Nadpis\n    [[Cíl]]\n\n[[Cíl]]\n", 1),
    ("Kód pod čarou", "* * *\n    [[Cíl]]\n\n[[Cíl]]\n", 1),
    ("Dvojice webu", "[Příklad](https://example.com/a_(b))[Příklad - x](../Weblinks/P%C5%99%C3%ADklad%20-%20x%20(b).md)\n", 2),
];

#[test]
fn bug_196_fr_imp_05_link_counter_matches_reader() {
    let sb = sandbox();
    let src = source(&sb, "c22-link-shapes");
    for (stem, body, _) in SHAPES {
        write_raw(&src, &format!("PKM/Pages/{stem}.md"), format!("---\ntype: 'Page'\ntitle: {stem}\ntags: []\n---\n\n{body}").as_bytes());
    }
    let run = ok!(import_new(&sb, &src, SPACE, &Mapping::default(), &ok!(env(&sb), "env")), "import c22 with the shapes");

    let mut wrong = Vec::new();
    for (stem, _, want) in SHAPES {
        let note = format!("Pages/{stem}.md");
        let text = some!(read_text(&src, &format!("PKM/{note}")), "the note");
        let reader = links_of(&run.plan, &note).len();
        let counter = accounting::count_links(&text);
        if reader != *want || counter != reader {
            wrong.push(format!("{stem}: reader {reader} (expected {want}), counter {counter}"));
        }
    }
    assert!(wrong.is_empty(), "the counter and the reader agree on every shape (§6.5): {wrong:#?}");

    let links: Vec<_> = accounting::check_plan(&run.scan.source, &run.plan).into_iter().filter(|v| v.class == Class::Links).collect();
    assert!(links.is_empty(), "no Links violation on the plan (R147): {links:?}");
    assert_eq!(accounting::totals(&run.scan.source, SPACE).links, run.plan.links.len(), "the space's totals agree");
}
