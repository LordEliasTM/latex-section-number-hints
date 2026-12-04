import * as path from 'path';

/** Expands LaTeX Workshop placeholders (`%DIR%`, `%DOCFILE%`, ...) and resolves relative to `docDir`. */
export function expandLatexWorkshopPath(value: string, docDir: string, docName: string, workspaceDir?: string): string {
	const expanded = value
		.replace(/%DIR_W32%|%DIR%/g, () => docDir)
		.replace(/%DOCFILE_EXT%/g, () => `${docName}.tex`)
		.replace(/%DOCFILE%/g, () => docName)
		.replace(/\$\{workspaceFolder\}|%WORKSPACE_FOLDER%/g, () => workspaceDir ?? docDir);
	return path.isAbsolute(expanded) ? path.normalize(expanded) : path.resolve(docDir, expanded);
}

/** Resolves a possibly quoted, possibly extensionless `.tex` path. */
export function resolveTexPath(value: string, baseDir: string): string {
	const unquoted = value.trim().replace(/^(?:"(.*)"|'(.*)')$/, '$1$2');
	const withExtension = path.extname(unquoted) ? unquoted : `${unquoted}.tex`;
	return path.isAbsolute(withExtension) ? path.normalize(withExtension) : path.resolve(baseDir, withExtension);
}

export function isInside(child: string, parent: string): boolean {
	const relative = path.relative(parent, child);
	return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}
