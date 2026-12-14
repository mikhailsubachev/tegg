//! QA review of slice NH part three (qa/reviews/slice-nh-build.md F1, F4): a change of Aliases or Source in a type file
//! written by hand: its properties on one line, CRLF line ends, a comment on the `removed` line.
use tegg_schema::*;

fn go(text: &str, op: TypeOp) -> Result<Option<String>, SchemaError> {
    patch("kniha", text, &[op], &PatchContext { others: &[] })
}
fn rename(key: &str) -> TypeOp {
    TypeOp::UpdateAttribute { key: key.into(), change: AttrChange { name: Some("Zdroj".into()), ..Default::default() } }
}
fn source() -> AttrDef {
    AttrDef { key: "source".into(), name: "Source".into(), r#type: AttrType::Text, default: None, required: false, options: vec![], to: None, multiple: false, description: None, built_in: false, icon: None }
}

const ONE_LINE: &str = "version: 1\nname: Kniha\nplural: Knihy\nfolder: Knihy\nattributes: [{ key: autor, name: Autor, type: text }, { key: stav, name: Stav, type: text }]\n";

#[test]
fn bug_nhqa_fr_typ_04_properties_on_one_line_are_never_overwritten() {
    for (what, op) in [
        ("rename Source", rename("source")),
        ("Aliases gets an icon", TypeOp::SetAttributeIcon { key: "aliases".into(), icon: Some("at-sign".into()) }),
        ("move Source to the top", TypeOp::MoveAttribute { key: "source".into(), to: 0 }),
        ("remove Autor", TypeOp::RemoveAttribute("autor".into())),
    ] {
        assert_eq!(go(ONE_LINE, op), Err(SchemaError::Invalid), "{what}: refused, nothing written");
    }
    let two = ONE_LINE.replace("attributes: [{", "attributes:\n  [{");
    assert_eq!(go(&two, rename("source")), Err(SchemaError::Invalid), "the list on the next line");
    let gone = ONE_LINE.replace("attributes:", "removed: [source]\nattributes:");
    assert_eq!(go(&gone, TypeOp::AddAttribute(source())), Err(SchemaError::Invalid), "add Source again");
    let item = ONE_LINE.replace("key: stav, name: Stav", "key: source, name: Zdroj");
    assert_eq!(go(&item, TypeOp::RemoveAttribute("source".into())), Err(SchemaError::Invalid), "remove a Source item");
    // An implicit one has no lines there: removing it only writes `removed`.
    assert_eq!(go(ONE_LINE, TypeOp::RemoveAttribute("source".into())), Ok(Some(gone)), "remove the implicit Source");
    // An empty list is no such list.
    for empty in ["attributes: []\n", "attributes:\n", "attributes: ~\n"] {
        let text = format!("version: 1\nname: Kniha\nplural: Knihy\nfolder: Knihy\n{empty}");
        assert!(matches!(go(&text, rename("source")), Ok(Some(t)) if t.contains("name: Zdroj")), "{empty:?}: the item is written");
    }
}

#[test]
fn bug_nhqa_ar_07_crlf_and_comments_stay() {
    let lf = "version: 1\nname: Kniha\nplural: Knihy\nfolder: Knihy\npreview: [autor]\nattributes:\n  - key: autor\n    name: Autor\n    type: text\n";
    for (what, op) in [("remove", TypeOp::RemoveAttribute("source".into())), ("rename", rename("source")), ("move", TypeOp::MoveAttribute { key: "source".into(), to: 0 })] {
        let want = go(lf, op.clone()).expect("the patch").expect("a change").replace('\n', "\r\n");
        assert_eq!(go(&lf.replace('\n', "\r\n"), op), Ok(Some(want)), "{what}: CRLF everywhere");
    }
    let noted = lf.replace("attributes:", "removed: [aliases] # bez jmen\nattributes:");
    assert_eq!(go(&noted, TypeOp::RemoveAttribute("source".into())), Ok(Some(noted.replace("[aliases]", "[aliases, source]"))), "the comment stays");
}
