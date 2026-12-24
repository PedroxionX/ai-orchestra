//! What changes between two versions of a text, to see them side by side.

use serde::Serialize;
use ts_rs::TS;

/// Beyond this many combinations, what is between the first and the last difference counts as one change.
const MAX_WORK: usize = 4_000_000;

/// A run of text. `change` says which difference it belongs to; both versions use the same number.
#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct Stretch {
    pub text: String,
    pub change: Option<usize>,
}

#[derive(Debug, Clone, Default, PartialEq)]
pub(crate) struct Comparison {
    pub before: Vec<Stretch>,
    pub after: Vec<Stretch>,
    pub changes: usize,
}

pub(crate) fn compare(before: &str, after: &str) -> Comparison {
    let (a, b): (Vec<&str>, Vec<&str>) = (before.split_inclusive('\n').collect(), after.split_inclusive('\n').collect());
    // Neither the line endings nor a missing one at the end are a change.
    let same = common(&a, &b, |l| l.trim_end_matches(['\r', '\n']));
    let mut c = Comparison::default();
    let (mut i, mut j) = (0, 0);
    for (x, y) in same.into_iter().chain([(a.len(), b.len())]) {
        if i < x || j < y {
            words(&a[i..x].concat(), &b[j..y].concat(), &mut c);
        }
        if let (Some(l), Some(r)) = (a.get(x), b.get(y)) {
            push(&mut c.before, l, None);
            push(&mut c.after, r, None);
        }
        (i, j) = (x + 1, y + 1);
    }
    c
}

/// The new text with the line endings of the earlier one, as editors only write `\n`.
pub(crate) fn with_endings_of(before: &str, after: &str) -> String {
    let ending = |l: &str| if l.ends_with("\r\n") { "\r\n" } else { "\n" };
    let (a, b): (Vec<&str>, Vec<&str>) = (before.split_inclusive('\n').collect(), after.split_inclusive('\n').collect());
    let windows = a.iter().filter(|l| l.ends_with("\r\n")).count();
    if windows == 0 {
        return after.into();
    }
    // A line that stays keeps its own; a new one gets the usual one of the file.
    let usual = if windows * 2 >= a.len() { "\r\n" } else { "\n" };
    let mut endings = vec![usual; b.len()];
    for (x, y) in common(&a, &b, |l| l.trim_end_matches(['\r', '\n'])) {
        if a[x].ends_with('\n') {
            endings[y] = ending(a[x]);
        }
    }
    b.iter()
        .zip(endings)
        .map(|(l, e)| l.strip_suffix('\n').map_or_else(|| l.to_string(), |l| format!("{}{e}", l.trim_end_matches('\r'))))
        .collect()
}

/// Inside lines that changed, marks only the words that did; if hardly any stays, all of it.
fn words(before: &str, after: &str, c: &mut Comparison) {
    let n = Some(c.changes);
    c.changes += 1;
    let (a, b) = (tokens(before), tokens(after));
    let same = common(&a, &b, |w| w);
    let kept: usize = same.iter().map(|(x, _)| a[*x].trim().len()).sum();
    if kept * 2 < before.trim().len().max(after.trim().len()) {
        push(&mut c.before, before, n);
        push(&mut c.after, after, n);
        return;
    }
    let (kept_before, kept_after): (Vec<usize>, Vec<usize>) = same.into_iter().unzip();
    for (list, tokens, kept) in [(&mut c.before, a, kept_before), (&mut c.after, b, kept_after)] {
        for (i, t) in tokens.iter().enumerate() {
            push(list, t, n.filter(|_| kept.binary_search(&i).is_err()));
        }
    }
}

fn push(list: &mut Vec<Stretch>, text: &str, change: Option<usize>) {
    match list.last_mut().filter(|s| s.change == change) {
        Some(s) => s.text.push_str(text),
        None if text.is_empty() => {}
        None => list.push(Stretch { text: text.into(), change }),
    }
}

/// Words, spaces, and every other sign on its own.
fn tokens(text: &str) -> Vec<&str> {
    let kind = |c: char| if c.is_alphanumeric() || c == '_' { 1 } else { 2 * usize::from(c.is_whitespace()) };
    let mut list = vec![];
    let mut start = 0;
    let mut last = None;
    for (i, c) in text.char_indices() {
        if last.is_some_and(|l| l != kind(c) || l == 0) {
            list.push(&text[start..i]);
            start = i;
        }
        last = Some(kind(c));
    }
    list.push(&text[start..]);
    list
}

