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
		const content = toc.slice(contentGroup.contentStart, contentGroup.contentEnd);
		const numberline = content.indexOf('\\numberline');
		if (numberline < 0) {
			continue;
		}
		const numberGroup = readBraceGroup(content, numberline + '\\numberline'.length);
		if (!numberGroup) {
			continue;
		}
		const number = content.slice(numberGroup.contentStart, numberGroup.contentEnd).trim();
		const title = content.slice(numberGroup.end).trim();
		if (number) {
			entries.push({ kind, number, title });
		}
	}
	return entries;
}

/**
 * Pairs source headings with TOC entries. If the source contains a part/chapter found in the TOC,
 * matching is done in order within that entry's subtree; otherwise only unambiguous titles match.
 */
export function matchSections(sections: SourceSection[], entries: TocEntry[]): SectionMatch[] {
	if (sections.length === 0 || entries.length === 0) {
		return [];
	}
	const anchor = sections.findIndex(section => section.kind === 'part' || section.kind === 'chapter');
	if (anchor >= 0) {
		const entryIndex = entries.findIndex(entry => isSameHeading(sections[anchor], entry));
		if (entryIndex >= 0) {
			return matchInSubtree(sections, entries, anchor, entryIndex);
		}
	}
	return matchUnique(sections, entries);
}

export function normalizeTitle(title: string): string {
	return title
		.replace(/\\protect\b/g, '')
		.replace(/\\(?:[a-zA-Z@]+)\*?(?:\s*\[[^\]]*\])?/g, '')
		.replace(/\\([#$%&_{}])/g, '$1')
		.replace(/[{}]/g, '')
		.replace(/~/g, ' ')
		.replace(/\s+/g, ' ')
		.trim()
		.toLocaleLowerCase();
}

function matchInSubtree(sections: SourceSection[], entries: TocEntry[], sectionStart: number, entryStart: number): SectionMatch[] {
	const level = SECTION_KINDS.indexOf(sections[sectionStart].kind);
	let entryEnd = entries.length;
	for (let i = entryStart + 1; i < entries.length; i++) {
		if (SECTION_KINDS.indexOf(entries[i].kind) <= level) {
			entryEnd = i;
			break;
		}
	}

	const matches: SectionMatch[] = [];
	let cursor = entryStart;
	for (let i = sectionStart; i < sections.length; i++) {
		const section = sections[i];
		const offset = entries.slice(cursor, entryEnd).findIndex(entry => isSameHeading(section, entry));
		if (offset < 0) {
			continue;
		}
		cursor += offset;
		matches.push({ section, entry: entries[cursor] });
		cursor++;
	}
	return matches;
}

function matchUnique(sections: SourceSection[], entries: TocEntry[]): SectionMatch[] {
	const matches: SectionMatch[] = [];
	const used = new Set<number>();
	for (const section of sections) {
		const candidates = entries
			.map((entry, index) => ({ entry, index }))
			.filter(({ entry, index }) => !used.has(index) && isSameHeading(section, entry));
		if (candidates.length === 1) {
			used.add(candidates[0].index);
			matches.push({ section, entry: candidates[0].entry });
		}
	}
	return matches;
}

function isSameHeading(section: SourceSection, entry: TocEntry): boolean {
	return section.kind === entry.kind && normalizeTitle(section.title) === normalizeTitle(entry.title);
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
