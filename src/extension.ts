import * as path from 'path';
import * as vscode from 'vscode';
import { matchSections, parseAux, parseSections, parseToc, SourceSection, TocEntry } from './latex';
import { expandLatexWorkshopPath, isInside, resolveTexPath } from './paths';

const CONFIG_SECTION = 'latexSectionNumberHints';
const LATEX_WORKSHOP_DIR_SETTINGS = ['latex.auxDir', 'latex.outDir'];
const TEX_ROOT_DIRECTIVE = /^\s*%\s*!\s*TEX\s+root\s*=\s*(.+?)\s*$/im;

interface CachedToc {
	mtime: number;
	size: number;
	entries: TocEntry[];
}

interface DocumentAnalysis {
	version: number;
	sections: SourceSection[];
	rootUri: vscode.Uri;
}

class SectionNumberHintsProvider implements vscode.InlayHintsProvider, vscode.Disposable {
	private readonly changeEmitter = new vscode.EventEmitter<void>();
	private readonly tocCache = new Map<string, CachedToc>();
	private documentCache = new WeakMap<vscode.TextDocument, DocumentAnalysis>();
	readonly onDidChangeInlayHints = this.changeEmitter.event;

	constructor(private readonly output: vscode.OutputChannel) {}

	refresh(): void {
		this.tocCache.clear();
		this.documentCache = new WeakMap();
		this.changeEmitter.fire();
	}

	dispose(): void {
		this.changeEmitter.dispose();
	}

	async provideInlayHints(document: vscode.TextDocument, range: vscode.Range, token: vscode.CancellationToken): Promise<vscode.InlayHint[]> {
		if (!isEnabled(document.uri) || token.isCancellationRequested) {
			return [];
		}
		try {
			const { sections, rootUri } = await this.analyze(document);
			const contentsUri = await findContentsFile(document, rootUri);
			if (!contentsUri || token.isCancellationRequested) {
				return [];
			}
			const entries = await this.readEntries(contentsUri);
			const hints: vscode.InlayHint[] = [];
			for (const { section, entry } of matchSections(sections, entries)) {
				const position = document.positionAt(section.titleStart);
				if (!range.contains(position)) {
					continue;
				}
				const hint = new vscode.InlayHint(position, entry.number, vscode.InlayHintKind.Parameter);
				hint.paddingRight = true;
				hint.tooltip = `Compiled ${entry.kind} number from ${path.basename(contentsUri.fsPath)}`;
				hints.push(hint);
			}
			return hints;
		} catch (error) {
			this.output.appendLine(`Unable to provide hints for ${document.fileName}: ${String(error)}`);
			return [];
		}
	}

	/** Hint requests repeat on scroll; only re-parse when the document changed. */
	private async analyze(document: vscode.TextDocument): Promise<DocumentAnalysis> {
		const cached = this.documentCache.get(document);
		if (cached?.version === document.version) {
			return cached;
		}
		const text = document.getText();
		const analysis = { version: document.version, sections: parseSections(text), rootUri: await findRootFile(document, text) };
		this.documentCache.set(document, analysis);
		return analysis;
	}

	private async readEntries(uri: vscode.Uri): Promise<TocEntry[]> {
		const stat = await vscode.workspace.fs.stat(uri);
		const key = uri.toString();
		const cached = this.tocCache.get(key);
		if (cached?.mtime === stat.mtime && cached.size === stat.size) {
			return cached.entries;
		}
		const entries = await readContentsFile(uri);
		this.tocCache.set(key, { mtime: stat.mtime, size: stat.size, entries });
		return entries;
	}
}

export function activate(context: vscode.ExtensionContext): void {
	const output = vscode.window.createOutputChannel('LaTeX Section Number Hints');
	const provider = new SectionNumberHintsProvider(output);
	const tocWatcher = vscode.workspace.createFileSystemWatcher('**/*.{toc,aux}');

	context.subscriptions.push(
		output,
		provider,
		vscode.languages.registerInlayHintsProvider({ language: 'latex', scheme: 'file' }, provider),
		tocWatcher,
		tocWatcher.onDidCreate(() => provider.refresh()),
		tocWatcher.onDidChange(() => provider.refresh()),
		tocWatcher.onDidDelete(() => provider.refresh()),
		vscode.workspace.onDidChangeConfiguration(event => {
			if (
				event.affectsConfiguration(CONFIG_SECTION) ||
				LATEX_WORKSHOP_DIR_SETTINGS.some(setting => event.affectsConfiguration(`latex-workshop.${setting}`))
			) {
				provider.refresh();
			}
		}),
		vscode.commands.registerCommand('latex-section-number-hints.refresh', () => provider.refresh()),
		vscode.commands.registerCommand('latex-section-number-hints.showStatus', () => showStatus(output)),
	);
	provider.refresh();
}

export function deactivate(): void {}

