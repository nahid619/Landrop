const path = require('path');

const group = (category, list) => list.split(' ').map((e) => [`.${e}`, category]);

const CATEGORY = Object.fromEntries([
  ...group('markdown', 'md markdown mdown mkd'),
  ...group('html', 'html htm xhtml'),
  ...group('docx', 'docx'),
  ...group('sheet', 'xlsx xlsm'),
  ...group('table', 'csv tsv'),
  ...group('zip', 'zip'),
  ...group('pdf', 'pdf'),
  ...group('image', 'png jpg jpeg jfif gif webp svg bmp avif apng ico'),
  ...group('video', 'mp4 webm mov mkv m4v ogv 3gp'),
  ...group('audio', 'mp3 wav ogg oga opus m4a aac flac weba'),
  ...group('jsx', 'jsx tsx'),
  ...group('code', 'txt text log json jsonc json5 jsonl ndjson geojson webmanifest map js mjs cjs ts mts cts css scss sass less vue svelte astro py pyw ipynb rb php java kt kts scala groovy gradle c h cc cpp cxx hpp hh cs fs vb go rs swift m mm dart lua pl pm r jl sql graphql gql proto sh bash zsh fish bat cmd ps1 psm1 yml yaml toml ini cfg conf config env properties xml xsd xsl plist cls trigger cmp page component soql apex tf hcl dockerfile makefile cmake mk diff patch srt vtt ass tex bib rst adoc org nfo reg lock gitignore editorconfig'),
]);

const LANGUAGE = {
  js: 'javascript', mjs: 'javascript', cjs: 'javascript', jsx: 'javascript', ts: 'typescript', mts: 'typescript', cts: 'typescript', tsx: 'typescript',
  json: 'json', jsonc: 'json', json5: 'json', jsonl: 'json', ndjson: 'json', geojson: 'json', webmanifest: 'json', map: 'json', ipynb: 'json',
  css: 'css', scss: 'scss', sass: 'scss', less: 'less', html: 'xml', htm: 'xml', xhtml: 'xml', vue: 'xml', svelte: 'xml', astro: 'xml', xml: 'xml', xsd: 'xml', xsl: 'xml', plist: 'xml', config: 'xml', cmp: 'xml', page: 'xml', component: 'xml',
  py: 'python', pyw: 'python', rb: 'ruby', php: 'php', java: 'java', cls: 'java', trigger: 'java', apex: 'java', kt: 'kotlin', kts: 'kotlin', scala: 'java', groovy: 'java', gradle: 'java',
  c: 'c', h: 'c', cc: 'cpp', cpp: 'cpp', cxx: 'cpp', hpp: 'cpp', hh: 'cpp', cs: 'csharp', vb: 'vbnet', go: 'go', rs: 'rust', swift: 'swift', m: 'objectivec', mm: 'objectivec', dart: 'java', lua: 'lua', pl: 'perl', pm: 'perl', r: 'r',
  sql: 'sql', soql: 'sql', graphql: 'graphql', gql: 'graphql', sh: 'bash', bash: 'bash', zsh: 'bash', fish: 'bash', bat: 'bash', cmd: 'bash', ps1: 'bash', psm1: 'bash',
  yml: 'yaml', yaml: 'yaml', toml: 'ini', ini: 'ini', cfg: 'ini', conf: 'ini', env: 'ini', properties: 'ini', reg: 'ini', editorconfig: 'ini', makefile: 'makefile', mk: 'makefile', dockerfile: 'bash', diff: 'diff', patch: 'diff', md: 'markdown', markdown: 'markdown',
};

// What to say when a browser has no way to show the file.
const NO_PREVIEW = [
  [/^\.(pptx?|ppsx?|odp|key)$/, 'Browsers cannot show presentations. Download it and open it in PowerPoint or another program.'],
  [/^\.(doc|rtf|odt|pages)$/, 'Browsers cannot show this kind of document. Download it and open it in Word or another program.'],
  [/^\.(xls|xlsb|ods|numbers)$/, 'Browsers cannot show this kind of spreadsheet. Download it and open it in Excel or another program.'],
  [/^\.(heic|heif|tiff?|psd|ai|raw|cr2|cr3|nef|arw|dng)$/, 'Browsers cannot show this kind of picture. Download it to open it.'],
  [/^\.(avi|wmv|flv|mpe?g|ts|m2ts|vob|wma|aiff?|mid|midi|amr)$/, 'Browsers cannot play this format. Download it and open it in a player such as VLC.'],
  [/^\.(rar|7z|tar|gz|tgz|bz2|xz|iso|img|dmg)$/, 'Download this archive to open it.'],
  [/^\.(exe|msi|apk|aab|deb|rpm|appimage|pkg|jar|dll|so)$/, 'This is a program. Download it to use it.'],
  [/^\.(ttf|otf|woff2?|eot)$/, 'This is a font. Download it to install it.'],
];

const extensionOf = (name) => {
  const base = path.basename(name).toLowerCase();
  return path.extname(base) || (['dockerfile', 'makefile'].includes(base) ? `.${base}` : '');
};

const categoryFor = (name) => CATEGORY[extensionOf(name)] || 'other';
const languageFor = (name) => LANGUAGE[extensionOf(name).slice(1)] || 'plaintext';
const noPreviewReason = (name) => (NO_PREVIEW.find(([re]) => re.test(extensionOf(name))) || [])[1] || null;

module.exports = { categoryFor, languageFor, noPreviewReason };
