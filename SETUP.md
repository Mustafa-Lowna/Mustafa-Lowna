# Setup

1. Edit only `profile/config.json` for your profile details. Replace `YOUR_GITHUB_USERNAME`, the four project repository URLs, Instagram, LinkedIn and email URLs with your real public links.
2. Add your portrait as `profile/photo.jpg`. The renderer crops it to a 40×40 pixel grid. If the photo is absent, it draws a neutral square placeholder.
3. Install the pinned dependencies and generate the cards:

   ```bash
   npm install
   npm run render
   npm run preview
   ```

4. To fetch live GitHub metrics locally, set `GITHUB_TOKEN` and run `npm run build`.

   PowerShell:

   ```powershell
   $env:GITHUB_TOKEN="YOUR_GITHUB_TOKEN"
   npm run build
   ```

   Without a token, fetching exits successfully and the renderer labels illustrative metrics as **Sample data**.

5. Copy the generated `README.md` and `profile/cards/` into your profile repository, or use this project as the repository itself. Do not push from this generator. The included GitHub Actions workflow refreshes cards after you enable it and push the files.

The GitHub Actions workflow uses the repository's built-in `GITHUB_TOKEN` and `contents: write` permission. No separate token secret is required for the scheduled workflow.

## Notes

- `profile/config.json` is the only profile-details file intended for routine edits. `profile/photo.jpg` is the image asset referenced by that config.
- `profile/data/` is generated and ignored by Git.
- `profile/cards/` contains generated light and dark SVGs. Do not edit those by hand.
- The checked-in package versions are exact. This build environment could not reach the npm registry, so the lockfile currently records the pinned direct dependencies but not the full transitive tree. Run `npm install` in a network-enabled environment to hydrate and commit the complete lockfile before using `npm ci`. The workflow uses `npm install` so it can complete that first resolution.
