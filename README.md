# LaTeX Section Number Hints

Shows compiled section numbers from the `.toc` (or `.aux`) file as inlay hints in LaTeX source.

<img width="768" height="228" alt="image" src="https://github.com/user-attachments/assets/80abaa00-868b-4e7f-8aa1-432774f7b37b" />

`\section{Requirements}` is displayed as `\section{4.1 Requirements}`. The file is not modified.

- Supports `\part`, `\chapter`, `\section`, `\subsection`, `\subsubsection`.
- Starred commands are ignored.
- Headings whose title doesn't match the compiled TOC get no hint.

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
