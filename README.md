3. Enable **Developer Mode** (top-right corner).
4. Click **Load unpacked**.
5. Select the project folder (`my-extension`).
6. The extension will now be installed.

---

## 📌 Pin the Extension (Optional)

Click the 🧩 Extensions icon in the Chrome toolbar and pin your extension for easy access.

---

## ▶️ How to Use

- Click the extension icon to open the popup interface.
- Content scripts execute automatically on supported websites.
- Background service worker runs in the background.

---

## 🔄 Updating the Extension

After modifying the source code:

1. Go to `chrome://extensions/`
2. Click the **Reload (🔄)** button for this extension.

---

## 🛠 Troubleshooting

| Issue | Solution |
|-------|----------|
| Extension not loading | Verify `manifest.json` |
| Permission denied | Add permissions in manifest |
| Script not running | Reload the extension |
| Service worker error | Check file paths |

---

## 📦 Sharing the Extension

1. Compress the project folder into a ZIP file.
2. Share it with others.
3. They can extract and install it using **Load unpacked**.

---

## 🔐 Security Note

Do not install extensions from untrusted sources. Always review the code before loading local extensions.

---

## 📄 License

This project is provided for educational and development purposes.

---

Happy Building 🚀