/// The longest list of elements that both have in the same order, as pairs of positions.
fn common(a: &[&str], b: &[&str], key: fn(&str) -> &str) -> Vec<(usize, usize)> {
    let equal = |i: usize, j: usize| key(a[i]) == key(b[j]);
    let least = a.len().min(b.len());
    let start = (0..least).take_while(|n| equal(*n, *n)).count();
    let end = (0..least - start).take_while(|n| equal(a.len() - 1 - n, b.len() - 1 - n)).count();
    let (rows, columns) = (a.len() - start - end, b.len() - start - end);
    let mut pairs: Vec<(usize, usize)> = (0..start).map(|n| (n, n)).collect();
    if rows * columns <= MAX_WORK {
        // How many are left in common from each pair of positions on.
        let mut left = vec![0u32; (rows + 1) * (columns + 1)];
        let at = |i: usize, j: usize| i * (columns + 1) + j;
        for i in (0..rows).rev() {
            for j in (0..columns).rev() {
                left[at(i, j)] =
                    if equal(start + i, start + j) { left[at(i + 1, j + 1)] + 1 } else { left[at(i + 1, j)].max(left[at(i, j + 1)]) };
            }
        }
        let (mut i, mut j) = (0, 0);
        while i < rows && j < columns {
            if equal(start + i, start + j) {
                pairs.push((start + i, start + j));
                (i, j) = (i + 1, j + 1);
            } else if left[at(i + 1, j)] >= left[at(i, j + 1)] {
                i += 1;
            } else {
                j += 1;
            }
        }
    }
    pairs.extend((0..end).rev().map(|n| (a.len() - 1 - n, b.len() - 1 - n)));
    pairs
}

#[cfg(test)]
mod tests {
    use super::*;

    /// With what changes between brackets.
    fn marked(list: &[Stretch]) -> String {
        list.iter().map(|s| if s.change.is_some() { format!("[{}]", s.text) } else { s.text.clone() }).collect()
    }

    fn check(before: &str, after: &str, left: &str, right: &str, changes: usize) {
        let c = compare(before, after);
        assert_eq!((marked(&c.before).as_str(), marked(&c.after).as_str(), c.changes), (left, right, changes));
        let whole = |l: &[Stretch]| l.iter().map(|s| s.text.as_str()).collect::<String>();
        assert_eq!((whole(&c.before).as_str(), whole(&c.after).as_str()), (before, after), "no text is lost");
    }

    #[test]
    fn line_endings_stay_as_they_were() {
        assert_eq!(with_endings_of("a\nb\n", "a\nc\n"), "a\nc\n");
        assert_eq!(with_endings_of("a\r\nb\r\nc", "a\nx\nb\nc"), "a\r\nx\r\nb\r\nc");
        assert_eq!(with_endings_of("a\r\nb\nc\r\nd\r\n", "a\nb\nc\nd\n"), "a\r\nb\nc\r\nd\r\n");
    }

    #[test]
    fn marks_only_what_changes() {
        check("a\nb\n", "a\nb\n", "a\nb\n", "a\nb\n", 0);
        check("a\r\nb", "a\nb\n", "a\r\nb", "a\nb\n", 0);
        check("", "uno\n", "", "[uno\n]", 1);
        check("uno\n", "", "[uno\n]", "", 1);
        check(
            "cantidad = 5\nmodos = 1\ncapturas = 9\n",
            "cantidad = 3\nmodos = 1\ncapturas = 6\n",
            "cantidad = [5]\nmodos = 1\ncapturas = [9]\n",
            "cantidad = [3]\nmodos = 1\ncapturas = [6]\n",
            2,
        );
        check("Está aquí.\nFin\n", "Está aquí. Y más.\nFin\n", "Está aquí.\nFin\n", "Está aquí.[ Y más.]\nFin\n", 1);
        check("a\nc\n", "a\nb nueva\nc\n", "a\nc\n", "a\n[b nueva\n]c\n", 1);
        check("Todo esto era distinto\n", "Nada queda igual ahora\n", "[Todo esto era distinto\n]", "[Nada queda igual ahora\n]", 1);
    }

    #[test]
    fn a_huge_change_does_not_take_forever() {
        let text = |x: &str| (0..5000).map(|n| format!("{x}{n}\n")).collect::<String>();
        assert_eq!(compare(&text("a"), &text("b")).changes, 1);
    }
}
