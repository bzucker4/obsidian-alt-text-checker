/** Finding images that need alt text across notes, and saving new alt text into them. */
import type { App, TFile } from 'obsidian';
import { AuditOptions, problemOf, ProblemKind } from './audit';
import { extractImages, ImageEmbed, replaceAlt } from './extract';

export interface Place {
	path: string;
	/** 1-based line number. */
	line: number;
}

/** Where an embed's image lives: one key per image, so every use of it is grouped together. */
export interface ResolvedImage {
	/** The vault path of a local image, or the URL of a web image. Used to group uses and to mark images decorative. */
	key: string;
	/** The image file, when it is in the vault. */
	file: TFile | null;
}

export type Resolver = (embed: Pick<ImageEmbed, 'target' | 'remote'>, sourcePath: string) => ResolvedImage;

export interface Finding {
	key: string;
	problem: ProblemKind;
	/** The image as first written, for display. */
	target: string;
	remote: boolean;
	file: TFile | null;
	/** The alt text as first written, for display. */
	alt: string | null;
	places: Place[];
}

export interface ScanOptions extends AuditOptions {
	/** Include images on the web, not only images in the vault. */
	includeRemote: boolean;
	/** Image keys the user marked as decorative. */
	decorative: ReadonlySet<string>;
}

interface Flagged {
	embed: ImageEmbed;
	image: ResolvedImage;
	problem: ProblemKind;
}

/** The images in one note's text that need better alt text. */
export function flaggedImages(text: string, sourcePath: string, options: ScanOptions, resolve: Resolver): Flagged[] {
	return extractImages(text)
		.filter((embed) => options.includeRemote || !embed.remote)
		.flatMap((embed) => {
			const problem = problemOf(embed, options);
			if (problem === null) return [];
			const image = resolve(embed, sourcePath);
			return options.decorative.has(image.key) ? [] : [{ embed, image, problem }];
		});
}

const findingId = (key: string, problem: ProblemKind) => `${problem}\u0000${key}`;

/** Every image in the files that needs better alt text, one finding per image and problem, with each place it is used. */
export async function collectFindings(app: App, files: readonly TFile[], options: ScanOptions, resolve: Resolver): Promise<Finding[]> {
	const perFile = await Promise.all(
		files.map(async (file) => {
			const text = await app.vault.cachedRead(file);
			return flaggedImages(text, file.path, options, resolve).map((flagged) => ({ flagged, place: { path: file.path, line: flagged.embed.line } }));
		}),
	);
	const byId = perFile.flat().reduce((found, { flagged, place }) => {
		const id = findingId(flagged.image.key, flagged.problem);
		const known = found.get(id);
		const finding: Finding = known
			? { ...known, places: [...known.places, place] }
			: {
					key: flagged.image.key,
					problem: flagged.problem,
					target: flagged.embed.target,
					remote: flagged.embed.remote,
					file: flagged.image.file,
					alt: flagged.embed.alt,
					places: [place],
				};
		return new Map(found).set(id, finding);
	}, new Map<string, Finding>());
	return Array.from(byId.values()).sort((a, b) => b.places.length - a.places.length || a.target.localeCompare(b.target));
}

export interface SaveResult {
	/** Notes that were changed. */
	files: number;
	/** Embeds that got the new alt text. */
	images: number;
}

/**
 * Write the alt text into every use of the image, in the given notes, that still has the same problem.
 * Each note is read again first, so images that were fixed or moved since the scan are handled correctly.
 */
export async function saveAlt(app: App, paths: readonly string[], finding: Pick<Finding, 'key' | 'problem'>, alt: string, options: ScanOptions, resolve: Resolver): Promise<SaveResult> {
	const uniquePaths = Array.from(new Set(paths));
	const counts = await Promise.all(
		uniquePaths.map(async (path) => {
			const file = app.vault.getFileByPath(path);
			if (file === null) return 0;
			const changed = { count: 0 };
			await app.vault.process(file, (text) => {
				const result = replaceAlt(text, (embed) => problemOf(embed, options) === finding.problem && resolve(embed, path).key === finding.key, alt);
				changed.count = result.count;
				return result.text;
			});
			return changed.count;
		}),
	);
	return { files: counts.filter((n) => n > 0).length, images: counts.reduce((sum, n) => sum + n, 0) };
}
