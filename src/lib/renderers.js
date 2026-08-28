const { marked } = require('marked');
const mammoth = require('mammoth');

marked.setOptions({ breaks: true, gfm: true });

function markdownToHtml(markdownText) {
  return marked.parse(markdownText);
}

async function docxToHtml(buffer) {
  const result = await mammoth.convertToHtml({ buffer });
  return result.value;
}

module.exports = { markdownToHtml, docxToHtml };