async function showStatus(output: vscode.OutputChannel): Promise<void> {
	const document = vscode.window.activeTextEditor?.document;
	if (!document || document.languageId !== 'latex') {
		vscode.window.showInformationMessage('Open a LaTeX document to inspect section number hints.');
		return;
	}
	const rootUri = await findRootFile(document);
	const contentsUri = await findContentsFile(document, rootUri);
	if (!contentsUri) {
		vscode.window.showWarningMessage('No compiled .toc or .aux file was found for the active LaTeX document.');
		return;
	}
	const entries = await readContentsFile(contentsUri);
	const sections = parseSections(document.getText());
	const message = `Matched ${matchSections(sections, entries).length} of ${sections.length} headings using ${contentsUri.fsPath}`;
	output.appendLine(`Root: ${rootUri.fsPath}`);
	output.appendLine(message);
	vscode.window.showInformationMessage(message);
}

function isEnabled(uri: vscode.Uri): boolean {
	return vscode.workspace.getConfiguration(CONFIG_SECTION, uri).get('enabled', true);
}

/**
 * Resolution order: `tocFile` setting, then `<root>.toc` and finally `<root>.aux` in:
 * LaTeX Workshop aux/out dirs (else root dir), `.latex-build/`, root dir.
 */
async function findContentsFile(document: vscode.TextDocument, rootUri: vscode.Uri): Promise<vscode.Uri | undefined> {
	const workspaceDir = vscode.workspace.getWorkspaceFolder(document.uri)?.uri.fsPath;
	const rootDir = path.dirname(rootUri.fsPath);
	const rootName = path.basename(rootUri.fsPath, path.extname(rootUri.fsPath));
	const expand = (value: string) => expandLatexWorkshopPath(value, rootDir, rootName, workspaceDir);

	const configured = vscode.workspace.getConfiguration(CONFIG_SECTION, document.uri).get('tocFile', '').trim();
	if (configured) {
		const uri = vscode.Uri.file(expand(configured));
		return (await exists(uri)) ? uri : undefined;
	}

	const latexWorkshop = vscode.workspace.getConfiguration('latex-workshop', document.uri);
	const workshopDirs = LATEX_WORKSHOP_DIR_SETTINGS.map(setting => latexWorkshop.get(setting, '').trim()).filter(Boolean).map(expand);
	const candidates = new Set([...(workshopDirs.length > 0 ? workshopDirs : [rootDir]), path.join(rootDir, '.latex-build'), rootDir]);
	for (const extension of ['.toc', '.aux']) {
		for (const dir of candidates) {
			const uri = vscode.Uri.file(path.join(dir, rootName + extension));
			if (await exists(uri)) {
				return uri;
			}
		}
	}
	return undefined;
}

async function readContentsFile(uri: vscode.Uri): Promise<TocEntry[]> {
	if (path.extname(uri.fsPath).toLowerCase() !== '.aux') {
		return parseToc(await readText(uri));
	}
	return readAux(uri, path.dirname(uri.fsPath), new Set());
}

/** `\@input` paths are relative to the main .aux directory. */
async function readAux(uri: vscode.Uri, baseDir: string, visited: Set<string>): Promise<TocEntry[]> {
	visited.add(uri.fsPath);
	const entries: TocEntry[] = [];
	for (const item of parseAux(await readText(uri))) {
		if ('entry' in item) {
			entries.push(item.entry);
			continue;
		}
		const child = vscode.Uri.file(path.resolve(baseDir, item.input));
		if (!visited.has(child.fsPath) && (await exists(child))) {
			entries.push(...(await readAux(child, baseDir, visited)));
		}
	}
	return entries;
}

/** Resolution order: `rootFile` setting, `%!TEX root` directive, nearest `main.tex` up to the workspace folder, the document itself. */
async function findRootFile(document: vscode.TextDocument, text = document.getText()): Promise<vscode.Uri> {
	const workspaceDir = vscode.workspace.getWorkspaceFolder(document.uri)?.uri.fsPath;
	const documentDir = path.dirname(document.uri.fsPath);

	const configured = vscode.workspace.getConfiguration(CONFIG_SECTION, document.uri).get('rootFile', '').trim();
	if (configured) {
		return vscode.Uri.file(resolveTexPath(configured, workspaceDir ?? documentDir));
	}

	const directive = TEX_ROOT_DIRECTIVE.exec(text)?.[1];
	if (directive) {
		return vscode.Uri.file(resolveTexPath(directive, documentDir));
	}

	if (path.basename(document.uri.fsPath).toLocaleLowerCase() === 'main.tex') {
		return document.uri;
	}

	let dir = documentDir;
	while (!workspaceDir || isInside(dir, workspaceDir)) {
		const candidate = vscode.Uri.file(path.join(dir, 'main.tex'));
		if (await exists(candidate)) {
			return candidate;
		}
		const parent = path.dirname(dir);
		if (parent === dir || dir === workspaceDir) {
			break;
		}
		dir = parent;
	}
	return document.uri;
}

async function readText(uri: vscode.Uri): Promise<string> {
	return new TextDecoder().decode(await vscode.workspace.fs.readFile(uri));
}

async function exists(uri: vscode.Uri): Promise<boolean> {
	try {
		await vscode.workspace.fs.stat(uri);
		return true;
	} catch {
		return false;
	}
}
