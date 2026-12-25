//! The XML that JUnit made common: Gradle, Maven, pytest, Vitest and Node write it, each in its own way.

use super::report::{From, Outcome, Report, Reported, Unloaded};
use quick_xml::escape::resolve_predefined_entity;
use quick_xml::events::{BytesStart, Event};
use quick_xml::{Reader, XmlVersion};

const START: &str = "<testsuite";

pub(super) fn starts(text: &str) -> Option<usize> {
    text.find(START)
}

/// There may be something before and after, and more than one: some tools write one for each part of the project.
pub(super) fn read(text: &str) -> Report {
    let mut report = Report::default();
    let mut rest = text;
    while let Some(start) = starts(rest) {
        rest = &rest[start..];
        match document(rest, &mut report) {
            Some(end) => rest = &rest[end..],
            None => {
                report.cut = true;
                break;
            }
        }
    }
    report
}

/// What is known of a test while its element is open.
struct Open {
    class: String,
    file: Option<String>,
    name: String,
    outcome: Outcome,
    message: String,
    detail: String,
}

/// Where it ends. `None` if it isn't whole; what could be read stays.
fn document(xml: &str, report: &mut Report) -> Option<usize> {
    let mut reader = Reader::from_str(xml);
    let mut depth = 0;
    let mut suites: Vec<String> = vec![];
    let mut test: Option<Open> = None;
    // Inside the element that says why it failed.
    let mut telling = false;
    loop {
        let event = reader.read_event().ok()?;
        match &event {
            Event::Start(e) | Event::Empty(e) => {
                let empty = matches!(event, Event::Empty(_));
                match e.local_name().into_inner() {
                    "testsuite" if !empty => suites.push(attribute(e, "name").unwrap_or_default()),
                    "testcase" => {
                        let open = opened(e, &suites);
                        if empty { close(open, report) } else { test = Some(open) }
                    }
                    kind @ ("failure" | "error" | "skipped") => {
                        if let Some(t) = &mut test {
                            let failed = kind != "skipped";
                            // The first reason is the one that matters.
                            if failed && t.outcome != Outcome::Failed {
                                t.message = attribute(e, "message").unwrap_or_default();
                                telling = !empty;
                            }
                            t.outcome = t.outcome.max(if failed { Outcome::Failed } else { Outcome::Skipped });
                            if !failed && t.outcome == Outcome::Passed {
                                t.outcome = Outcome::Skipped;
                            }
                        }
                    }
                    _ => {}
                }
                depth += usize::from(!empty);
            }
            Event::End(e) => {
                depth -= 1;
                match e.local_name().into_inner() {
                    "testsuite" => drop(suites.pop()),
                    "testcase" => test.take().into_iter().for_each(|t| close(t, report)),
                    "failure" | "error" => telling = false,
                    _ => {}
                }
            }
            Event::Text(t) if telling => say(&mut test, &t.xml10_content()),
            Event::CData(t) if telling => say(&mut test, &t.xml10_content()),
            Event::GeneralRef(r) if telling => {
                let own = r.resolve_char_ref().ok().flatten().map(String::from);
                say(&mut test, &own.or_else(|| resolve_predefined_entity(r).map(String::from)).unwrap_or_else(|| format!("&{};", &**r)));
            }
            Event::Eof => return None,
            _ => {}
        }
        if depth == 0 && matches!(event, Event::End(_) | Event::Empty(_)) {
            return usize::try_from(reader.buffer_position()).ok();
        }
    }
}

fn say(test: &mut Option<Open>, text: &str) {
    if let Some(t) = test {
        t.detail += text;
    }
}

fn attribute(e: &BytesStart, name: &str) -> Option<String> {
    let found = e.attributes().with_checks(false).flatten().find(|a| a.key.local_name().into_inner() == name)?;
    let text = found.normalized_value(XmlVersion::Implicit1_0).map_or_else(|_| found.value.to_string(), |v| v.into_owned());
    Some(text).filter(|t| !t.is_empty())
}

fn opened(e: &BytesStart, suites: &[String]) -> Open {
    let mut class = attribute(e, "classname").unwrap_or_default();
    let file = attribute(e, "file");
    let name = attribute(e, "name").unwrap_or_default();
    // Gradle writes the parentheses of the method and Maven doesn't.
    let mut name = name.strip_suffix("()").unwrap_or(&name).to_string();
    // Node: the groups that the test is in. The file goes apart.
    if file.is_some() && (class == suites.join(".") || (suites.is_empty() && class == "test")) {
        name = suites.iter().chain([&name]).filter(|t| !t.is_empty()).cloned().collect::<Vec<_>>().join(" > ");
        class.clear();
    }
    Open { class, file, name, outcome: Outcome::Passed, message: String::new(), detail: String::new() }
}

fn close(t: Open, report: &mut Report) {
    let detail = t.detail.trim_matches('\n').trim_end().to_string();
    let first = || detail.lines().find(|l| !l.trim().is_empty()).unwrap_or_default().trim().to_string();
    let message = if t.message.trim().is_empty() { first() } else { t.message.trim().to_string() };
    if t.outcome == Outcome::Failed
        && let Some(file) = never_ran(&t)
    {
        // The text says where. The one of Node, only that it failed.
        let message = if t.file.is_none() && !detail.is_empty() { detail } else { message };
        report.broken.push(Unloaded { file, line: None, message });
        return;
    }
    let (message, detail) = if t.outcome == Outcome::Failed { (message, detail) } else { Default::default() };
    report.tests.push(Reported { from: From::Class { class: t.class, file: t.file }, name: t.name, outcome: t.outcome, message, detail });
}

