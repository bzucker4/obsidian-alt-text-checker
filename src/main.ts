import { debounce, Notice, Plugin, TFile } from 'obsidian';
import { AltReportModal } from './report';
import { flaggedImages, Resolver, ScanOptions } from './scan';
import { AltTextCheckerSettings, AltTextCheckerSettingTab, DEFAULT_SETTINGS, excludedFolders, isInFolders } from './settings';

/** Wait this long after typing stops before counting the current note's images again. */
const STATUS_BAR_DELAY_MS = 500;

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

export default class AltTextCheckerPlugin extends Plugin {
	settings: AltTextCheckerSettings = DEFAULT_SETTINGS;
	private statusBarEl: HTMLElement | null = null;

	/** The vault path of a local image, or the URL of a web image, so every use of one image is grouped together. */
	readonly resolve: Resolver = (embed, sourcePath) => {
		if (embed.remote) return { key: embed.target, file: null };
		const file = this.app.metadataCache.getFirstLinkpathDest(embed.target, sourcePath);
		return file === null ? { key: embed.target.toLowerCase(), file: null } : { key: file.path, file };
	};

	async onload(): Promise<void> {
		await this.loadSettings();

		this.addCommand({
			id: 'check-vault',
			name: 'Check alt text in all notes',
			callback: () => this.checkVault(),
		});

		this.addCommand({
			id: 'check-current-note',
			name: 'Check alt text in the current note',
			checkCallback: (checking) => {
				const file = this.app.workspace.getActiveFile();
				if (file === null || file.extension !== 'md') return false;
				if (!checking) this.openReport([file], `"${file.basename}"`);
				return true;
			},
		});

		this.addRibbonIcon('image-off', 'Check alt text in all notes', () => this.checkVault());
		this.addSettingTab(new AltTextCheckerSettingTab(this.app, this));

		this.statusBarEl = this.addStatusBarItem();
		this.statusBarEl.addClass('alt-text-checker-status-bar');
		this.registerDomEvent(this.statusBarEl, 'click', () => {
			const file = this.app.workspace.getActiveFile();
			if (file !== null && file.extension === 'md') this.openReport([file], `"${file.basename}"`);
		});

		const refresh = debounce(() => this.refreshStatusBar(), STATUS_BAR_DELAY_MS, true);
		this.registerEvent(this.app.workspace.on('file-open', () => this.refreshStatusBar()));
		this.registerEvent(
			this.app.metadataCache.on('changed', (file) => {
				if (file.path === this.app.workspace.getActiveFile()?.path) refresh();
			}),
		);
		this.app.workspace.onLayoutReady(() => this.refreshStatusBar());
	}

	async loadSettings(): Promise<void> {
		const saved = (await this.loadData()) as Partial<AltTextCheckerSettings> | null;
		this.settings = { ...DEFAULT_SETTINGS, ...saved, decorative: [...(saved?.decorative ?? [])] };
	}

	async saveSettings(): Promise<void> {
		await this.saveData(this.settings);
	}

	scanOptions(): ScanOptions {
		const { flagWeak, maxLength, includeRemote, decorative } = this.settings;
		return { flagWeak, maxLength, includeRemote, decorative: new Set(decorative) };
	}

	async markDecorative(key: string): Promise<void> {
		if (!this.settings.decorative.includes(key)) this.settings.decorative = [...this.settings.decorative, key];
		await this.saveSettings();
		this.refreshStatusBar();
	}

	/** Count the images in the current note that need alt text and show it in the status bar. */
	refreshStatusBar(): void {
		void this.updateStatusBar();
	}

	private async updateStatusBar(): Promise<void> {
		const el = this.statusBarEl;
		if (el === null) return;
		const file = this.app.workspace.getActiveFile();
		const skipped = file !== null && isInFolders(file.path, excludedFolders(this.settings));
		if (!this.settings.showStatusBar || file === null || file.extension !== 'md' || skipped) {
			el.empty();
			el.hide();
			return;
		}
		const text = await this.app.vault.cachedRead(file);
		const flagged = flaggedImages(text, file.path, this.scanOptions(), this.resolve).length;
		if (this.app.workspace.getActiveFile()?.path !== file.path) return;
		if (flagged === 0) {
			el.empty();
			el.hide();
			return;
		}
		el.setText(flagged === 1 ? '1 image needs alt text' : `${plural(flagged, 'image')} need alt text`);
		el.setAttr('aria-label', 'Open the alt text report for this note');
		el.show();
	}

	private checkVault(): void {
		const skip = excludedFolders(this.settings);
		const files = this.app.vault.getMarkdownFiles().filter((file) => !isInFolders(file.path, skip));
		if (files.length === 0) {
			new Notice('Alt Text Checker: no notes to check.');
			return;
		}
		this.openReport(files, 'all notes');
	}

	private openReport(files: readonly TFile[], label: string): void {
		new AltReportModal(this.app, this, files, label).open();
	}
}
