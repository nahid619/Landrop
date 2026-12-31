# LANDrop

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Node.js](https://img.shields.io/badge/Node.js-20%2B-339933?logo=node.js&logoColor=white)](https://nodejs.org)

Share one folder of your computer with every device on your Wi-Fi. Phones, tablets and other computers open it in the browser: look at files, play videos, download and upload. No app on the other devices, no cloud, no internet.

![LANDrop on a computer](docs/home.png)

## Start

You need [Node.js](https://nodejs.org) 20 or newer on one computer (Windows, Mac or Linux).

```bash
git clone https://github.com/nahid619/Landrop.git
cd Landrop
npm install
npm start
```

1. The browser opens by itself. Choose the folder you want to share. LANDrop remembers it.
2. Press **Connect another device** and scan the code with your phone, or type the address.
3. To stop, press `Ctrl + C` in the terminal.

If Windows asks about the firewall, allow **Private networks**. Without that, other devices cannot connect.

<img src="docs/choose.png" alt="Choosing the folder" width="560"> <img src="docs/phone.png" alt="LANDrop on a phone" width="190">

## What it can do

Every type of file can be uploaded and downloaded. These also open in the browser:

| Files | What you see |
| --- | --- |
| Pictures, video, audio, PDF | Shown or played at once. Videos start without waiting, and you can jump to any point. |
| Excel (`.xlsx`), CSV, TSV | A table, with every sheet. Values only, first 1,000 rows. |
| Word (`.docx`), Markdown | A readable page |
| ZIP | The list of files inside |
| HTML | The real page, with its styles and scripts |
| `.jsx`, `.tsx` | The React component, live. Only `react` and `react-dom` can be imported. |
| Code, logs and other text | Text with colours |

PowerPoint, old `.doc` and `.xls`, programs, and videos in a format that the browser does not know get a Download button.

**Big files are safe.** Uploads go in small pieces. If the Wi-Fi drops, the upload waits and goes on from the same point. If the page was closed, choose the same file again within 24 hours and it continues. Files with the same name are never overwritten: the new one becomes `photo (1).jpg`.

## Who can see what

- **Everybody on your Wi-Fi can open the shared folder and add files to it. There is no password.** Use LANDrop at home or in the office, not on public Wi-Fi, and do not open its port to the internet.
- Nothing outside the folder is shared. Hidden files (names that start with a dot) are not shown.
- Only the computer that runs LANDrop can choose or change the folder.
- Nobody can delete or change files from the browser.
- HTML pages and React files from the folder run in a closed box. They cannot read your other files. Because of that, pages that use `localStorage` may not work in the preview.

## Settings

You do not need any. For special cases, copy `.env.example` to `.env`:

| Name | What it does |
| --- | --- |
| `PORT` | Uses this port. Without it: 3000, or the next free one. |
| `STORAGE_ROOT` | Shares this folder without asking first. A folder that you choose in LANDrop wins over it. |
| `OPEN_BROWSER=0` | Does not open the browser at the start |
| `ALLOWED_HOSTS` | Extra names for this computer, separated by commas, if you use your own DNS name |

The chosen folder is saved in `landrop.config.json`. Delete that file to start fresh.

## If another device cannot connect

1. Both devices must be on the same Wi-Fi. Guest Wi-Fi often blocks it.
2. On Windows, allow Node.js for private networks in the firewall settings.
3. Turn off the VPN on both devices.
4. Under **Connect another device**, open **It does not open?** and try the other address.

## For developers

```bash
npm run dev   # starts again after every change
npm test      # tests for uploads, paths, folder choice and file reading
```

```
server.js         start, port, opens the browser
src/app.js        puts everything together, rules for the browser
src/routes/       state, host (choose the folder), files, preview, stream, upload
src/lib/          safe paths and names, network address, folder window, Excel, ZIP, CSV
src/middleware/   checks where a request comes from, error messages
public/           the pages: plain HTML, CSS and JavaScript, no build step
```

## License

MIT, see [LICENSE](LICENSE).