/// A file that can't be loaded comes as one more test, called like the file.
fn never_ran(t: &Open) -> Option<String> {
    match &t.file {
        Some(f) if t.name.contains('.') && f.replace('\\', "/").ends_with(&t.name.replace('\\', "/")) => Some(f.clone()),
        None if !t.name.is_empty() && t.class == t.name => Some(t.name.clone()),
        None if t.class.is_empty() && t.message == "collection failure" => Some(t.name.clone()),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn short(r: &Report) -> Vec<(&str, &str, Outcome)> {
        let class = |t: &'_ Reported| match &t.from {
            From::Class { class, .. } => class.clone().leak() as &str,
            _ => "",
        };
        r.tests.iter().map(|t| (class(t), t.name.as_str(), t.outcome)).collect()
    }

    #[test]
    fn pytest_goes_to_the_terminal_with_everything_else() {
        let r = read(include_str!("../../tests/reports/pytest.txt"));
        assert_eq!(
            short(&r),
            [
                ("tests.test_calc", "test_cobra_por_noche", Outcome::Failed),
                ("tests.test_calc", "test_cero[1]", Outcome::Passed),
                ("tests.test_calc", "test_cero[2]", Outcome::Passed),
                ("tests.test_calc.TestCosa", "test_dentro", Outcome::Failed),
                ("tests.test_calc", "test_luego", Outcome::Skipped),
            ]
        );
        assert!(r.tests[0].message.starts_with("assert 0.0 == 2400.0\n +  where 0.0 = calcular(3)\n"), "{}", r.tests[0].message);
        assert!(r.tests[0].detail.ends_with("tests/test_calc.py:6: AssertionError"), "{}", r.tests[0].detail);
        assert_eq!(r.tests[3].message, "ValueError: ñ <malo> & #x1B[31mrojo");
        assert!(!r.cut && r.broken.is_empty());
    }

    #[test]
    fn a_file_that_does_not_load_is_not_a_test() {
        let r = read(include_str!("../../tests/reports/pytest-carga.txt"));
        assert!(r.tests.is_empty());
        assert_eq!(r.broken[0].file, "tests.test_carga");
        assert!(r.broken[0].message.contains("cannot import name 'no_existe'"), "{}", r.broken[0].message);

        let r = read(include_str!("../../tests/reports/vitest.txt"));
        assert_eq!(r.broken.iter().map(|b| b.file.as_str()).collect::<Vec<_>>(), ["src/carga.test.ts"]);
        assert!(r.broken[0].message.starts_with("Error: Cannot find module './no-existe'"), "{}", r.broken[0].message);
        assert_eq!(r.tests.len(), 4);
        assert_eq!((r.tests[0].name.as_str(), r.tests[0].outcome), ("buscar > no regresa ocupados", Outcome::Failed));

        let r = read(include_str!("../../tests/reports/node.txt"));
        assert_eq!(r.broken.iter().map(|b| b.file.as_str()).collect::<Vec<_>>(), ["/proyecto/web/carga.test.js"]);
    }

    #[test]
    fn node_says_the_groups_of_a_test() {
        let r = read(include_str!("../../tests/reports/node.txt"));
        let names: Vec<_> = r.tests.iter().map(|t| (t.name.as_str(), t.outcome)).collect();
        use Outcome::*;
        assert_eq!(names, [("grupo > uno", Passed), ("grupo > dos", Failed), ("suelta", Failed), ("luego", Skipped), ("falta", Skipped)]);
        assert_eq!(r.tests[1].message, "no son iguales\n\n1 !== 2");
        assert_eq!(r.tests[1].from, From::Class { class: String::new(), file: Some("/proyecto/web/a.test.js".into()) });
    }

    #[test]
    fn gradle_and_maven_call_a_test_the_same() {
        for text in [include_str!("../../tests/reports/gradle.xml"), include_str!("../../tests/reports/maven.xml")] {
            let r = read(text);
            let tarde = r.tests.iter().find(|t| t.name == "cancelaTarde").unwrap();
            assert_eq!(tarde.from, From::Class { class: "com.mirador.ReservaTest".into(), file: None });
            assert!(tarde.message.ends_with("expected: <1200> but was: <0>"));
            assert!(tarde.detail.contains("ReservaTest.cancelaTarde(ReservaTest.java:5)"));
            assert!(r.tests.iter().any(|t| t.name == "luego" && t.outcome == Outcome::Skipped));
        }
    }

    #[test]
    fn several_in_a_row_are_one_report_and_half_of_one_says_so() {
        let one = r#"<testsuite name="s"><testcase classname="A" name="a"/></testsuite>"#;
        let two = r#"<?xml version="1.0"?><testsuites><testsuite name="s"><testcase classname="B" name="b"><failure message="x"/></testcase></testsuite></testsuites>"#;
        let r = read(&format!("antes {one}\nen medio\n{two} después"));
        assert_eq!(short(&r), [("A", "a", Outcome::Passed), ("B", "b", Outcome::Failed)]);
        assert!(!r.cut);
        let r = read(r#"<testsuites><testsuite name="s"><testcase classname="A" name="a"/><testcase classname="A" na"#);
        assert_eq!(short(&r), [("A", "a", Outcome::Passed)]);
        assert!(r.cut);
        assert_eq!(read(r#"<testsuites><testsuite name="pytest" tests="0" /></testsuites>"#), Report::default());
    }

    #[test]
    fn an_entity_of_the_file_is_never_opened() {
        let r = read(
            r#"<testsuites><testsuite name="s"><testcase classname="A" name="a"><failure>&secreto; &amp; &#241;</failure></testcase></testsuite></testsuites>"#,
        );
        assert_eq!(r.tests[0].detail, "&secreto; & ñ");
    }
}
