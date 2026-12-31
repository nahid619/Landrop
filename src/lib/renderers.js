const { marked } = require('marked');
const mammoth = require('mammoth');

// The browser cleans the result before it shows it (public/js/cleanHtml.js).
const markdownToHtml = (text) => marked.parse(text.replace(/^\ufeff/, '').replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, ''), { breaks: true, gfm: true });
const docxToHtml = async (file) => (await mammoth.convertToHtml({ path: file })).value;

module.exports = { markdownToHtml, docxToHtml };
