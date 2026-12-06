/** Finding the images in one note's text and rewriting their alt text. Pure functions with no Obsidian APIs. */

export type EmbedKind = 'wikilink' | 'markdown' | 'html';

export interface ImageEmbed {
	kind: EmbedKind;
	/** The embed exactly as written in the note. */
	raw: string;
	/** Offset of the first character of the embed in the note text. */
	start: number;
	/** Offset just past the last character of the embed. */
	end: number;
	/** 1-based line number. */
	line: number;
	/** The image as written: a link path, a relative path or a URL, without size or subpath. */
	target: string;
	/** The alt text as written, or null when none is written. An HTML `alt=""` is an empty string. */
	alt: string | null;
	/** Whether the image is on the web rather than in the vault. */
	remote: boolean;
}

/** Image types Obsidian can show. */
export const IMAGE_EXTENSIONS: readonly string[] = ['avif', 'bmp', 'gif', 'jpeg', 'jpg', 'png', 'svg', 'webp'];

/** Sites whose links in `![](...)` are embedded as video or posts, not as images. */
const NOT_IMAGE_HOSTS: readonly string[] = ['youtube.com', 'youtu.be', 'vimeo.com', 'twitter.com', 'x.com'];

// Code fence opener: matches "```js" and "  ~~~~", rejects "``x" and "text ```".
// https://regex101.com/?regex=%5E%5Cs*(%60%7B3%2C%7D%7C~%7B3%2C%7D)&testString=%60%60%60js
const FENCE = /^\s*(`{3,}|~{3,})/;
// Inline code on one line: matches "`![[a.png]]`", rejects a lone "`".
// https://regex101.com/?regex=%60%5B%5E%60%5Cn%5D*%60&testString=see%20%60!%5B%5Ba.png%5D%5D%60%20here
const INLINE_CODE = /`[^`\n]*`/g;
// Obsidian comment, on one line or several: matches "%%![[a.png]]%%", rejects a lone "%%".
// https://regex101.com/?regex=%25%25%5B%5Cs%5CS%5D*%3F%25%25&testString=a%20%25%25!%5B%5Ba.png%5D%5D%25%25%20b
const COMMENT = /%%[\s\S]*?%%/g;
// HTML comment: matches "<!-- <img src=a.png> -->", rejects "<!- x ->".
// https://regex101.com/?regex=%3C!--%5B%5Cs%5CS%5D*%3F--%3E&testString=%3C!--%20%3Cimg%20src%3Da.png%3E%20--%3E
const HTML_COMMENT = /<!--[\s\S]*?-->/g;
// Any character but a line break, for blanking out code while keeping line breaks: matches "a", rejects "\n".
// https://regex101.com/?regex=%5B%5E%5Cn%5D&testString=ab
const NOT_NEWLINE = /[^\n]/g;

// Wikilink embed: matches "![[a.png]]" and "![[a.png|A cat|300]]", rejects "[[a.png]]" and "![[a.png".
// https://regex101.com/?regex=!%5C%5B%5C%5B(%5B%5E%5C%5D%5Cn%5D%2B%3F)%5C%5D%5C%5D&testString=!%5B%5Ba.png%7CA%20cat%7C300%5D%5D
const WIKILINK_EMBED = /!\[\[([^\]\n]+?)\]\]/g;
// Markdown image: alt in brackets (escaped brackets allowed), then a destination in <...> or without spaces
// (balanced parentheses allowed), then an optional title. Matches "![A cat](cat.png)", "![](<my cat.png> "Title")"
// and "![x](a_(1).png)", rejects "[A cat](cat.png)" and "![A cat] (cat.png)".
// https://regex101.com/?regex=!%5C%5B((%3F%3A%5C%5C.%7C%5B%5E%5C%5D%5C%5C%5Cn%5D)*)%5C%5D%5C(%5B%20%5Ct%5D*(%3C%5B%5E%3E%5Cn%5D*%3E%7C(%3F%3A%5B%5E%5Cs()%5D%7C%5C(%5B%5E%5Cs()%5D*%5C))%2B)(%3F%3A%5B%20%5Ct%5D%2B(%3F%3A%22%5B%5E%22%5Cn%5D*%22%7C'%5B%5E'%5Cn%5D*'))%3F%5B%20%5Ct%5D*%5C)&testString=!%5BA%20cat%5D(cat.png)%20!%5B%5D(%3Cmy%20cat.png%3E%20%22Title%22)%20!%5Bx%5D(a_(1).png)
const MARKDOWN_IMAGE = /!\[((?:\\.|[^\]\\\n])*)\]\([ \t]*(<[^>\n]*>|(?:[^\s()]|\([^\s()]*\))+)(?:[ \t]+(?:"[^"\n]*"|'[^'\n]*'))?[ \t]*\)/g;
// HTML image tag: matches "<img src="a.png">" and "<IMG src=a.png />", rejects "<image>" and "<imgx>".
// https://regex101.com/?regex=%3Cimg%5Cb%5B%5E%3E%5D*%3E&flags=gi&testString=%3Cimg%20src%3D%22a.png%22%3E%20%3Cimage%3E
const HTML_IMAGE = /<img\b[^>]*>/gi;
// One HTML attribute and its value in double, single or no quotes: matches ' alt="A cat"' and " src=a.png".
// https://regex101.com/?regex=%5Cs(%5Ba-z%5D%5B%5Cw-%5D*)(%3F%3A%5Cs*%3D%5Cs*(%3F%3A%22(%5B%5E%22%5D*)%22%7C'(%5B%5E'%5D*)'%7C(%5B%5E%5Cs%22'%3E%5D%2B)))%3F&flags=gi&testString=%3Cimg%20alt%3D%22A%20cat%22%20src%3Da.png%3E
const HTML_ATTRIBUTE = /\s([a-z][\w-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/gi;
// An image size after a pipe: matches "300" and "300x200", rejects "300px" and "A cat".
// https://regex101.com/?regex=%5E%5Cs*%5Cd%2B(%3Fx%5Cd%2B)%3F%5Cs*%24&testString=300x200
const SIZE = /^\s*\d+(?:x\d+)?\s*$/;
// The size at the end of markdown alt text: matches "|300" in "A cat|300", rejects "A|cat".
// https://regex101.com/?regex=%5C%7C(%5Cd%2B(%3F%3Ax%5Cd%2B)%3F)%24&testString=A%20cat%7C300
const MARKDOWN_SIZE = /\|(\d+(?:x\d+)?)$/;
// A pipe in a wikilink, escaped or not (inside tables Obsidian writes "\|"): matches "|" and "\|".
// https://regex101.com/?regex=%5C%5C%3F%5C%7C&testString=a.png%5C%7C300
const PIPE = /\\?\|/;
// A web or data address: matches "https://a.com/x.png" and "data:image/png;base64,AAA", rejects "img/a.png".
// https://regex101.com/?regex=%5E(%3F%3Ahttps%3F%3A%5C%2F%5C%2F%7Cdata%3A)&flags=i&testString=https%3A%2F%2Fa.com%2Fx.png
const REMOTE = /^(?:https?:\/\/|data:)/i;
// The query or fragment that starts a URL's tail: matches "?" in "a.png?v=2" and "#" in "a.png#x", rejects "/".
// https://regex101.com/?regex=%5B%3F%23%5D&testString=a.png%3Fv%3D2
const QUERY_OR_FRAGMENT = /[?#]/;
// An HTML character reference this plugin reads or writes: matches "&quot;" and "&amp;", rejects "&nbsp;".
// https://regex101.com/?regex=%26(%3F%3Aquot%7C%2339%7Clt%7Cgt%7Camp)%3B&testString=A%20%26quot%3Bcat%26quot%3B%20%26nbsp%3B
const ENTITY = /&(?:quot|#39|lt|gt|amp);/g;
// A character that must be written as a reference inside a double-quoted HTML attribute: matches "&", '"', "<" and ">", rejects "a".
// https://regex101.com/?regex=%5B%26%22%3C%3E%5D&testString=A%20%22cat%22%20%26%20dog
const HTML_SPECIAL = /[&"<>]/g;
// Where markdown alt text ends and the destination starts: matches "](" in "![A](a.png)", rejects "] (".
// https://regex101.com/?regex=%5C%5D%5C(&testString=!%5BA%5D(a.png)
const ALT_END = /\]\(/g;
// A backslash escape in markdown alt text: matches "\[" and "\]", rejects "[".
// https://regex101.com/?regex=%5C%5C(.)&testString=A%20%5C%5Bcat%5C%5D
const ESCAPE = /\\(.)/g;
// Runs of whitespace, line breaks included: matches "  " and "\n", rejects "a".
// https://regex101.com/?regex=%5Cs%2B&testString=A%20%20cat%0Asits
const WHITESPACE = /\s+/g;
// Characters that end a wikilink or start a new part in it: matches "|", "[" and "]", rejects "a".
// https://regex101.com/?regex=%5B%7C%5B%5C%5D%5D&testString=A%20%5Bcat%5D%7C300
const WIKILINK_UNSAFE = /[|[\]]/g;
// Brackets that would end markdown alt text: matches "[" and "]", rejects "a".
// https://regex101.com/?regex=%5B%5B%5C%5D%5D&testString=A%20%5Bcat%5D
const MARKDOWN_UNSAFE = /[[\]]/g;
// A pipe, which would split a table cell or start an image size: matches "|", rejects "a".
// https://regex101.com/?regex=%5C%7C&testString=A%7Cb
const ANY_PIPE = /\|/g;

const blank = (text: string) => text.replace(NOT_NEWLINE, ' ');

/** Blank out fenced code blocks, keeping the text the same length so offsets still match. */
function blankFences(text: string): string {
	const lines = text.split('\n');
	const result = lines.reduce<{ out: string[]; fence: string | null }>(
		(state, line) => {
			const marker = FENCE.exec(line)?.[1] ?? null;
			if (state.fence === null) {
				return marker === null ? { out: [...state.out, line], fence: null } : { out: [...state.out, blank(line)], fence: marker };
			}
			const closes = marker !== null && marker[0] === state.fence[0] && marker.length >= state.fence.length;
			return { out: [...state.out, blank(line)], fence: closes ? null : state.fence };
		},
		{ out: [], fence: null },
	);
	return result.out.join('\n');
}

/** The note text with code, inline code and comments blanked out, so images inside them are not found. */
export function maskIgnored(text: string): string {
	return blankFences(text).replace(COMMENT, blank).replace(HTML_COMMENT, blank).replace(INLINE_CODE, blank);
}

const count = (text: string, char: string) => text.split(char).length - 1;

/** The file extension of a path or URL, lowercase, ignoring any query or fragment. */
export function extensionOf(path: string): string {
	const withoutQuery = path.split(QUERY_OR_FRAGMENT)[0] ?? path;
	const name = withoutQuery.split('/').pop() ?? withoutQuery;
	const dot = name.lastIndexOf('.');
	return dot === -1 ? '' : name.slice(dot + 1).toLowerCase();
}

/** The file name of a path or URL without folders, query or fragment. */
export function fileNameOf(path: string): string {
	const withoutQuery = path.split(QUERY_OR_FRAGMENT)[0] ?? path;
	return withoutQuery.split('/').pop() ?? withoutQuery;
}

const isImagePath = (path: string) => IMAGE_EXTENSIONS.includes(extensionOf(path));

function safeDecode(path: string): string {
	try {
		return decodeURI(path);
	} catch {
		return path;
	}
}

function hostOf(url: string): string | null {
	try {
		return new URL(url).hostname.toLowerCase();
	} catch {
		return null;
	}
}

/** Whether a markdown `![](...)` destination shows an image. Web links count unless the site embeds video or posts. */
function isMarkdownImage(target: string, remote: boolean): boolean {
	if (target.toLowerCase().startsWith('data:')) return target.toLowerCase().startsWith('data:image/');
	if (!remote) return isImagePath(target);
	const host = hostOf(target);
	if (host === null) return false;
	const videoOrPost = NOT_IMAGE_HOSTS.some((site) => host === site || host.endsWith(`.${site}`));
	return !videoOrPost || isImagePath(target);
}

interface Located {
	start: number;
	end: number;
	line: number;
}

const locate = (text: string, start: number, length: number): Located => ({ start, end: start + length, line: count(text.slice(0, start), '\n') + 1 });

function wikilinkEmbeds(text: string, masked: string): ImageEmbed[] {
	return Array.from(masked.matchAll(WIKILINK_EMBED)).flatMap((match) => {
		const raw = text.slice(match.index, match.index + match[0].length);
		const parts = (match[1] ?? '').split(PIPE);
		const link = (parts[0] ?? '').trim();
		const target = link.split('#')[0] ?? link;
		if (!isImagePath(target)) return [];
		const altPart = parts.slice(1).find((part) => !SIZE.test(part));
		const alt = altPart === undefined || altPart.trim() === '' ? null : altPart.trim();
		return [{ kind: 'wikilink' as const, raw, ...locate(text, match.index, raw.length), target, alt, remote: false }];
	});
}

/** Split markdown alt text into the alt itself and an Obsidian size such as "300" in "A cat|300". */
export function splitMarkdownAlt(written: string): { alt: string; size: string | null } {
	const size = MARKDOWN_SIZE.exec(written);
	return size === null ? { alt: written, size: null } : { alt: written.slice(0, size.index), size: size[1] ?? null };
}

function markdownEmbeds(text: string, masked: string): ImageEmbed[] {
	return Array.from(masked.matchAll(MARKDOWN_IMAGE)).flatMap((match) => {
		const raw = text.slice(match.index, match.index + match[0].length);
		const destination = match[2] ?? '';
		const unwrapped = destination.startsWith('<') ? destination.slice(1, -1) : destination;
		const remote = REMOTE.test(unwrapped);
		const target = remote ? unwrapped : safeDecode(unwrapped);
		if (!isMarkdownImage(target, remote)) return [];
		const written = SIZE.test(match[1] ?? '') ? '' : splitMarkdownAlt(match[1] ?? '').alt;
		const alt = written.trim() === '' ? null : written.replace(ESCAPE, '$1').trim();
		return [{ kind: 'markdown' as const, raw, ...locate(text, match.index, raw.length), target, alt, remote }];
	});
}

/** The attributes of an HTML tag, names lowercase. An attribute with no value maps to an empty string. */
export function htmlAttributes(tag: string): Map<string, { value: string; start: number; end: number }> {
	return Array.from(tag.matchAll(HTML_ATTRIBUTE)).reduce((attributes, match) => {
		const name = (match[1] ?? '').toLowerCase();
		if (attributes.has(name)) return attributes;
		const value = match[2] ?? match[3] ?? match[4] ?? '';
		return new Map(attributes).set(name, { value, start: match.index, end: match.index + match[0].length });
	}, new Map<string, { value: string; start: number; end: number }>());
}

const ENTITY_TEXT: Readonly<Record<string, string>> = { '&quot;': '"', '&#39;': "'", '&lt;': '<', '&gt;': '>', '&amp;': '&' };
const TEXT_ENTITY: Readonly<Record<string, string>> = { '"': '&quot;', '<': '&lt;', '>': '&gt;', '&': '&amp;' };

const decodeEntities = (value: string) => value.replace(ENTITY, (entity) => ENTITY_TEXT[entity] ?? entity);

function htmlEmbeds(text: string, masked: string): ImageEmbed[] {
	return Array.from(masked.matchAll(HTML_IMAGE)).flatMap((match) => {
		const raw = text.slice(match.index, match.index + match[0].length);
		const attributes = htmlAttributes(raw);
		const src = decodeEntities(attributes.get('src')?.value ?? '').trim();
		if (src === '') return [];
		const remote = REMOTE.test(src);
		const target = remote ? src : safeDecode(src);
		const altAttribute = attributes.get('alt');
		const alt = altAttribute === undefined ? null : decodeEntities(altAttribute.value).trim();
		return [{ kind: 'html' as const, raw, ...locate(text, match.index, raw.length), target, alt, remote }];
	});
}

/** Every image embedded in a note, in order. Images in code and comments are left out. */
export function extractImages(text: string): ImageEmbed[] {
	const masked = maskIgnored(text);
	return [...wikilinkEmbeds(text, masked), ...markdownEmbeds(text, masked), ...htmlEmbeds(text, masked)].sort((a, b) => a.start - b.start);
}

/** Alt text cleaned so it can't break the embed it goes into: one line, no characters that end the embed. */
export function sanitizeAlt(kind: EmbedKind, alt: string): string {
	const oneLine = alt.replace(WHITESPACE, ' ').trim();
	if (kind === 'wikilink') return oneLine.replace(WIKILINK_UNSAFE, ' ').replace(WHITESPACE, ' ').trim();
	if (kind === 'markdown') return oneLine.replace(ANY_PIPE, '-').replace(MARKDOWN_UNSAFE, (bracket) => `\\${bracket}`);
	return oneLine.replace(HTML_SPECIAL, (char) => TEXT_ENTITY[char] ?? char);
}

function wikilinkWithAlt(raw: string, alt: string): string {
	const inner = raw.slice('![['.length, -']]'.length);
	const separator = inner.includes('\\|') ? '\\|' : '|';
	const parts = inner.split(PIPE);
	const sizes = parts.slice(1).filter((part) => SIZE.test(part)).map((part) => part.trim());
	return `![[${[parts[0] ?? '', alt, ...sizes].join(separator)}]]`;
}

const MARKDOWN_OPENER = '!['.length;

function markdownWithAlt(raw: string, alt: string): string {
	const closing = Array.from(raw.matchAll(ALT_END)).find((match) => {
		const before = raw.slice(MARKDOWN_OPENER, match.index);
		return !before.endsWith('\\') && count(before.replace(ESCAPE, ''), '[') === count(before.replace(ESCAPE, ''), ']');
	});
	const altEnd = closing?.index ?? raw.indexOf('](');
	const written = raw.slice(MARKDOWN_OPENER, altEnd);
	const size = SIZE.test(written) ? written.trim() : splitMarkdownAlt(written).size;
	return `![${alt}${size === null ? '' : `|${size}`}${raw.slice(altEnd)}`;
}

function htmlWithAlt(raw: string, alt: string): string {
	const existing = htmlAttributes(raw).get('alt');
	if (existing !== undefined) return `${raw.slice(0, existing.start)} alt="${alt}"${raw.slice(existing.end)}`;
	const nameEnd = '<img'.length;
	return `${raw.slice(0, nameEnd)} alt="${alt}"${raw.slice(nameEnd)}`;
}

/** The embed rewritten with new alt text, keeping its target, size, title and other attributes. */
export function withAlt(embed: Pick<ImageEmbed, 'kind' | 'raw'>, alt: string): string {
	const clean = sanitizeAlt(embed.kind, alt);
	if (embed.kind === 'wikilink') return wikilinkWithAlt(embed.raw, clean);
	if (embed.kind === 'markdown') return markdownWithAlt(embed.raw, clean);
	return htmlWithAlt(embed.raw, clean);
}

/**
 * Give new alt text to the images that `pick` chooses, found again in the current text so edits made
 * since a scan are respected. Rewrites from the end so earlier offsets stay valid.
 */
export function replaceAlt(text: string, pick: (embed: ImageEmbed) => boolean, alt: string): { text: string; count: number } {
	const hits = extractImages(text).filter(pick);
	const replaced = hits.reduceRight((current, embed) => current.slice(0, embed.start) + withAlt(embed, alt) + current.slice(embed.end), text);
	return { text: replaced, count: hits.length };
}

// Separators in a list setting: matches "," and a line break, rejects ";" and " ".
// https://regex101.com/?regex=%5B%2C%5Cn%5D&testString=a%2C%20b
const LIST_SEPARATOR = /[,\n]/;

/** Split a comma- or line-separated setting into lowercase entries. */
export function splitList(value: string): string[] {
	return value
		.split(LIST_SEPARATOR)
		.map((entry) => entry.trim().toLowerCase())
		.filter((entry) => entry !== '');
}
