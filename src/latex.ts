export const SECTION_KINDS = ['part', 'chapter', 'section', 'subsection', 'subsubsection'] as const;
export type SectionKind = (typeof SECTION_KINDS)[number];

const sectionKinds = new Set<string>(SECTION_KINDS);

export interface SourceSection {
	kind: SectionKind;
	title: string;
	/** Offset of the first character inside the title braces in the original source. */
	titleStart: number;
}

export interface TocEntry {
	kind: SectionKind;
	number: string;
	title: string;
}

export interface SectionMatch {
	section: SourceSection;
	entry: TocEntry;
}

interface Group {
	contentStart: number;
	contentEnd: number;
	end: number;
}

/** Finds numbered (non-starred) sectioning commands in LaTeX source. */
export function parseSections(source: string): SourceSection[] {
	const text = stripComments(source);
	const pattern = /\\(part|chapter|section|subsection|subsubsection)\b/g;
	const sections: SourceSection[] = [];
	let match: RegExpExecArray | null;

	while ((match = pattern.exec(text)) !== null) {
		let index = skipWhitespace(text, pattern.lastIndex);
		const starred = text[index] === '*';
		if (starred) {
			index = skipWhitespace(text, index + 1);
		}

		let shortTitle: Group | undefined;
		if (text[index] === '[') {
			shortTitle = readGroup(text, index, '[', ']');
			if (!shortTitle) {
				continue;
			}
			index = skipWhitespace(text, shortTitle.end);
		}

		if (text[index] !== '{') {
			continue;
		}
		const title = readGroup(text, index, '{', '}');
		if (!title) {
			continue;
		}
		pattern.lastIndex = title.end;
		if (starred) {
			continue;
		}

		// The TOC uses the optional short title when present.
		const tocTitle = shortTitle ?? title;
		sections.push({
			kind: match[1] as SectionKind,
			title: text.slice(tocTitle.contentStart, tocTitle.contentEnd),
			titleStart: title.contentStart,
		});
	}
	return sections;
}

/** Extracts numbered sectioning entries from a generated `.toc` file. */
export function parseToc(toc: string): TocEntry[] {
	const entries: TocEntry[] = [];
	let index = 0;

	while ((index = toc.indexOf('\\contentsline', index)) >= 0) {
		index += '\\contentsline'.length;
		const kindGroup = readBraceGroup(toc, index);
		if (!kindGroup) {
			continue;
		}
		const contentGroup = readBraceGroup(toc, kindGroup.end);
		if (!contentGroup) {
			index = kindGroup.end;
			continue;
		}
		index = contentGroup.end;

		const kind = toc.slice(kindGroup.contentStart, kindGroup.contentEnd).trim();
		if (!isSectionKind(kind)) {
			continue;
		}
		const numbered = splitNumber(kind, toc.slice(contentGroup.contentStart, contentGroup.contentEnd));
		if (numbered?.number) {
			entries.push({ kind, ...numbered });
		}
	}
	return entries;
}

export type AuxItem = { entry: TocEntry } | { input: string };

/** Extracts `\@writefile{toc}` entries and `\@input` references (from `\include`) from a `.aux` file, in order. */
export function parseAux(aux: string): AuxItem[] {
	const items: AuxItem[] = [];
	const pattern = /\\@(writefile|input)(?![a-zA-Z@])/g;
	let match: RegExpExecArray | null;

	while ((match = pattern.exec(aux)) !== null) {
		const argument = readBraceGroup(aux, pattern.lastIndex);
		if (!argument) {
			continue;
		}
		pattern.lastIndex = argument.end;
		const value = aux.slice(argument.contentStart, argument.contentEnd).trim();
		if (match[1] === 'input') {
			items.push({ input: value });
			continue;
		}
		if (value !== 'toc') {
			continue;
		}
		const content = readBraceGroup(aux, argument.end);
		if (!content) {
			continue;
		}
		pattern.lastIndex = content.end;
		for (const entry of parseToc(aux.slice(content.contentStart, content.contentEnd))) {
			items.push({ entry });
		}
	}
	return items;
}

/**
 * Pairs source headings with TOC entries, assuming both appear in the same order. The source may be
 * any contiguous excerpt of the document (e.g. an \input file). Ambiguous headings get no match.
 */
