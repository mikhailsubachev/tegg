//! D-3608's QA review: the excerpt of a row whose cells hold lists has one space between words, the same as the
//! TypeScript twin (packages/doc/test/bug_d3608qa_fr_edt_02_ac41_excerpt_words.test.ts, the same cases).

use tegg_format::*;

#[test]
fn bug_d3608qa_fr_edt_02_ac41_one_space_between_words() {
    for (row, want) in [
        ("| [[Cíl]] | <ul> <li>Hala</li> </ul> | ž |", "<0> · Hala · ž"),
        ("| <ul><li>Hala</li> <li> #projekt</li></ul> | [[Cíl]] | ž |", "Hala #projekt · <0> · ž"),
        ("| Hala<br>![x](../_attachments/a.png) | á | ž |", "Hala <0> · á · ž"),
    ] {
        let x = extract(format!("| Č | D | E |\n|---|---|---|\n{row}\n").as_bytes(), "Malá");
        let got: Vec<String> = x
            .blocks
            .iter()
            .map(|b| {
                b.segments
                    .iter()
                    .map(|s| match s {
                        Segment::Text { text, .. } => text.clone(),
                        Segment::Link { link, .. } => format!("<{link}>"),
                    })
                    .collect()
            })
            .collect();
        assert_eq!(got, vec![want.to_string()], "{row}");
    }
}
