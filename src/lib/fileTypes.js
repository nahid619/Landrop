const path = require('path');

const EXTENSION_MAP = {
  // markdown
  '.md': 'markdown',
  '.markdown': 'markdown',

  // rendered-live html
  '.html': 'html',
  '.htm': 'html',

  // office documents
  '.docx': 'docx',

  // pdf
  '.pdf': 'pdf',

  // images
  '.png': 'image',
  '.jpg': 'image',
  '.jpeg': 'image',
  '.gif': 'image',
  '.webp': 'image',
  '.svg': 'image',
  '.bmp': 'image',

  // video
  '.mp4': 'video',
  '.webm': 'video',
  '.mov': 'video',
  '.mkv': 'video',
  '.m4v': 'video',

  // audio
  '.mp3': 'audio',
  '.wav': 'audio',
  '.ogg': 'audio',
  '.m4a': 'audio',
  '.flac': 'audio',

  // code / plain text
  '.txt': 'code',
  '.json': 'code',
  '.js': 'code',
  '.ts': 'code',
  '.css': 'code',
  '.py': 'code',
  '.yml': 'code',
  '.yaml': 'code',
  '.sh': 'code',
  '.xml': 'code',
  '.csv': 'code',
  '.log': 'code',

  // React components — get a live rendered preview, not just syntax highlighting
  '.jsx': 'jsx',
  '.tsx': 'jsx',
};

const LANGUAGE_MAP = {
  '.js': 'javascript', '.jsx': 'javascript', '.ts': 'typescript', '.tsx': 'typescript',
  '.json': 'json', '.css': 'css', '.py': 'python', '.yml': 'yaml', '.yaml': 'yaml',
  '.sh': 'bash', '.xml': 'xml', '.html': 'html', '.htm': 'html', '.csv': 'plaintext',
  '.txt': 'plaintext', '.log': 'plaintext', '.md': 'markdown',
};

function categoryFor(filename) {
  const ext = path.extname(filename).toLowerCase();
  return EXTENSION_MAP[ext] || 'other';
}

function languageFor(filename) {
  const ext = path.extname(filename).toLowerCase();
  return LANGUAGE_MAP[ext] || 'plaintext';
}

module.exports = { categoryFor, languageFor };
