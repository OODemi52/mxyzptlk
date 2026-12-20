## First launch on macOS

Open the DMG or unzip the rehearsal kit. Drag **Mxyzptlk.app** into
**Applications**, then double-click it there. If it opens, you're done.

The app is ad-hoc signed and hasn't been notarized by Apple. If macOS
can't verify the developer, follow these steps only if you trust the download.

1. Verify the ZIP or DMG against the matching **.sha256** file from the
   [official releases](https://github.com/OODemi52/mxyzptlk/releases).
   In Terminal, type `shasum -a 256` followed by a space, drag the downloaded
   ZIP or DMG into the window and press Return. Compare the result with the
   line for that filename in the checksum file.
2. After trying to open the app, go to **System Settings → Privacy & Security**.
   Find Mxyzptlk, click **Open Anyway** and confirm. On older Macs, look in
   **System Preferences → Security & Privacy → General**.
   [Apple's guide to opening downloaded apps](https://support.apple.com/en-us/102445)
   explains the warnings.

**Stop if the checksum differs or macOS reports damage or malware.**
Discard that copy and check the download source.

<details>
<summary><strong>Terminal fallback for a verified copy of Mxyzptlk</strong></summary>

If the unidentified-developer warning persists, open **Terminal** from
**Applications → Utilities**. This command removes the download quarantine
flag from the installed Mxyzptlk bundle only.

```sh
xattr -dr com.apple.quarantine /Applications/Mxyzptlk.app
```

Reopen Mxyzptlk from **Applications**. To check the app's attributes, run

```sh
xattr /Applications/Mxyzptlk.app
```

`com.apple.quarantine` should be absent. Other attributes may still appear.

</details>
