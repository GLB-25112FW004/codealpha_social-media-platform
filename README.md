# Connect — Mini Social Media Platform

A responsive mini social media app built for Task 2.

## Features

- User registration and login (passwords are hashed with bcrypt)
- Public user profiles with editable name and bio support in the API
- Create and view text posts
- Comment on posts
- Like and unlike posts
- Follow and unfollow users
- SQLite database for users, posts, comments, likes and followers
- Responsive HTML/CSS/JavaScript frontend

## Tech stack

- Frontend: HTML, CSS, vanilla JavaScript
- Backend: Node.js and Express.js
- Database: SQLite (`better-sqlite3`)
- Authentication: Express sessions and `bcryptjs`

## Requirements

Install Node.js 18 or newer. Check installation:

```bash
node -v
npm -v
```

## Run locally

1. Extract the project ZIP.
2. Open the extracted `social-media-platform` folder in VS Code.
3. Open the VS Code terminal (**Terminal → New Terminal**).
4. Install dependencies:

```bash
npm install
```

5. Start the server:

```bash
npm start
```

6. Open this address in Chrome:

```text
http://localhost:3000
```

The SQLite database file (`social.db`) is created automatically the first time the server starts. It is intentionally excluded from GitHub.

## Test the features

1. Create an account with a unique username and an 8-character-or-longer password.
2. Create a post from the composer.
3. Open another browser/incognito window and create a second account.
4. Like and comment on posts.
5. Select an author's **View profile** link and follow that user.

## Upload the source code to GitHub

### Option A — GitHub website (easiest)

1. Sign in at [GitHub](https://github.com/).
2. Click **New repository**.
3. Name it `social-media-platform`.
4. Choose **Public** if your instructor needs to view it.
5. Click **Create repository**.
6. On your computer, open the extracted project folder.
7. On GitHub, choose **Add file → Upload files**.
8. Drag the project files and the `public` folder into the upload area. Upload the contents of this project folder, not the ZIP file.
9. Wait for the upload to finish, write a commit message such as `Add complete social media platform source code`, and click **Commit changes**.

Do not upload `node_modules` or `social.db`. The `.gitignore` file excludes them when using Git.

### Option B — Git commands (recommended)

Open a terminal inside the project folder and run:

```bash
git init
git add .
git commit -m "Add complete social media platform"
git branch -M main
git remote add origin https://github.com/YOUR-USERNAME/social-media-platform.git
git push -u origin main
```

Replace `YOUR-USERNAME` with your GitHub username. Create the empty GitHub repository first. If Git asks you to sign in, complete the GitHub authentication prompt.

## Important notes

- This is an educational/demo project. Before deploying publicly, use a strong `SESSION_SECRET`, HTTPS, a persistent session store, rate limiting, CSRF protection, and production security settings.
- The current project uses a local SQLite file. A hosted deployment needs persistent storage or a managed database.
- Never commit passwords, API keys, `.env` files, `node_modules`, or your local database.
