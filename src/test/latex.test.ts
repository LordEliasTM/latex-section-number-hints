import * as assert from 'assert';
import { matchSections, normalizeTitle, parseAux, parseSections, parseToc } from '../latex';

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

	test('reads part numbers written by standard classes', () => {
		assert.deepStrictEqual(parseToc('\\contentsline {part}{I\\hspace {1em}Foundations}{1}{part.1}%'), [
			{ kind: 'part', number: 'I', title: 'Foundations' },
		]);
	});
});

suite('parseAux', () => {
	test('extracts toc entries and include references in order', () => {
		const aux = [
			'\\relax',
			'\\@writefile{toc}{\\contentsline {chapter}{\\numberline {1}Intro}{7}{chapter.1}\\protected@file@percent }',
			'\\@writefile{lof}{\\contentsline {figure}{\\numberline {1.1}Figure}{8}{figure.1.1}\\protected@file@percent }',
			'\\@writefile{toc}{\\thispagestyle {empty}}',
			'\\@input{chapters/basics.aux}',
			'\\@writefile{toc}{\\contentsline {section}{\\numberline {3.1}Outlook}{20}{section.3.1}\\protected@file@percent }',
		].join('\n');
		assert.deepStrictEqual(parseAux(aux), [
			{ entry: { kind: 'chapter', number: '1', title: 'Intro' } },
			{ input: 'chapters/basics.aux' },
			{ entry: { kind: 'section', number: '3.1', title: 'Outlook' } },
		]);
	});
});

suite('normalizeTitle', () => {
	test('strips commands, braces, and whitespace differences', () => {
		assert.strictEqual(normalizeTitle('\\textbf{Fast}~and \\protect \\emph{Safe}'), normalizeTitle('Fast and  Safe'));
		assert.strictEqual(normalizeTitle('A \\& B'), 'a & b');
	});

	test('matches the spacing LaTeX writes to the .toc', () => {
		assert.strictEqual(normalizeTitle('A\\textbf{B}'), normalizeTitle('A\\textbf {B}'));
		assert.strictEqual(normalizeTitle('Foo~Bar'), normalizeTitle('Foo\\protect \\nobreakspace {}Bar'));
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
	const numbers = (source: string) => matchSections(parseSections(source), toc).map(m => m.entry.number);

	test('matches every chapter of a single-file document', () => {
		assert.deepStrictEqual(
			numbers('\\chapter{One}\\section{Overview}\\chapter{Two}\\section{Overview}\\section{Details}'),
			['1', '1.1', '2', '2.1', '2.2'],
		);
	});

	test('uses the chapter to disambiguate repeated titles', () => {
		assert.deepStrictEqual(numbers('\\chapter{Two}\\section{Overview}\\section{Details}'), ['2', '2.1', '2.2']);
	});

	test('uses neighbouring headings to disambiguate repeated titles', () => {
		assert.deepStrictEqual(numbers('\\section{Overview}\\section{Details}'), ['2.1', '2.2']);
	});

	test('ambiguous headings get no hint', () => {
		assert.deepStrictEqual(numbers('\\section{Overview}'), []);
	});

	test('outdated titles get no hint', () => {
		assert.deepStrictEqual(numbers('\\chapter{One}\\section{Renamed}\\chapter{Two}'), ['1', '2']);
	});
});
