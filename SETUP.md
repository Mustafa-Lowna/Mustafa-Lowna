# GitHub profile README setup

1. Upload **all files and folders** from this project into the root of `Mustafa-Lowna/Mustafa-Lowna`. Do not upload only the loose files. Keep the `profile/` and `.github/` folders.
2. `README.md` must remain in the repository root.
3. No personal photo is needed. The header uses an abstract square-grid monogram.
4. The generated SVG cards are already included in `profile/cards/light/` and `profile/cards/dark/`.
5. To regenerate later, run `npm install` and `npm run render`.
6. For real GitHub metrics locally, set `GITHUB_TOKEN` and run `npm run build`. Without a token, sample values are visibly labelled.

The GitHub Actions workflow uses the built-in `GITHUB_TOKEN` with `contents: write`. It refreshes cards daily, on manual dispatch, and when files under `profile/` change (excluding generated cards).
