//! Found while building slice SM-1 (docs/contracts/standard-markdown.md §3, §10; D-3172): an invalid `%` sequence in a
//! Markdown link's path is kept as written, whatever follows it, and the valid ones beside it are decoded.

use tegg_format::extract;

#[test]
fn bug_sm1_fr_lnk_02_invalid_percent_sequences_never_stop_the_reader() {
    for (url, want) in [
        ("./a%a\u{e1}.md", "./a%a\u{e1}.md"),
        ("./%\u{1F600}x.md", "./%\u{1F600}x.md"),
        ("./%+f.md", "./%+f.md"),
        ("./100%%20A.md", "./100% A.md"),
        ("./konec%.md", "./konec%.md"),
    ] {
        let x = std::panic::catch_unwind(|| extract(format!("[x]({url})\n").as_bytes(), "Pozn\u{e1}mka").links.into_iter().map(|l| l.target).collect::<Vec<_>>());
        assert_eq!(x.ok(), Some(vec![want.to_string()]), "{url}");
    }
}
