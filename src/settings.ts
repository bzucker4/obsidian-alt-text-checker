import { App, PluginSettingTab, Setting } from 'obsidian';
import { splitList } from './extract';
import type AltTextCheckerPlugin from './main';

export interface AltTextCheckerSettings {
	/** Flag alt text that is only a file name or a word like "image". */
	flagWeak: boolean;
	/** Flag alt text longer than this many characters. 0 turns the check off. */
	maxLength: number;
	/** Include images on the web, not only images in the vault. */
	includeRemote: boolean;
	/** Load web images to show previews in the report. Off by default so a check makes no network requests. */
	previewRemote: boolean;
	/** Show how many images in the current note need alt text, in the status bar. */
	showStatusBar: boolean;
	/** Comma- or line-separated folders whose notes are not scanned. */
	excludedFolders: string;
	/** Images the user marked as decorative, by vault path or URL. */
	decorative: string[];
}

/** Long alt text is tiring to hear in a screen reader. Many style guides suggest well under this. */
const DEFAULT_MAX_LENGTH = 250;
const MAX_MAX_LENGTH = 2000;

export const DEFAULT_SETTINGS: AltTextCheckerSettings = {
	flagWeak: true,
	maxLength: DEFAULT_MAX_LENGTH,
	includeRemote: true,
	previewRemote: false,
	showStatusBar: true,
	excludedFolders: '',
	decorative: [],
};

// Slashes at the start or end of a folder path: matches both "/" in "/Templates/", rejects the "/" in "a/b".
// https://regex101.com/?regex=%5E%5C%2F%2B%7C%5C%2F%2B%24&testString=%2FTemplates%2F
const EDGE_SLASHES = /^\/+|\/+$/g;

/** Folders to skip, lowercase, without leading or trailing slashes. */
export const excludedFolders = (settings: AltTextCheckerSettings) => splitList(settings.excludedFolders).map((folder) => folder.replace(EDGE_SLASHES, ''));

/** Whether a note's path is inside one of the folders. Folder names compare without case. */
export function isInFolders(path: string, folders: readonly string[]): boolean {
	const lower = path.toLowerCase();
	return folders.some((folder) => folder !== '' && lower.startsWith(`${folder}/`));
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

export class AltTextCheckerSettingTab extends PluginSettingTab {
	constructor(
		app: App,
		private readonly plugin: AltTextCheckerPlugin,
	) {
		super(app, plugin);
	}

	display(): void {
		const { containerEl } = this;
		containerEl.empty();
		const settings = this.plugin.settings;
		const save = () => this.plugin.saveSettings();

		new Setting(containerEl).setName('What to flag').setHeading();

		new Setting(containerEl)
			.setName('Flag file names and generic words')
			.setDesc('Also list images whose alt text is only the file name, a camera name like "IMG_1234", or a word like "image" or "screenshot". Images with no alt text are always listed.')
			.addToggle((toggle) =>
				toggle.setValue(settings.flagWeak).onChange(async (value) => {
					settings.flagWeak = value;
					await save();
				}),
			);

		new Setting(containerEl)
			.setName('Longest alt text allowed')
			.setDesc(`In characters. Longer alt text is listed so you can shorten it. 0 turns this off. Up to ${MAX_MAX_LENGTH}.`)
			.addText((text) =>
				text.setValue(String(settings.maxLength)).onChange(async (value) => {
					const parsed = Number.parseInt(value, 10);
					if (Number.isFinite(parsed) && parsed >= 0 && parsed <= MAX_MAX_LENGTH) {
						settings.maxLength = parsed;
						await save();
					}
				}),
			);

		new Setting(containerEl)
			.setName('Include web images')
			.setDesc('Check images that are linked from the web as well as images in your vault.')
			.addToggle((toggle) =>
				toggle.setValue(settings.includeRemote).onChange(async (value) => {
					settings.includeRemote = value;
					await save();
				}),
			);

		new Setting(containerEl)
			.setName('Folders to skip')
			.setDesc('Comma-separated or one per line, such as "Templates". Notes in these folders and their subfolders are not checked.')
			.addTextArea((text) =>
				text.setValue(settings.excludedFolders).onChange(async (value) => {
					settings.excludedFolders = value;
					await save();
				}),
			);

		new Setting(containerEl).setName('Display').setHeading();

		new Setting(containerEl)
			.setName('Show previews of web images')
			.setDesc('Load web images in the report so you can see them while you write. This downloads each image from its site. Images in your vault are always shown.')
			.addToggle((toggle) =>
				toggle.setValue(settings.previewRemote).onChange(async (value) => {
					settings.previewRemote = value;
					await save();
				}),
			);

		new Setting(containerEl)
			.setName('Show count in the status bar')
			.setDesc('Show how many images in the current note need alt text. Click it to open the report for that note. Desktop only.')
			.addToggle((toggle) =>
				toggle.setValue(settings.showStatusBar).onChange(async (value) => {
					settings.showStatusBar = value;
					await save();
					this.plugin.refreshStatusBar();
				}),
			);

		new Setting(containerEl).setName('Decorative images').setHeading();

		new Setting(containerEl)
			.setName('Marked as decorative')
			.setDesc(
				settings.decorative.length === 0
					? 'No images are marked. Images you mark as decorative in the report, such as dividers and icons, are not listed again.'
					: `${plural(settings.decorative.length, 'image')} marked. They are not listed in the report.`,
			)
			.addButton((button) =>
				button
					.setButtonText('Forget all')
					.setDisabled(settings.decorative.length === 0)
					.onClick(async () => {
						settings.decorative = [];
						await save();
						this.plugin.refreshStatusBar();
						this.display();
					}),
			);
	}
}
