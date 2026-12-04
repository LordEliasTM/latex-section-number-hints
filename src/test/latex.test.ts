import * as assert from 'assert';
import { matchSections, normalizeTitle, parseSections, parseToc } from '../latex';

suite('parseSections', () => {
	test('finds numbered headings with title offsets', () => {
		const source = '\\chapter{Intro}\n\\section{Goals}';
		const sections = parseSections(source);
		assert.deepStrictEqual(sections.map(s => [s.kind, s.title]), [['chapter', 'Intro'], ['section', 'Goals']]);
		assert.strictEqual(source[sections[1].titleStart], 'G');
	});

	test('ignores starred and commented headings', () => {
		const source = '\\section*{Hidden}\n% \\section{Commented}\n\\section{Shown}';
		assert.deepStrictEqual(parseSections(source).map(s => s.title), ['Shown']);
	});

	test('does not treat escaped percent as comment', () => {
		assert.deepStrictEqual(parseSections('\\section{50\\% done}').map(s => s.title), ['50\\% done']);
	});

	test('uses short title for matching but long title position', () => {
		const source = '\\section[Short]{Long {nested} title}';
		const [section] = parseSections(source);
		assert.strictEqual(section.title, 'Short');
		assert.strictEqual(source[section.titleStart], 'L');
	});

	test('does not match longer command names', () => {
		assert.deepStrictEqual(parseSections('\\sectionmark{x}'), []);
	});
});

suite('parseToc', () => {
	test('extracts numbered entries and skips unnumbered ones', () => {
		const toc = [
			'\\contentsline {chapter}{\\numberline {1}Intro}{1}{chapter.1}%',
			'\\contentsline {section}{\\numberline {1.1}Goals}{2}{section.1.1}%',
			'\\contentsline {section}{Unnumbered}{3}{section*.2}%',
			'\\contentsline {figure}{\\numberline {1.1}Figure}{4}{figure.1}%',
		].join('\n');
		assert.deepStrictEqual(parseToc(toc), [
			{ kind: 'chapter', number: '1', title: 'Intro' },
			{ kind: 'section', number: '1.1', title: 'Goals' },
		]);
	});
});

suite('normalizeTitle', () => {
	test('strips commands, braces, and whitespace differences', () => {
		assert.strictEqual(normalizeTitle('\\textbf{Fast}~and \\protect \\emph{Safe}'), normalizeTitle('Fast and  Safe'));
		assert.strictEqual(normalizeTitle('A \\& B'), 'a & b');
	});
});

suite('matchSections', () => {
	const toc = parseToc([
		'\\contentsline {chapter}{\\numberline {1}One}{1}{}',
		'\\contentsline {section}{\\numberline {1.1}Overview}{1}{}',
		'\\contentsline {chapter}{\\numberline {2}Two}{2}{}',
		'\\contentsline {section}{\\numberline {2.1}Overview}{2}{}',
		'\\contentsline {section}{\\numberline {2.2}Details}{2}{}',
	].join('\n'));

	test('anchors on chapter to disambiguate repeated titles', () => {
		const sections = parseSections('\\chapter{Two}\n\\section{Overview}\n\\section{Details}');
		assert.deepStrictEqual(matchSections(sections, toc).map(m => m.entry.number), ['2', '2.1', '2.2']);
	});

	test('without anchor, only unique titles match', () => {
		const sections = parseSections('\\section{Overview}\n\\section{Details}');
		assert.deepStrictEqual(matchSections(sections, toc).map(m => m.entry.number), ['2.2']);
	});

	test('outdated titles get no hint', () => {
		assert.deepStrictEqual(matchSections(parseSections('\\section{Renamed}'), toc), []);
	});
});
