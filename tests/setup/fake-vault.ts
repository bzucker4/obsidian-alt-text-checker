import type { App, TFile as ObsidianFile } from 'obsidian';
import type { Resolver } from '../../src/scan';
import { TFile } from './obsidian-stub';

/** A tiny in-memory vault with just the parts of the API the checker uses. */
export function fakeVault(initial: Record<string, string>) {
	const contents: Record<string, string> = { ...initial };
	const files = new Map(Object.keys(contents).map((path) => [path, new TFile(path)]));

	const app = {
		vault: {
			getMarkdownFiles: () => Array.from(files.values()).filter((file) => file.extension === 'md'),
			getFileByPath: (path: string) => files.get(path) ?? null,
			cachedRead: async (file: TFile) => contents[file.path] ?? '',
			process: async (file: TFile, change: (text: string) => string) => {
				const next = change(contents[file.path] ?? '');
				contents[file.path] = next;
				return next;
			},
		},
	};

	/** Resolves a link by file name anywhere in the vault, like Obsidian's shortest-path links. */
	const resolve: Resolver = (embed) => {
		if (embed.remote) return { key: embed.target, file: null };
		const name = embed.target.split('/').pop() ?? embed.target;
		const file = Array.from(files.values()).find((candidate) => candidate.path.split('/').pop() === name) ?? null;
		return file === null ? { key: embed.target.toLowerCase(), file: null } : { key: file.path, file: file as unknown as ObsidianFile };
	};

	return { app: app as unknown as App, contents, resolve, files: Array.from(files.values()) as unknown as ObsidianFile[] };
}
