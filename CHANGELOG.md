# Changelog

## [0.2.1] - 2026-12-04

- Add an extension icon.
- Disclose the use of AI agents in the README.

## [0.2.0] - 2026-12-04

- Fall back to `<root>.aux` when no `.toc` exists (e.g. no `\tableofcontents`). Follows `\include`d `.aux` files.
- `latexSectionNumberHints.tocFile` accepts `.aux` files.

## [0.1.1] - 2026-12-04

- Fix: only the first chapter got hints when a file contains several chapters.
- Fix: repeated titles (e.g. "Overview" in every chapter) are disambiguated by neighbouring headings.
- Fix: titles containing `~` or commands like `A\textbf{B}` didn't match the `.toc`.
- Fix: `\part` numbers from standard classes (article, report, book) were not detected.
- Also look for the `.toc` in LaTeX Workshop's `latex.outDir`.
- Faster matching on large documents; parse results are reused while scrolling.

## [0.1.0] - 2026-09-07

- Inlay hints for compiled part, chapter, section, subsection, and subsubsection numbers.
- Automatic root discovery for split documents and LaTeX Workshop aux directories.
- Hints refresh when `.toc` files change.
