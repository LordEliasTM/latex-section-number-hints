<div align="center">

# LaTeX Section Number Hints

**See your PDF’s section numbers right in VS Code.**

[![Latest release](https://img.shields.io/github/v/release/LordEliasTM/latex-section-number-hints?logo=github)](https://github.com/LordEliasTM/latex-section-number-hints/releases/latest)
[![CI](https://github.com/LordEliasTM/latex-section-number-hints/actions/workflows/ci.yml/badge.svg)](https://github.com/LordEliasTM/latex-section-number-hints/actions/workflows/ci.yml)
[![MIT license](https://img.shields.io/badge/License-MIT-green)](LICENSE)

<img width="768" height="228" alt="VS Code showing shaded inlay hints for LaTeX section 2 and subsections 2.1 and 2.2" src="https://github.com/user-attachments/assets/80abaa00-868b-4e7f-8aa1-432774f7b37b" />

*The shaded numbers mark each heading’s place in the compiled document.*

</div>

When a reviewer points to section 2.2, you can spot the number beside the heading in your `.tex` file. The extension reads numbering from LaTeX’s `.toc` or `.aux` and displays it as editor-only inlay hints.

Hints appear on unstarred `\part`, `\chapter`, `\section`, `\subsection`, and `\subsubsection` commands whose titles match the compiled output.

## AI disclosure

This project was created using AI agents, including the extension code, tests, documentation, and icon.

## Install in VS Code

1. Download the `.vsix` under **Assets** in the [latest GitHub release](https://github.com/LordEliasTM/latex-section-number-hints/releases/latest).
2. In VS Code, run **Extensions: Install from VSIX…** from the Command Palette and select the downloaded file.

## Requirements

- Compile the document once so a `.toc` or `.aux` exists.
- `editor.inlayHints.enabled` must be on.

## Root and TOC discovery

Root file, first match wins:

1. `latexSectionNumberHints.rootFile`
2. `%!TEX root = ../main.tex`
3. Nearest `main.tex` in a parent directory (up to the workspace folder)
4. The current file

TOC file: `latexSectionNumberHints.tocFile` if set. Otherwise `<root>.toc`, then `<root>.aux`, each searched in:

1. LaTeX Workshop `latex-workshop.latex.auxDir` and `latex-workshop.latex.outDir`
2. `<root dir>/.latex-build/`
3. `<root dir>/`

The `.aux` fallback works without `\tableofcontents` and follows `\include`d `.aux` files.

## Settings

| Setting | Default | Description |
| --- | --- | --- |
| `latexSectionNumberHints.enabled` | `true` | Enable hints. |
| `latexSectionNumberHints.rootFile` | `""` | Root `.tex`, relative to workspace folder. |
| `latexSectionNumberHints.tocFile` | `""` | `.toc` or `.aux` path, relative to root directory. Supports `%DIR%`, `%DOCFILE%`, `${workspaceFolder}`. |

## Commands

- `LaTeX Section Number Hints: Refresh`
- `LaTeX Section Number Hints: Show Status`

## Development

```sh
npm install
npm test        # lint, type-check, tests
npm run vsix    # build installable .vsix
```

Press `F5` to launch an Extension Development Host.

| Path | Purpose |
| --- | --- |
| `src/latex.ts` | Source/TOC parsing and matching (no VS Code dependency) |
| `src/paths.ts` | Path resolution helpers |
| `src/extension.ts` | Inlay hint provider, commands, file discovery |
