import { App, Modal, Notice, TFile } from 'obsidian';
import type { ProblemKind } from './audit';
import { sanitizeAlt } from './extract';
import { collectFindings, Finding, Place, saveAlt } from './scan';
import type AltTextCheckerPlugin from './main';

const GROUPS: readonly { problem: ProblemKind; title: string; hint: string }[] = [
	{ problem: 'missing', title: 'No alt text', hint: 'Screen readers announce these as a file name or skip them, and they show nothing if the image fails to load.' },
	{ problem: 'fileName', title: 'File name as alt text', hint: 'The alt text is only the file name, which says nothing about the picture.' },
	{ problem: 'generic', title: 'Generic alt text', hint: 'Words like "image" or "screenshot", or a camera file name, tell a reader that a picture is there but not what it shows.' },
	{ problem: 'tooLong', title: 'Long alt text', hint: 'Long alt text is tiring to listen to. Keep the key point and move the details into the note.' },
];

/** How many places an image is listed in before the rest are summed up. */
const MAX_PLACES_SHOWN = 5;
/** How many images each group shows before a "Show more" button, so huge vaults stay quick. */
const PAGE_SIZE = 50;

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** Scans the notes and lists images that need better alt text, with a box to write it. */
export class AltReportModal extends Modal {
	constructor(
		app: App,
		private readonly plugin: AltTextCheckerPlugin,
		private readonly files: readonly TFile[],
		private readonly scopeLabel: string,
	) {
		super(app);
	}

	onOpen(): void {
		this.modalEl.addClass('alt-text-checker-modal');
		this.setTitle(`Alt text in ${this.scopeLabel}`);
		void this.run();
	}

	onClose(): void {
		this.contentEl.empty();
	}

	private async run(): Promise<void> {
		const status = this.contentEl.createDiv({ cls: 'alt-text-checker-summary', text: 'Finding images…' });
		try {
			const findings = await collectFindings(this.app, this.files, this.plugin.scanOptions(), this.plugin.resolve);
			if (!this.modalEl.isConnected) return;
			const uses = findings.reduce((sum, finding) => sum + finding.places.length, 0);
			status.setText(
				findings.length === 0
					? `Every image in ${plural(this.files.length, 'note')} has alt text.`
					: `${plural(findings.length, 'image')} (${plural(uses, 'use')}) need better alt text in ${plural(this.files.length, 'note')}.`,
			);
			GROUPS.forEach((group) => this.renderGroup(group, findings.filter((finding) => finding.problem === group.problem)));
		} catch (error) {
			console.error('Alt Text Checker: the check failed', error);
			status.setText(`The check failed: ${error instanceof Error ? error.message : String(error)}`);
		}
	}

	private renderGroup(group: (typeof GROUPS)[number], findings: readonly Finding[]): void {
		if (findings.length === 0) return;
		const section = this.contentEl.createDiv({ cls: 'alt-text-checker-group' });
		section.createEl('h3', { text: `${group.title} (${findings.length})` });
		section.createEl('p', { cls: 'setting-item-description', text: group.hint });
		const list = section.createDiv();
		this.renderPage(list, findings, 0);
	}

	private renderPage(list: HTMLElement, findings: readonly Finding[], from: number): void {
		findings.slice(from, from + PAGE_SIZE).forEach((finding) => this.renderFinding(list, finding));
		const rest = findings.length - from - PAGE_SIZE;
		if (rest <= 0) return;
		const more = list.createEl('button', { text: `Show ${Math.min(rest, PAGE_SIZE)} more`, cls: 'alt-text-checker-more' });
		more.addEventListener('click', () => {
			more.remove();
			this.renderPage(list, findings, from + PAGE_SIZE);
		});
	}

	/** Where to load the preview from: vault images always, web images only when the user allowed it. */
	private previewSource(finding: Finding): string | null {
		if (finding.file !== null) return this.app.vault.getResourcePath(finding.file);
		if (finding.remote && this.plugin.settings.previewRemote) return finding.target;
		return null;
	}

	private renderPreview(parent: HTMLElement, finding: Finding): void {
		const preview = parent.createDiv({ cls: 'alt-text-checker-preview' });
		const src = this.previewSource(finding);
		if (src === null) {
			preview.addClass('alt-text-checker-preview-empty');
			preview.setText(finding.remote ? 'Web image' : 'Not found');
			return;
		}
		// Empty alt on purpose: the preview is decoration next to the image's name, which is in the text beside it.
		preview.createEl('img', { attr: { src, alt: '', loading: 'lazy' } });
	}

