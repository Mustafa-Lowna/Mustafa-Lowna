# Animated GitHub Profile README Setup

1. All profile details, stack items, projects, social links, theme colors, and photo paths live in `profile/config.json`.
2. Original photograph is preserved at `profile/assets/Profile Pic.png`, and the Sharp-cropped portrait asset is generated at `profile/assets/my-photo.jpg`.
3. Install pinned dependencies with `npm ci` (or `npm install`).
4. Fetch live GitHub GraphQL metrics (optional locally, automatic in GitHub Actions):
   - Set `GITHUB_TOKEN` in your environment and run `npm run fetch` (writes `profile/data/github.json`, which is gitignored).
   - Without `GITHUB_TOKEN`, the renderer automatically uses clearly labelled sample data.
5. Render all light and dark animated SVG cards and regenerate `README.md`:
   - `npm run render`
6. Preview locally in Light and Dark themes:
   - `npm run preview` and open `http://localhost:4173`.
7. The GitHub Actions workflow `.github/workflows/profile-cards.yml` refreshes cards daily (`cron`), on manual `workflow_dispatch`, and on pushes to `profile/**` (ignoring `profile/cards/**` and `profile/data/**`).
