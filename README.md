# Navigator

Something lives in the murky water. Type a question at the cursor at the top and press Enter. The question sinks; a pair of blue eyes comes out of the murk, and the creature swims up close, lets you see it for a moment, gives its answer in the middle of the screen, then swims back into the dark. Click or press Enter to let it go sooner.

To run locally:

    python -m http.server 8000 --directory dist

Open http://localhost:8000.

## The creature

`dist/creature.glb` was made with Meshy (image to 3D) from our own concept image, with its textures compressed to WebP. `dist/scene.js` renders the water with three.js (vendored in `dist/lib`) and makes the creature swim with a vertex shader: the four limbs paddle from their hips, the neck turns, the eyes blink and glow, the nose sniffs. The positions of the hips, eyes and nose in the shader were measured on this model; a different model needs them measured again.

## Where answers come from

Each question goes to Navigator's reply server (`server/`), which asks DeepSeek V4 Flash through OpenRouter for a short, useful answer in the creature's voice. The page sends each question with the asker's time zone and UTC offset, so the answer knows the local date and time. Questions that need live facts (weather, news, prices, scores; picked by keywords, English and Chinese) get an OpenRouter web search of 3 results, which costs extra per search (about $0.012 at OpenRouter's current rate); set `WEB_SEARCH=off` on the service to turn it off. The voice is `server/voice.txt`: the server reads it from GitHub (`main`) at start and every 5 minutes, so a change merged to `main` reaches the live server within about 10 minutes, with no deploy. If GitHub cannot be reached it keeps the last voice it read, or the default in `server/navigator.py`. Messages leave the device; the server does not log them.

When that server cannot be reached (or before it has been deployed), NeoLink's reply server stands in and answers in NeoLink's voice. When neither answers, the page loads Transformers.js and a small SmolLM2 model into the browser (`dist/model.js`), as NeoLink does.

## Reply server

`server/navigator.py` is a copy of NeoLink's reply server with only the creature's voice. It uses only the Python standard library, holds the OpenRouter key, answers only `https://laozhuca.github.io`, allows each visitor 6 messages a minute and 200 a day, stops after 5,000 replies a day, and refuses messages over 500 characters. The counts live in memory, so it runs as a single Cloud Run instance.

It deploys itself: `.github/workflows/deploy-server.yml` deploys the server to Cloud Run whenever `server/` changes on `main` (voice-only edits to `server/voice.txt` need no deploy), then checks that it answers. GitHub signs in to Google Cloud with a short-lived token (Workload Identity Federation), with no key stored; where to deploy is kept in repository secrets, so the public logs never show the project. Set this up once from Cloud Shell, after the first deploy:

    PROJECT=your-project server/setup-auto-deploy.sh

The first deploy, by hand (needs `gcloud` signed in to the project):

    PROJECT=your-project server/deploy.sh

The first run asks for an OpenRouter key and stores it in Secret Manager as `NAVIGATOR_OPENROUTER_KEY`. Use a key made for Navigator, with a credit limit set in OpenRouter: the server is public, and that limit caps what it can spend. Deployed to NeoLink's project and region, the service gets the address the page already expects (`https://navigator-oracle-14883962202.us-central1.run.app`). Deployed anywhere else, put the printed address first in `servers` in `dist/app.js`.

To run it locally:

    OPENROUTER_API_KEY=... ALLOWED_ORIGINS=http://localhost:8000 python3 server/navigator.py

GitHub Pages serves the contents of `dist` from the root of the gh-pages branch.
