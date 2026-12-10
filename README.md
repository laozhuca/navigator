# Navigator

Something lives in the murky water. Type a question at the cursor at the top and press Enter. The question sinks; a pair of blue eyes comes out of the murk, and the creature swims up close, lets you see it for a moment, gives its answer in the middle of the screen, then swims back into the dark. Click or press Enter to let it go sooner.

To run locally:

    python -m http.server 8000 --directory dist

Open http://localhost:8000.

## The creature

`dist/creature.glb` was made with Meshy (image to 3D) from our own concept image, with its textures compressed to WebP. `dist/scene.js` renders the water with three.js (vendored in `dist/lib`) and makes the creature swim with a vertex shader: the four limbs paddle from their hips, the neck turns, the eyes blink and glow, the nose sniffs. The positions of the hips, eyes and nose in the shader were measured on this model; a different model needs them measured again.

## Where answers come from

Like NeoLink, each question goes to NeoLink's reply server, which asks DeepSeek V4 Flash through OpenRouter. Navigator asks at `/navigator`, which answers in the creature's voice. Until a server with that route is deployed, the page falls back to `/reply` (NeoLink's voice). Both pages are on `laozhuca.github.io`, so the server's origin check already allows this one.

When the server cannot be reached, the page loads Transformers.js and a small SmolLM2 model into the browser (`dist/model.js`), as NeoLink does.

GitHub Pages serves the contents of `dist` from the root of the gh-pages branch.