	private renderFinding(parent: HTMLElement, finding: Finding): void {
		const row = parent.createDiv({ cls: 'alt-text-checker-row' });
		this.renderPreview(row, finding);
		const body = row.createDiv({ cls: 'alt-text-checker-body' });

		const head = body.createDiv({ cls: 'alt-text-checker-row-head' });
		head.createSpan({ cls: 'alt-text-checker-name', text: finding.file?.path ?? finding.target });
		if (finding.alt !== null && finding.alt !== '') {
			const shown = finding.problem === 'tooLong' ? `${plural(finding.alt.length, 'character')}` : `"${finding.alt}"`;
			head.createSpan({ cls: 'alt-text-checker-current', text: `Now: ${shown}` });
		}

		const places = body.createDiv({ cls: 'alt-text-checker-places' });
		finding.places.slice(0, MAX_PLACES_SHOWN).forEach((place) => {
			const link = places.createEl('a', { text: `${place.path}, line ${place.line}`, cls: 'internal-link' });
			link.addEventListener('click', (event) => {
				event.preventDefault();
				void this.openPlace(place);
			});
		});
		const hidden = finding.places.length - MAX_PLACES_SHOWN;
		if (hidden > 0) places.createSpan({ text: `and ${plural(hidden, 'more')}` });

		const editor = body.createDiv({ cls: 'alt-text-checker-editor' });
		const input = editor.createEl('input', {
			type: 'text',
			cls: 'alt-text-checker-input',
			attr: { placeholder: 'Describe what the image shows', 'aria-label': `New alt text for ${finding.target}` },
		});
		if (finding.problem === 'tooLong' && finding.alt !== null) input.value = finding.alt;
		const counter = editor.createSpan({ cls: 'alt-text-checker-counter' });

		const uses = finding.places.length;
		const actions = body.createDiv({ cls: 'alt-text-checker-actions' });
		const saveButton = actions.createEl('button', { text: uses === 1 ? 'Save' : `Save in all ${uses} uses`, cls: 'mod-cta' });
		const decorativeButton = actions.createEl('button', { text: 'Mark decorative' });
		const note = body.createDiv({ cls: 'alt-text-checker-note' });

		const update = () => {
			const length = input.value.trim().length;
			const max = this.plugin.settings.maxLength;
			counter.setText(max > 0 ? `${length} / ${max}` : String(length));
			counter.toggleClass('alt-text-checker-over', max > 0 && length > max);
			saveButton.disabled = sanitizeAlt('wikilink', input.value) === '';
		};
		update();
		input.addEventListener('input', update);
		input.addEventListener('keydown', (event) => {
			if (event.key === 'Enter' && !saveButton.disabled) {
				event.preventDefault();
				saveButton.click();
			}
		});
		saveButton.addEventListener('click', () => {
			saveButton.disabled = true;
			void this.save(finding, input.value, row, body, note);
		});
		decorativeButton.addEventListener('click', () => {
			decorativeButton.disabled = true;
			void this.markDecorative(finding, row, body, note);
		});
	}

	private finish(row: HTMLElement, body: HTMLElement, note: HTMLElement, message: string): void {
		row.addClass('alt-text-checker-done');
		body.querySelectorAll('.alt-text-checker-editor, .alt-text-checker-actions').forEach((el) => el.remove());
		note.setText(message);
	}

	private async save(finding: Finding, alt: string, row: HTMLElement, body: HTMLElement, note: HTMLElement): Promise<void> {
		try {
			const paths = finding.places.map((place) => place.path);
			const result = await saveAlt(this.app, paths, finding, alt, this.plugin.scanOptions(), this.plugin.resolve);
			const skipped = finding.places.length - result.images;
			const skippedNote = skipped > 0 ? ` ${plural(skipped, 'use')} had changed since the check and ${skipped === 1 ? 'was' : 'were'} left alone.` : '';
			this.finish(row, body, note, `Saved in ${plural(result.images, 'place')} in ${plural(result.files, 'note')}.${skippedNote}`);
			this.plugin.refreshStatusBar();
		} catch (error) {
			console.error('Alt Text Checker: could not save the alt text', error);
			note.setText(`Could not save the alt text: ${error instanceof Error ? error.message : String(error)}`);
		}
	}

	private async markDecorative(finding: Finding, row: HTMLElement, body: HTMLElement, note: HTMLElement): Promise<void> {
		await this.plugin.markDecorative(finding.key);
		this.finish(row, body, note, 'Marked as decorative. It will not be listed again. You can undo this in settings.');
	}

	private async openPlace(place: Place): Promise<void> {
		const file = this.app.vault.getFileByPath(place.path);
		if (file === null) {
			new Notice(`${place.path} no longer exists.`);
			return;
		}
		this.close();
		await this.app.workspace.getLeaf(false).openFile(file, { eState: { line: place.line - 1 } });
	}
}
