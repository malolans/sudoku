# Sudoku

A clean, modern, responsive Sudoku web app built with vanilla HTML, CSS, and JavaScript — no build step or dependencies required. Designed for desktop, mobile, and iPad (portrait and landscape) and ready for direct hosting on GitHub Pages.

## Features

- **Unique puzzles** across 4 difficulties: Easy, Medium, Hard, and Expert
- **Touch, mouse, and keyboard input** (Arrow keys, `1`–`9`, `Backspace`/`Delete`, `Ctrl`/`Cmd+Z` or `U` for Undo, `N` for Notes, `H` for Hint, `P`/`Space` for Pause)
- **Notes / Pencil mode** with automatic peer note clearing on correct placement and smart undo
- **Real-time highlighting** for row, column, 3×3 box, matching numbers/notes, and rule conflicts
- **Tools**: Undo, Erase, Notes, Hint, Mistake counter, Pausable timer, Dark Mode toggle, and completion modal
- **Persistent state** via `localStorage` (board, solution, notes, difficulty, mistakes, timer, dark mode, and undo history)
- **iPad & iOS Web App polish**: `100dvh` no-scroll layout in portrait & landscape, `touch-action: manipulation`, safe-area insets, and Home Screen app icons (`icon.svg` & `apple-touch-icon.png`)

## Local Preview

Because the app uses only static files, you can preview it with any local HTTP server (or simply open `index.html`):

```bash
# Python 3
python3 -m http.server 8080

# Or Node.js (if npx is available)
npx serve .
```

Then visit `http://localhost:8080` in your browser.

## Deploying to GitHub Pages

- [ ] Push `index.html`, `styles.css`, `app.js`, `icon.svg`, `apple-touch-icon.png`, and `README.md` to your repository's `main` branch.
- [ ] *(Optional)* Add a `CNAME` file containing your custom domain if you want to serve it off a subdomain instead of `https://<your-username>.github.io/<repo>/`.
- [ ] In GitHub, open **Settings → Pages**.
- [ ] Under **Build and deployment**, set **Source** to **Deploy from a branch**.
- [ ] Select branch **`main`** and folder **`/ (root)`**, then click **Save**.
- [ ] Under **Custom domain**, enter your domain (it will match `CNAME`) and click **Save**.

## DNS Configuration

At your DNS provider, add a `CNAME` record pointing your subdomain to your GitHub Pages hostname:

| Type  | Name / Host | Value / Target               | TTL  |
|-------|-------------|------------------------------|------|
| CNAME | `sudoku`    | `<your-username>.github.io`  | Auto |

- [ ] Wait for DNS propagation (usually a few minutes to an hour).
- [ ] Return to **Settings → Pages** in GitHub and check **Enforce HTTPS** once the certificate is provisioned.

## Adding to iPad / iPhone Home Screen

1. Open your deployed site in Safari.
2. Tap the **Share** button.
3. Choose **Add to Home Screen** and tap **Add**.
