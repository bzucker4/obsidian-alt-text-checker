import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isFileNameAlt, isGenericAlt, problemOf } from '../src/audit';

const options = { flagWeak: true, maxLength: 20 };

test('flags missing alt text, but not an HTML image marked decorative', () => {
	assert.equal(problemOf({ kind: 'wikilink', target: 'a.png', alt: null }, options), 'missing');
	assert.equal(problemOf({ kind: 'markdown', target: 'a.png', alt: '' }, options), 'missing');
	assert.equal(problemOf({ kind: 'html', target: 'a.png', alt: '' }, options), null);
});

test('flags file names, generic words and camera names', () => {
	assert.equal(isFileNameAlt('my-cat_photo', 'img/my-cat_photo.png'), true);
	assert.equal(isFileNameAlt('anything.jpg', 'x.png'), true);
	assert.equal(isFileNameAlt('My cat', 'img/my-cat_photo.png'), false);
	['image', 'Screenshot', 'Pasted image 20240102101112', 'IMG_1234', 'DSC01234', '20240102_101112', 'Photo:'].forEach((alt) => assert.equal(isGenericAlt(alt), true, alt));
	['Imagine a cat', 'Sales by month, 2024', 'Photo of a red door'].forEach((alt) => assert.equal(isGenericAlt(alt), false, alt));
	assert.equal(problemOf({ kind: 'wikilink', target: 'cat.png', alt: 'cat' }, options), 'fileName');
	assert.equal(problemOf({ kind: 'wikilink', target: 'cat.png', alt: 'screenshot' }, options), 'generic');
});

test('flags long alt text only when the limit is on, and weak alt only when that is on', () => {
	assert.equal(problemOf({ kind: 'markdown', target: 'a.png', alt: 'A very long description of a cat' }, options), 'tooLong');
	assert.equal(problemOf({ kind: 'markdown', target: 'a.png', alt: 'A very long description of a cat' }, { ...options, maxLength: 0 }), null);
	assert.equal(problemOf({ kind: 'markdown', target: 'a.png', alt: 'image' }, { ...options, flagWeak: false }), null);
	assert.equal(problemOf({ kind: 'markdown', target: 'a.png', alt: 'A cat on a mat' }, options), null);
});
