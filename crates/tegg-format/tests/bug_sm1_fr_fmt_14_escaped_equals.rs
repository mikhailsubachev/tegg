//! Slice SM-1, QA review: a run of `=` that Docs escaped is no highlight, so it must not become a heading's underline.
//! The same case is in packages/doc/test/bug_sm1_review.test.ts.

#[test]
fn bug_sm1_fr_fmt_14_ac10_escaped_equals_signs_stay_text() {
    let t = "---\n\ntitle: Z\n\n---\n\nText\n\\=====\n\\==a\\==\n";
    let out = tegg_format::undocs(t);
    assert!(out.ends_with("Text\n\\=====\n==a==\n"), "{out}");
}
