/** Deciding which images need better alt text. Pure functions with no Obsidian APIs. */
import { fileNameOf, IMAGE_EXTENSIONS, ImageEmbed } from './extract';

export type ProblemKind = 'missing' | 'fileName' | 'generic' | 'tooLong';

export interface AuditOptions {
	/** Flag alt text that is only a file name or a word like "image". */
	flagWeak: boolean;
	/** Flag alt text longer than this many characters. 0 turns the check off. */
	maxLength: number;
}

/** Words that say an image is there but not what it shows. Compared lowercase, without punctuation. */
const GENERIC_ALT: readonly string[] = [
	'alt',
	'alt text',
	'chart',
	'diagram',
	'figure',
	'graphic',
	'icon',
	'image',
	'img',
	'photo',
	'photograph',
	'pic',
	'picture',
	'placeholder',
	'screen shot',
	'screenshot',
	'untitled',
];

// What a camera, phone or paste names a file, with a number after: matches "Pasted image 20240102",
// "IMG_1234", "DSC01234", "PXL_2024", "Screenshot 2024-01-02 at 10.00" and "Screen Shot 2020", rejects "Imagine a cat".
// https://regex101.com/?regex=%5E(%3F%3Apasted%20image%7Cscreen%20%3Fshot%7Cimg%7Cimage%7Cdscn%3F%7Cpxl%7Cphoto%7Cpic%7Cunnamed%7Cuntitled)%5B%5Cs_-%5D*%5Cd&flags=i&testString=Pasted%20image%2020240102
const DEVICE_NAME = /^(?:pasted image|screen ?shot|img|image|dscn?|pxl|photo|pic|unnamed|untitled)[\s_-]*\d/i;
// Only digits, dashes and underscores, like a timestamp: matches "20240102_101112", rejects "2024 sales".
// https://regex101.com/?regex=%5E%5B%5Cd_-%5D%2B%24&testString=20240102_101112
const ONLY_NUMBERS = /^[\d_-]+$/;
// Characters between words that a file name uses instead of spaces: matches "-", "_" and ".", rejects "a".
// https://regex101.com/?regex=%5B-_.%5D%2B&testString=my-cat_photo.png
const NAME_SEPARATORS = /[-_.]+/g;
// Punctuation and runs of spaces, to compare alt text loosely: matches ":" and "  ", rejects "a".
// https://regex101.com/?regex=%5B%5Cs%5Cp%7BP%7D%5D%2B&flags=gu&testString=Image%3A%20%20cat
const LOOSE = /[\s\p{P}]+/gu;

/** Lowercase, with punctuation and file-name separators turned into single spaces. */
const loose = (text: string) => text.toLowerCase().replace(NAME_SEPARATORS, ' ').replace(LOOSE, ' ').trim();

function withoutExtension(name: string): string {
	const dot = name.lastIndexOf('.');
	return dot === -1 ? name : name.slice(0, dot);
}

/** Whether the alt text is the image's own file name, with or without its extension or separators. */
export function isFileNameAlt(alt: string, target: string): boolean {
	const name = fileNameOf(target);
	const altLoose = loose(alt);
	const hasImageExtension = IMAGE_EXTENSIONS.some((extension) => alt.toLowerCase().endsWith(`.${extension}`));
	return hasImageExtension || altLoose === loose(name) || altLoose === loose(withoutExtension(name));
}

/** Whether the alt text says nothing about the picture: a generic word, a device file name or only numbers. */
export function isGenericAlt(alt: string): boolean {
	const trimmed = alt.trim();
	return GENERIC_ALT.includes(loose(trimmed)) || DEVICE_NAME.test(trimmed) || ONLY_NUMBERS.test(trimmed);
}

/**
 * What is wrong with an image's alt text, or null when it is fine. An HTML image with `alt=""` is
 * marked decorative on purpose, so it is fine.
 */
export function problemOf(embed: Pick<ImageEmbed, 'alt' | 'target' | 'kind'>, options: AuditOptions): ProblemKind | null {
	if (embed.alt === null) return 'missing';
	if (embed.alt === '') return embed.kind === 'html' ? null : 'missing';
	if (options.flagWeak && isFileNameAlt(embed.alt, embed.target)) return 'fileName';
	if (options.flagWeak && isGenericAlt(embed.alt)) return 'generic';
	if (options.maxLength > 0 && embed.alt.length > options.maxLength) return 'tooLong';
	return null;
}
