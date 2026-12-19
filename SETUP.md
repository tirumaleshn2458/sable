# Setup and run guide

Step by step for Windows, macOS and Linux. By the end you will have the API and the web app running on your machine in mock mode, so no paid model key is needed.

## 1. What you need

| Tool | Version | Used for | Windows | macOS | Linux |
| --- | --- | --- | --- | --- | --- |
| Git | any recent | Getting the code | git-scm.com | `xcode-select --install` or `brew install git` | your package manager |
| Python | 3.12 or newer | API | python.org installer. Tick "Add python.exe to PATH" | `brew install python@3.12` | package manager, or pyenv |
| Node.js | 22.11 or newer | Web and mobile apps | nodejs.org installer | `brew install node` | nvm, or your package manager |
| MongoDB | a recent version | Database | Docker (below), or MongoDB Community installer | Docker, or `brew tap mongodb/brew` then `brew install mongodb-community` | Docker, or MongoDB's package repository |

Optional, for the mobile app only: Android Studio (all systems), and Xcode with CocoaPods (macOS only; iOS cannot be built on Windows or Linux).

Check your versions:

```sh
git --version
python3 --version     # on Windows use: py -3.12 --version
node --version
```

## 2. Get the code

```sh
git clone https://github.com/tirumaleshn2458/sable.git sable
cd sable
```

## 3. Start MongoDB

The simplest way on every system is Docker:

```sh
docker run -d --name sable-mongo -p 27017:27017 mongo:7
```

Without Docker, install MongoDB Community, start it, and leave it on its default address `127.0.0.1:27017`. A free MongoDB Atlas cluster also works: put its connection string in `MONGODB_URI` in step 5.

## 4. Install the API

Run these from the repository root.

macOS and Linux:

```sh
python3 -m venv backend/.venv
source backend/.venv/bin/activate
python -m pip install -r backend/requirements.txt
```

Windows (PowerShell):

```powershell
py -3.12 -m venv backend\.venv
backend\.venv\Scripts\Activate.ps1
python -m pip install -r backend\requirements.txt
```

If PowerShell refuses to run the activation script, allow it for this window only with `Set-ExecutionPolicy -Scope Process Bypass`, then activate again. In Command Prompt use `backend\.venv\Scripts\activate.bat`.

## 5. Install the web app and create your settings file

```sh
npm ci --prefix frontend
```

Copy the example settings. macOS and Linux:

```sh
cp .env.example .env
```

Windows (PowerShell):

```powershell
Copy-Item .env.example .env
```

Leave `APP_ENV=development` and `LLM_MODE=mock`. Mock mode returns built-in answers, so nothing leaves your machine. The values in the example file for the two secrets are for development only. Pilot and production refuse to start with them.

## 6. Run it

**macOS, Linux, WSL, or Git Bash on Windows.** One command starts both:

```sh
./scripts/run-local.sh
```

**Windows PowerShell.** Use two terminals. In the first, with the virtual environment active:

```powershell
cd backend
python -m uvicorn app.main:app --reload --port 8000
```

In the second:

```powershell
cd frontend
npm run dev -- --host 127.0.0.1
```

Then open:

- Web app: http://127.0.0.1:5173
- API health: http://127.0.0.1:8000/api/health. It should report `"status": "ok"` and `"database": "connected"`.

Stop with Ctrl+C. If a port is busy, close whatever is using 8000 or 5173 and try again.

## 7. Run the checks

With the virtual environment active.

```sh
cd backend
python -m pytest
python -m ruff check app tests
python -m mypy app
cd ../frontend
npm run lint
npm run typecheck
npm test
```

On macOS, Linux and Git Bash, `./scripts/test-all.sh` runs all of these. The API tests use in-memory stand-ins, so they do not need MongoDB. For the browser tests, install the browser once with `npx playwright install chromium` in the `frontend` folder, then run `npm run test:e2e`.

## 8. Optional: sample data

```sh
SABLE_SEED_PASSWORD='choose-a-password' python backend/scripts/seed_sample_data.py
```

On Windows PowerShell:

```powershell
$env:SABLE_SEED_PASSWORD = 'choose-a-password'
python backend\scripts\seed_sample_data.py
```

Choose a password you do not use anywhere else. Use `--email` to pick the account address.

## 9. Optional: the mobile app

From the repository root:

```sh
cd SableMobile
npm install
```

Copy `.env.example` to `.env` as in step 5 and set `API_BASE_URL`:

| Where the app runs | `API_BASE_URL` |
| --- | --- |
| iOS simulator | `http://127.0.0.1:8000` |
| Android emulator | `http://10.0.2.2:8000` |
| A physical phone | `http://<your computer's address on the local network>:8000`, and start the API with `--host 0.0.0.0` |

Android (Windows, macOS, Linux): install Android Studio, create an emulator, start it, then run `npm run android`.

iOS (macOS only): run `cd ios && pod install && cd ..`, then `npm run ios`.

Google and Apple sign-in need their own client identifiers and platform setup. See the mobile README. Email and password sign-in works without them.

## 10. Using a real model

Set `LLM_MODE=openai` and `OPENAI_API_KEY` in `.env`. Pilot and production require this mode. Never commit `.env`. OPERATIONS.md covers pilot and production hosting.

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| `python` is not found on Windows | Use `py -3.12`, or reinstall Python with "Add to PATH" ticked |
| `requires-python` or syntax errors during install | Your Python is older than 3.12 |
| Health says `"database": "unavailable"` | MongoDB is not running, or `MONGODB_URI` is wrong |
| The web app shows network errors | The API is not running on port 8000 |
| Script not allowed in PowerShell | `Set-ExecutionPolicy -Scope Process Bypass` |
| `./scripts/run-local.sh` does not run on Windows | Use the two-terminal method, WSL, or Git Bash |