export function matchSections(sections: SourceSection[], entries: TocEntry[]): SectionMatch[] {
	const positionsByKey = new Map<string, number[]>();
	entries.forEach((entry, index) => {
		const key = headingKey(entry.kind, entry.title);
		const positions = positionsByKey.get(key);
		if (positions) {
			positions.push(index);
		} else {
			positionsByKey.set(key, [index]);
		}
	});
	const candidates = sections.map(section => positionsByKey.get(headingKey(section.kind, section.title)) ?? []);
	const first = candidates.findIndex(positions => positions.length > 0);
	if (first < 0) {
		return [];
	}

	// Try every placement of the first matchable heading; prefer most matches, then the tightest span.
	let best: Alignment[] = [];
	for (const start of candidates[first]) {
		const alignment = alignFrom(candidates, first, start);
		const leader = best[0];
		if (!leader || alignment.count > leader.count || (alignment.count === leader.count && alignment.span < leader.span)) {
			best = [alignment];
		} else if (alignment.count === leader.count && alignment.span === leader.span) {
			best.push(alignment);
		}
	}

	const matches: SectionMatch[] = [];
	best[0].entryIndices.forEach((entryIndex, sectionIndex) => {
		if (entryIndex >= 0 && best.every(alignment => alignment.entryIndices[sectionIndex] === entryIndex)) {
			matches.push({ section: sections[sectionIndex], entry: entries[entryIndex] });
		}
	});
	return matches;
}

export function normalizeTitle(title: string): string {
	return title
		.replace(/\\nobreakspace\b\s*(?:\{\})?/g, '~')
		// The .toc writes a space after control words (`\textbf {x}`), so consume it on both sides.
		.replace(/\\[a-zA-Z@]+\*?\s*(?:\[[^\]]*\]\s*)?/g, '')
		.replace(/\\([#$%&_{}])/g, '$1')
		.replace(/[{}]/g, '')
		.replace(/~/g, ' ')
		.replace(/\s+/g, ' ')
		.trim()
		.toLowerCase();
}

interface Alignment {
	/** TOC entry index per source heading, or -1. */
	entryIndices: number[];
	count: number;
	span: number;
}

/** Greedily assigns each heading after `first` to the next matching TOC entry. */
function alignFrom(candidates: number[][], first: number, start: number): Alignment {
	const entryIndices = new Array<number>(candidates.length).fill(-1);
	entryIndices[first] = start;
	let cursor = start;
	let count = 1;
	for (let i = first + 1; i < candidates.length; i++) {
		const next = firstGreaterThan(candidates[i], cursor);
		if (next !== undefined) {
			entryIndices[i] = next;
			cursor = next;
			count++;
		}
	}
	return { entryIndices, count, span: cursor - start };
}

function firstGreaterThan(sorted: number[], value: number): number | undefined {
	let low = 0;
	let high = sorted.length;
	while (low < high) {
		const mid = (low + high) >>> 1;
		if (sorted[mid] <= value) {
			low = mid + 1;
		} else {
			high = mid;
		}
	}
	return low < sorted.length ? sorted[low] : undefined;
}

function headingKey(kind: SectionKind, title: string): string {
	return `${kind}\0${normalizeTitle(title)}`;
}

// Standard classes write parts as `\thepart\hspace{1em}Title` instead of using \numberline.
const PART_NUMBER = /^\s*([^\s\\{}]+)\s*\\hspace\s*\{[^}]*\}/;

function splitNumber(kind: SectionKind, content: string): { number: string; title: string } | undefined {
	const numberline = content.indexOf('\\numberline');
	if (numberline >= 0) {
		const group = readBraceGroup(content, numberline + '\\numberline'.length);
		return group && {
			number: content.slice(group.contentStart, group.contentEnd).trim(),
			title: content.slice(group.end).trim(),
		};
	}
	const part = kind === 'part' ? PART_NUMBER.exec(content) : null;
	return part ? { number: part[1], title: content.slice(part[0].length).trim() } : undefined;
}

function isSectionKind(value: string): value is SectionKind {
	return sectionKinds.has(value);
}

function readBraceGroup(text: string, start: number): Group | undefined {
	const index = skipWhitespace(text, start);
	return text[index] === '{' ? readGroup(text, index, '{', '}') : undefined;
}

function readGroup(text: string, start: number, open: string, close: string): Group | undefined {
	if (text[start] !== open) {
		return undefined;
	}
	let depth = 1;
	for (let i = start + 1; i < text.length; i++) {
		if (isEscaped(text, i)) {
			continue;
		}
		if (text[i] === open) {
			depth++;
		} else if (text[i] === close && --depth === 0) {
			return { contentStart: start + 1, contentEnd: i, end: i + 1 };
		}
	}
	return undefined;
}

function skipWhitespace(text: string, start: number): number {
	let index = start;
	while (index < text.length && /\s/.test(text[index])) {
		index++;
	}
	return index;
}

/** Blanks out `%` comments while preserving offsets. */
function stripComments(text: string): string {
	const chars = text.split('');
	for (let i = 0; i < chars.length; i++) {
		if (chars[i] !== '%' || isEscaped(text, i)) {
			continue;
		}
		while (i < chars.length && chars[i] !== '\n') {
			chars[i] = ' ';
			i++;
		}
	}
	return chars.join('');
}

function isEscaped(text: string, index: number): boolean {
	let backslashes = 0;
	for (let i = index - 1; i >= 0 && text[i] === '\\'; i--) {
		backslashes++;
	}
	return backslashes % 2 === 1;
}
