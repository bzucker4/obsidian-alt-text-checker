import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractImages, replaceAlt, sanitizeAlt, splitList, withAlt } from '../src/extract';

const found = (text: string) => extractImages(text).map((image) => `${image.line}:${image.kind}:${image.target}:${image.alt ?? '<none>'}`);

test('finds wikilink, markdown and HTML images with their alt text', () => {
	const note = [
		'![[cat.png]] and ![[dog.jpg|A dog asleep|300]] and ![[bird.webp|200x100]]',
		'![](img/fish.png) ![A fish](<img/my fish.png> "Title") ![Size only|300](x.gif)',
		'<img src="https://a.com/sun.svg"> <img alt="" src="line.png"> <IMG SRC=moon.png ALT=\'The moon\'>',
		'![[notes.md]] ![[doc.pdf]] [[plain.png]] [not an image](a.png)',
	].join('\n');
	assert.deepEqual(found(note), [
		'1:wikilink:cat.png:<none>',
		'1:wikilink:dog.jpg:A dog asleep',
		'1:wikilink:bird.webp:<none>',
		'2:markdown:img/fish.png:<none>',
		'2:markdown:img/my fish.png:A fish',
		'2:markdown:x.gif:Size only',
		'3:html:https://a.com/sun.svg:<none>',
		'3:html:line.png:',
		'3:html:moon.png:The moon',
	]);
});

test('skips images in code, comments and HTML comments', () => {
	const note = ['```', '![[a.png]]', '```', '`![[b.png]]`', '%% ![[c.png]] %%', '<!-- <img src="d.png"> -->', '![[e.png]]'].join('\n');
	assert.deepEqual(found(note), ['7:wikilink:e.png:<none>']);
});

test('handles escaped pipes in tables, URL-encoded paths, parentheses and video links', () => {
	const note = '| ![[a.png\\|300]] | ![b](my%20b.png) | ![c](c_(1).png) | ![](https://youtu.be/x) | ![w](https://cdn.a.com/pic?id=4) |';
	assert.deepEqual(found(note), ['1:wikilink:a.png:<none>', '1:markdown:my b.png:b', '1:markdown:c_(1).png:c', '1:markdown:https://cdn.a.com/pic?id=4:w']);
});

test('rewrites alt text and keeps sizes, titles, other attributes and table escapes', () => {
	const one = (raw: string, alt: string) => withAlt(extractImages(raw)[0] ?? { kind: 'markdown', raw }, alt);
	assert.equal(one('![[cat.png]]', 'A cat'), '![[cat.png|A cat]]');
	assert.equal(one('![[cat.png|300]]', 'A cat'), '![[cat.png|A cat|300]]');
	assert.equal(one('![[cat.png|cat.png|300x200]]', 'A cat'), '![[cat.png|A cat|300x200]]');
	assert.equal(one('![[cat.png\\|300]]', 'A cat'), '![[cat.png\\|A cat\\|300]]');
	assert.equal(one('![](cat.png "Title")', 'A cat'), '![A cat](cat.png "Title")');
	assert.equal(one('![IMG_1|300](cat.png)', 'A cat'), '![A cat|300](cat.png)');
	assert.equal(one('![300](cat.png)', 'A cat'), '![A cat|300](cat.png)');
	assert.equal(one('<img src="cat.png" width=200>', 'A "cat"'), '<img alt="A &quot;cat&quot;" src="cat.png" width=200>');
	assert.equal(one('<img alt="image" src="cat.png">', 'A cat'), '<img alt="A cat" src="cat.png">');
});

test('cleans alt text so it cannot break the embed', () => {
	assert.equal(sanitizeAlt('wikilink', ' A [cat]\n|on a mat '), 'A cat on a mat');
	assert.equal(sanitizeAlt('markdown', 'A [cat] | mat'), 'A \\[cat\\] - mat');
	assert.equal(sanitizeAlt('html', 'Tom & <Jerry>'), 'Tom &amp; &lt;Jerry&gt;');
});

test('replaces alt text only in the chosen images and leaves code alone', () => {
	const note = '![[cat.png]] ![[dog.png]] `![[cat.png]]` ![](cat.png)';
	const result = replaceAlt(note, (image) => image.target === 'cat.png', 'A cat');
	assert.equal(result.count, 2);
	assert.equal(result.text, '![[cat.png|A cat]] ![[dog.png]] `![[cat.png]]` ![A cat](cat.png)');
});

test('splits list settings', () => {
	assert.deepEqual(splitList('Templates,\n Archive/Old '), ['templates', 'archive/old']);
});
