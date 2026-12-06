import { test } from 'node:test';
import assert from 'node:assert/strict';
import { collectFindings, saveAlt, ScanOptions } from '../src/scan';
import { fakeVault } from './setup/fake-vault';

const options: ScanOptions = { flagWeak: true, maxLength: 250, includeRemote: true, decorative: new Set() };

test('groups every use of an image, across notes and link styles', async () => {
	const { app, files, resolve } = fakeVault({
		'a.md': '![[cat.png]]\n\n![](media/cat.png)\n![[dog.png|A dog]]',
		'b.md': 'Intro\n![[cat.png|300]]\n![[sun.png|image]]',
		'media/cat.png': '',
		'media/dog.png': '',
		'sun.png': '',
	});
	const findings = await collectFindings(app, files.filter((file) => file.extension === 'md'), options, resolve);
	assert.deepEqual(
		findings.map((finding) => [finding.key, finding.problem, finding.places.map((place) => `${place.path}:${place.line}`).join(' ')]),
		[
			['media/cat.png', 'missing', 'a.md:1 a.md:3 b.md:2'],
			['sun.png', 'generic', 'b.md:3'],
		],
	);
});

test('leaves out decorative images, and web images when asked', async () => {
	const { app, files, resolve } = fakeVault({ 'a.md': '![[line.png]] ![](https://a.com/x.png) ![[cat.png]]', 'line.png': '', 'cat.png': '' });
	const notes = files.filter((file) => file.extension === 'md');
	const findings = await collectFindings(app, notes, { ...options, includeRemote: false, decorative: new Set(['line.png']) }, resolve);
	assert.deepEqual(findings.map((finding) => finding.key), ['cat.png']);
});

test('saves alt text into every flagged use and skips uses fixed since the check', async () => {
	const { app, contents, files, resolve } = fakeVault({
		'a.md': '![[cat.png]] and ![[cat.png|My good alt]] and ![](cat.png)',
		'b.md': '![[cat.png|300]]',
		'cat.png': '',
	});
	const notes = files.filter((file) => file.extension === 'md');
	const [finding] = await collectFindings(app, notes, options, resolve);
	assert.ok(finding);
	contents['b.md'] = '![[cat.png|Fixed by hand|300]]';
	const result = await saveAlt(app, finding.places.map((place) => place.path), finding, 'A cat on a mat', options, resolve);
	assert.deepEqual(result, { files: 1, images: 2 });
	assert.equal(contents['a.md'], '![[cat.png|A cat on a mat]] and ![[cat.png|My good alt]] and ![A cat on a mat](cat.png)');
	assert.equal(contents['b.md'], '![[cat.png|Fixed by hand|300]]');
});
