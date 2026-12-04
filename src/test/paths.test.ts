import * as assert from 'assert';
import * as path from 'path';
import { expandLatexWorkshopPath, isInside, resolveTexPath } from '../paths';

const base = path.resolve('/project/doc');

suite('expandLatexWorkshopPath', () => {
	test('expands placeholders', () => {
		assert.strictEqual(expandLatexWorkshopPath('%DIR%/.latex-build', base, 'main'), path.join(base, '.latex-build'));
		assert.strictEqual(expandLatexWorkshopPath('out/%DOCFILE%.toc', base, 'main'), path.join(base, 'out', 'main.toc'));
		assert.strictEqual(expandLatexWorkshopPath('${workspaceFolder}/build', base, 'main', path.resolve('/project')), path.resolve('/project/build'));
	});
});

suite('resolveTexPath', () => {
	test('adds extension, strips quotes, resolves relative', () => {
		assert.strictEqual(resolveTexPath('"../main"', base), path.resolve('/project/main.tex'));
		assert.strictEqual(resolveTexPath('root.tex', base), path.join(base, 'root.tex'));
	});
});

suite('isInside', () => {
	test('detects containment', () => {
		assert.ok(isInside(base, path.resolve('/project')));
		assert.ok(isInside(base, base));
		assert.ok(!isInside(path.resolve('/other'), path.resolve('/project')));
	});
});
